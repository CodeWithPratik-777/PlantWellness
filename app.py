from flask import Flask, render_template, request, send_from_directory, abort, url_for, jsonify, Response
from flask_cors import CORS
from werkzeug.utils import secure_filename
from tensorflow.keras.preprocessing.image import load_img, img_to_array  # type: ignore
from PIL import Image
from keras.models import load_model  # type: ignore
from functools import lru_cache
from markupsafe import Markup
from dotenv import load_dotenv
from joblib import load
from google import genai
import requests
import bleach
import io
import json
import os
import re
import uuid
import threading
import urllib.parse
import numpy as np
import cv2
# Optional legacy YOLO verifier. The main PlantWellness inference stack uses TensorFlow/Keras.
try:
    from ultralytics import YOLO  # type: ignore
except Exception:
    YOLO = None
from datetime import datetime

load_dotenv()

app = Flask(__name__)
app.config.update(
    MAX_CONTENT_LENGTH=10 * 1024 * 1024,
    SEND_FILE_MAX_AGE_DEFAULT=3600
)

FRONTEND_URL = (os.getenv('frontend_url') or os.getenv('FRONTEND_URL') or '').rstrip('/')
BACKEND_URL = (os.getenv('backend_url') or os.getenv('BACKEND_URL') or '').rstrip('/')
# Accept either variable name so existing .env files using GEMINI_API_KEY work.
GOOGLE_API_KEY = (os.getenv('GOOGLE_API_KEY') or os.getenv('GEMINI_API_KEY') or '').strip()
WEATHER_API_KEY = os.getenv('WEATHER_API_KEY')
IMAGGA_API_KEY = os.getenv('imagga__API_Token')
IMAGGA_SECRET_KEY = os.getenv('imagga__SECRET_Token')
GEMINI_MODEL = os.getenv('GEMINI_MODEL', 'gemini-3.5-flash-lite')

GEMINI_CLIENT = genai.Client(api_key=GOOGLE_API_KEY) if GOOGLE_API_KEY else None

# Lightweight per-request progress used only by the home-page diagnosis UI.
_DIAGNOSIS_PROGRESS = {}
_DIAGNOSIS_PROGRESS_LOCK = threading.Lock()

CORS(app, supports_credentials=True)


@app.route('/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok', 'service': 'plantwellness-ai'}), 200


WORKING_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR = os.path.join(WORKING_DIR, 'uploads')
CLASS_INDICES_PATH = os.path.join(WORKING_DIR, 'class_indices.json')
os.makedirs(UPLOAD_DIR, exist_ok=True)

try:
    with open(CLASS_INDICES_PATH, encoding='utf-8') as f:
        PLANT_DISEASE_CLASSES = json.load(f)
except FileNotFoundError:
    # Newer deployments may store labels in trained_model/class_labels.txt.
    PLANT_DISEASE_CLASSES = {}
    LABELS_PATH = os.path.join(WORKING_DIR, 'trained_model', 'class_labels.txt')
    if os.path.isfile(LABELS_PATH):
        try:
            with open(LABELS_PATH, encoding='utf-8') as label_file:
                PLANT_DISEASE_CLASSES['class_labels'] = [line.strip() for line in label_file if line.strip()]
        except OSError as exc:
            print(f'Could not read model labels: {exc}')
    print('Legacy class_indices.json not found; using available label files where supported.')

DIAGNOSIS_TYPES = {
    'apple': 'apple', 'cherry': 'cherry', 'guava': 'guava', 'grape': 'grape',
    'jamun': 'jamun', 'lemon': 'lemon', 'mango': 'mango', 'peach': 'peach',
    'pomegranate': 'pomegranate', 'strawberry': 'strawberry', 'chili': 'chili',
    'corn': 'corn', 'cucumber': 'cucumber', 'capsicum': 'pepper_bell',
    'potato': 'potato', 'tomato': 'tomato', 'cassava': 'cassava',
    'rice': 'rice', 'soybean': 'soybean', 'sugarcane': 'sugarcane',
    'wheat': 'wheat', 'coffee': 'coffee', 'tea': 'tea'
}
DISPLAY_NAMES = {'pepper_bell': 'capsicum'}
MODEL_FILE_ALIASES = {'sugarcane': 'sugarecane', 'guava': 'gauva'}


def safe_json_request(url, **kwargs):
    kwargs.setdefault('timeout', 12)
    response = requests.get(url, **kwargs)
    response.raise_for_status()
    return response.json()


def get_client_location():
    """IP location is only a convenience fallback; it is never treated as exact GPS."""
    try:
        data = safe_json_request('https://ipinfo.io/json', timeout=5)
        return {
            'loc': data.get('loc', ''),
            'city': data.get('city', ''),
            'country': data.get('country', '')
        }
    except Exception:
        return {'loc': '', 'city': '', 'country': ''}


def get_weather_info(user_location):
    if not WEATHER_API_KEY or not user_location:
        return {}
    try:
        data = safe_json_request(
            'https://api.weatherapi.com/v1/current.json',
            params={'key': WEATHER_API_KEY, 'q': user_location},
            timeout=8
        )
        current = data.get('current', {})
        location = data.get('location', {})
        return {
            'name': location.get('name', 'Unknown'),
            'region': location.get('region', ''),
            'country': location.get('country', ''),
            'wind_mph': current.get('wind_mph', 'N/A'),
            'wind_kph': current.get('wind_kph', 'N/A'),
            'temperature': current.get('temp_c', 'N/A'),
            'condition': current.get('condition', {}).get('text', 'N/A')
        }
    except Exception as exc:
        print(f'Weather service unavailable: {exc}')
        return {}



def get_location_context(coordinates):
    """Resolve approximate browser-authorized coordinates to a broad area and current weather."""
    context = {}
    if not coordinates:
        return context
    try:
        match = re.match(r'^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$', str(coordinates))
        if not match:
            return context
        lat, lon = float(match.group(1)), float(match.group(2))
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            return context
        # WeatherAPI gives both current weather and a provider-resolved locality when configured.
        context.update(get_weather_info(f'{lat},{lon}'))
        # Reverse geocode independently, so area can still be used when weather lookup fails.
        try:
            geo = safe_json_request(
                'https://nominatim.openstreetmap.org/reverse',
                params={'lat': lat, 'lon': lon, 'format': 'jsonv2', 'zoom': 10, 'addressdetails': 1},
                headers={'User-Agent': 'PlantWellness/1.0 (location-aware crop guidance)'},
                timeout=6
            )
            address = geo.get('address') or {}
            country = str(address.get('country') or context.get('country') or '')
            district = (address.get('state_district') or address.get('county') or address.get('city_district') or
                        address.get('municipality') or address.get('town') or address.get('city') or
                        address.get('village') or address.get('suburb') or '')
            state = address.get('state') or address.get('region') or ''
            area = ', '.join(part for part in [district, state] if part)
            context['country'] = country or context.get('country', '')
            context['area'] = area or context.get('area', '')
            if not context.get('name') and district:
                context['name'] = district
            if not context.get('region') and state:
                context['region'] = state
        except Exception as exc:
            print(f'Location reverse-geocoding unavailable: {exc}')
        context['coordinates_received'] = True
    except Exception as exc:
        print(f'Location context unavailable: {exc}')
    return context

def normalize_disease_name(disease_name):
    value = re.sub(r'_+', ' ', str(disease_name or ''))
    value = re.sub(r'\s+', ' ', value)
    return value.strip()


def sanitize_ai_html(text):
    text = str(text or '').strip()
    text = re.sub(r'```(?:html)?', '', text, flags=re.I).replace('```', '')
    allowed_tags = ['section', 'h3', 'h4', 'p', 'ul', 'ol', 'li', 'strong', 'u', 'br', 'em']
    allowed_attrs = {'section': ['id', 'class'], 'h3': ['class'], 'h4': ['class']}
    cleaned = bleach.clean(text, tags=allowed_tags, attributes=allowed_attrs, strip=True)
    return Markup(cleaned)


def fallback_disease_info(disease_name, weather_info=None):
    disease = normalize_disease_name(disease_name)
    weather_line = ''
    if weather_info:
        weather_line = f"<p>Optional weather context: {weather_info.get('condition', 'N/A')} and {weather_info.get('temperature', 'N/A')}°C in {weather_info.get('name', 'your area')}.</p>"
    return Markup(
        f'<section id="section1"><h3>🌿 What was detected</h3>'
        f'<p>The prototype identified <strong>{bleach.clean(disease)}</strong>. The prediction can be incorrect, so use the result as guidance rather than a definitive diagnosis.</p></section>'
        f'<section id="section2"><h3>🔎 What to check</h3><ul>'
        f'<li>Compare the visible symptoms with trusted agricultural references.</li>'
        f'<li>Check several leaves and the surrounding plant rather than relying on one photo.</li>'
        f'<li>Consider recent watering, fertilizer, pests, and environmental stress.</li></ul></section>'
        f'<section id="section3"><h3>🛡️ General care</h3><ul>'
        f'<li>Remove severely affected material when appropriate and sanitize tools.</li>'
        f'<li>Avoid unnecessary chemical treatment until the diagnosis is confirmed.</li>'
        f'<li>Consult a local agricultural professional for serious or spreading disease.</li></ul>{weather_line}</section>'
    )


def generate_ai_text(prompt):
    if not GEMINI_CLIENT:
        return None
    try:
        response = GEMINI_CLIENT.models.generate_content(
            model=GEMINI_MODEL,
            contents=str(prompt),
        )
        text = getattr(response, 'text', '') or ''
        if not text.strip():
            return None
        return sanitize_ai_html(text)
    except Exception as exc:
        # Gemini quota/rate-limit/network/model failures are intentionally non-fatal.
        print(f'Gemini unavailable ({GEMINI_MODEL}): {exc}')
        return None


def generate_soil_analysis_with_gemini(prompt):
    """Generate soil guidance with the requested Gemini model; never disguise fallback text as AI output."""
    if GEMINI_CLIENT is None:
        raise RuntimeError('Gemini is not configured. Set GOOGLE_API_KEY in .env and restart Flask.')
    try:
        response = GEMINI_CLIENT.models.generate_content(
            model='gemini-3.5-flash-lite',
            contents=str(prompt)
        )
        raw = getattr(response, 'text', '') or ''
        if not raw.strip():
            raise RuntimeError('Gemini returned an empty soil analysis.')
        return sanitize_ai_html(raw)
    except Exception as exc:
        print(f'[Soil Gemini] gemini-3.5-flash-lite failed: {exc}')
        raise RuntimeError(f'Gemini soil analysis failed: {exc}') from exc


def get_gemini_response(disease_name, weather_info=None, crop='the selected crop'):
    """Generate structured Gemini guidance using crop and explicitly shared local context."""
    normalized = normalize_disease_name(disease_name)
    if weather_info:
        weather_details = (
            f"User-authorized approximate area: {weather_info.get('area') or weather_info.get('name', 'unavailable')}, "
            f"{weather_info.get('region', '')}, {weather_info.get('country', '')}. "
            f"Current weather: {weather_info.get('temperature', 'N/A')}°C, "
            f"{weather_info.get('condition', 'N/A')}, wind {weather_info.get('wind_kph', 'N/A')} km/h. "
            "Use these real conditions to tailor relevant recommendations; weather is not proof of disease."
        )
    else:
        weather_details = "The user did not share location or weather lookup was unavailable. Do not infer their area or current conditions."
    prompt = f"""You are PlantWellness, an agricultural plant-health assistant.
Selected crop: "{crop}".
A computer-vision model predicted: "{normalized}". This is an uncertain prediction, not a confirmed diagnosis.
Location and weather context: {weather_details}

Return HTML only with exactly these six sections, in this order, each wrapped in <section><h3>Heading</h3>...</section>:
1. What this result may mean — explain this specific condition and uncertainty.
2. Symptoms to check — visible symptoms the user should verify.
3. Possible causes and spread — relevant causes and spread mechanisms, only where applicable.
4. What to do now — practical, low-risk immediate steps.
5. Prevention and ongoing care — specific prevention and monitoring, tailored to supplied weather where relevant.
6. When to seek expert help — warning signs and what to show a local agricultural expert.

Use <p>, <ul>, <li>, <strong>, <em>, and <br> inside sections. Make every section specific to the crop and condition, not generic filler. Do not invent pesticide names, dosages, guaranteed cures, or certainty. No Markdown fences, CSS, scripts, links, or text outside the sections."""
    generated = generate_ai_text(prompt)
    if generated:
        return generated
    return Markup(
        '<section class="pw-ai-unavailable"><h3>AI guidance temporarily unavailable</h3>'
        '<p>The classifier returned a prediction, but Gemini did not return its guidance. '
        'Check the Flask terminal, API key, model name, and quota. This is not an AI-generated response.</p></section>'
    )


def _tag_names(data):
    names = []
    for item in data.get('result', {}).get('tags', [])[:20]:
        tag = item.get('tag', {})
        if isinstance(tag, dict):
            value = tag.get('en')
            if value:
                names.append(str(value).lower().strip())
    return names


def check_image_type(image_bytes, classify_type):
    """Optional Imagga gate. A service failure is reported as None, not False."""
    if not IMAGGA_API_KEY or not IMAGGA_SECRET_KEY:
        return None
    try:
        response = requests.post(
            'https://api.imagga.com/v2/tags',
            auth=(IMAGGA_API_KEY, IMAGGA_SECRET_KEY),
            files={'image': ('upload.jpg', image_bytes, 'image/jpeg')},
            timeout=12
        )
        response.raise_for_status()
        names = _tag_names(response.json())
        if classify_type == 'leaf':
            return any(name in {'leaf', 'plant', 'foliage', 'tree', 'crop'} for name in names)
        if classify_type == 'soil':
            return any(name in {'soil', 'dirt', 'ground', 'earth', 'farmland', 'agriculture'} for name in names)
        return False
    except Exception as exc:
        print(f'Image classification API unavailable: {exc}')
        return None


@lru_cache(maxsize=1)
def get_leaf_classification_model():
    # Optional legacy model; do not require PyTorch/Ultralytics to start Flask.
    if YOLO is None:
        raise FileNotFoundError('The optional legacy leaf verifier is unavailable. Select the crop manually or configure a supported verifier.')
    model_path = os.path.join(WORKING_DIR, 'trained_model', 'leaf_classification.pt')
    if not os.path.exists(model_path):
        raise FileNotFoundError('The optional legacy leaf verifier is not installed.')
    return YOLO(model_path)


@lru_cache(maxsize=2)
def get_disease_model(model_name):
    model_path = os.path.join(WORKING_DIR, 'trained_model', f'{model_name}_disease_classifier.h5')
    if not os.path.exists(model_path):
        raise FileNotFoundError(f'Disease model for {model_name} is not installed.')
    return load_model(model_path, compile=False)


@lru_cache(maxsize=1)
def get_soil_model():
    model_path = os.path.join(WORKING_DIR, 'trained_model', 'soil_classifier.h5')
    if not os.path.exists(model_path):
        raise FileNotFoundError('Soil model is not installed.')
    return load(model_path)


def detect_leaf_category(image_path):
    model = get_leaf_classification_model()
    results = model(image_path, verbose=False)
    detected = []
    for result in results:
        boxes = getattr(result, 'boxes', None)
        names = getattr(result, 'names', {})
        if boxes is None or boxes.cls is None or boxes.cls.numel() == 0:
            continue
        for class_index in boxes.cls.detach().cpu().numpy().astype(int).tolist():
            if isinstance(names, dict) and class_index in names:
                detected.append(str(names[class_index]).lower())
    return list(dict.fromkeys(detected))


def get_result(image_path, model_name):
    key = str(model_name or '').lower().strip()
    model_key = DIAGNOSIS_TYPES.get(key, key)
    if model_key not in set(DIAGNOSIS_TYPES.values()):
        raise ValueError('Unsupported diagnosis type.')

    model = get_disease_model(MODEL_FILE_ALIASES.get(model_key, model_key))
    img = load_img(image_path, target_size=(224, 224))
    x = img_to_array(img).astype('float32') / 255.0
    x = np.expand_dims(x, axis=0)
    predictions = model.predict(x, verbose=0)[0]
    predicted_class_index = int(np.argmax(predictions))
    confidence = float(np.max(predictions))
    return predicted_class_index, confidence, model_key


def get_image_urls(predicted_label):
    images_root_folder = os.path.join(WORKING_DIR, 'static', 'images', 'crops', predicted_label)
    if not os.path.isdir(images_root_folder):
        return []

    image_urls = []
    for root, _, files in os.walk(images_root_folder):
        for file in sorted(files):
            if file.lower().endswith(('.png', '.jpg', '.jpeg')):
                relative_path = os.path.relpath(os.path.join(root, file), os.path.join(WORKING_DIR, 'static'))
                image_urls.append(url_for('static', filename=relative_path.replace('\\', '/')))
                if len(image_urls) >= 12:
                    return image_urls
    return image_urls


def check_auth_and_render(template_if_authenticated, template_if_not_authenticated):
    token = request.cookies.get('token')

    if template_if_not_authenticated == 'update-password.html':
        update_token = request.args.get('token', '')
        if not update_token or not BACKEND_URL:
            return render_template(template_if_authenticated)
        try:
            response = requests.get(
                f'{BACKEND_URL}/api/auth/verify-update-password',
                params={'token': update_token},
                timeout=8
            )
            if response.ok:
                return render_template(template_if_not_authenticated)
        except requests.RequestException:
            pass
        return render_template(template_if_authenticated)

    if not BACKEND_URL:
        return render_template(template_if_not_authenticated), 503

    try:
        response = requests.get(
            f'{BACKEND_URL}/api/auth/check',
            cookies={'token': token} if token else {},
            timeout=8
        )
        if response.ok:
            return render_template(template_if_authenticated)
    except requests.RequestException as exc:
        print(f'Auth check failed: {exc}')
        if template_if_not_authenticated in {'login.html', 'signup.html', 'forgot-password.html'}:
            return render_template(template_if_not_authenticated)
        return render_template('404.html'), 503

    if template_if_not_authenticated in {'login.html', 'signup.html', 'forgot-password.html', 'update-password.html'}:
        return render_template(template_if_not_authenticated)
    return render_template(template_if_not_authenticated), 401


@app.route('/config.js')
def runtime_config():
    frontend = FRONTEND_URL or request.host_url.rstrip('/')
    backend = BACKEND_URL or request.host_url.rstrip('/')
    body = f"""window.config = Object.freeze({{
  frontend_url: {json.dumps(frontend)},
  backendUrl: {json.dumps(backend)},
  flaskUrl: {json.dumps(request.host_url.rstrip('/'))},
  assetUrl(path) {{
    if (!path) return '';
    const value = String(path);
    if (/^https?:\\/\\//i.test(value)) return value;
    const normalized = value.replaceAll('\\\\', '/');
    const nodeOwned = normalized.startsWith('/static/images/user community posts/') || normalized.startsWith('/static/images/user profile pictures/');
    if (nodeOwned) return this.backendUrl + normalized;
    if (normalized.startsWith('/uploads/')) return this.frontend_url + normalized;
    return normalized.startsWith('/') ? this.frontend_url + normalized : normalized;
  }}
}});"""
    return Response(body, mimetype='application/javascript', headers={'Cache-Control': 'no-store'})


@app.route('/uploads/<filename>')
def uploaded_file(filename):
    safe_name = secure_filename(filename)
    if safe_name != filename:
        abort(404)
    try:
        return send_from_directory(UPLOAD_DIR, safe_name)
    except FileNotFoundError:
        abort(404)


@app.route('/t&c')
def terms_and_conditions():
    return render_template('terms_and_conditions.html')


@app.route('/contact')
def contact_page():
    return render_template('contactus.html')


@app.route('/community')
def community():
    return render_template('community.html')


@app.route('/community/share/<id>')
def community_post_share(id):
    return render_template('sharePost.html', id=id)


@app.route('/login')
def login():
    return check_auth_and_render('index.html', 'login.html')


@app.route('/pricing')
def pricing():
    active_plan = 'free'
    if BACKEND_URL:
        try:
            token = request.cookies.get('token')
            response = requests.get(
                f'{BACKEND_URL}/api/auth/retrieve-user-data',
                cookies={'token': token} if token else {},
                timeout=8
            )
            if response.ok:
                active_plan = response.json().get('activePlan', 'free')
        except requests.RequestException:
            pass
    return render_template('pricing.html', activePlan=active_plan)


@app.route('/admin-dashboard')
def admin_dashboard():
    if not BACKEND_URL:
        return render_template('404.html'), 503
    try:
        token = request.cookies.get('token')
        response = requests.get(
            f'{BACKEND_URL}/api/auth/retrieve-user-data',
            cookies={'token': token} if token else {},
            timeout=8
        )
        if response.ok and response.json().get('role') == 'admin':
            return render_template('dashboard/admin dashboard/admin-dashboard.html')
    except requests.RequestException:
        pass
    return render_template('404.html'), 403


@app.route('/signup')
def signup():
    return check_auth_and_render('index.html', 'signup.html')


@app.route('/forgot-password')
def forgot_password():
    return check_auth_and_render('index.html', 'forgot-password.html')


@app.route('/reset-password')
def reset_password():
    return check_auth_and_render('404.html', 'update-password.html')


@app.route('/dashboard')
def dashboard():
    return check_auth_and_render('dashboard/dashboard.html', 'index.html')


@app.route('/account-settings')
def account_settings():
    return check_auth_and_render('dashboard/account-settings.html', 'index.html')


@app.route('/history')
def history():
    return check_auth_and_render('dashboard/history.html', 'index.html')


@app.route('/profile')
def profile():
    return check_auth_and_render('dashboard/profile.html', 'index.html')


@app.route('/chat-ai')
def chat_ai():
    return check_auth_and_render('dashboard/chat-ai.html', 'index.html')


@app.route('/community-share')
def community_share():
    return check_auth_and_render('dashboard/community-share.html', 'index.html')


@app.route('/news')
def news():
    return check_auth_and_render('dashboard/news.html', 'index.html')


@app.route('/inbox')
def inbox():
    return check_auth_and_render('dashboard/inbox.html', 'index.html')


@app.route('/manageUsers')
def manage_users():
    return check_auth_and_render('dashboard/admin dashboard/manage-users.html', 'index.html')


@app.route('/manageCommunity')
def manage_community():
    return check_auth_and_render('dashboard/admin dashboard/manage-community.html', 'index.html')


@app.route('/manageBannedUsers')
def manage_banned_users():
    return check_auth_and_render('dashboard/admin dashboard/manage-banned-users.html', 'index.html')


@app.route('/feedbacks')
def feedbacks():
    return check_auth_and_render('dashboard/admin dashboard/feedbacks.html', 'index.html')



@app.route('/api/diagnosis-progress/<progress_id>', methods=['GET'])
def api_diagnosis_progress(progress_id):
    """Return the minimal processing stage for the active home-page diagnosis."""
    with _DIAGNOSIS_PROGRESS_LOCK:
        state = _DIAGNOSIS_PROGRESS.get(progress_id, 'checking')
        # Keep 'generating' available until the diagnosis request finishes.
        # This prevents overlapping progress polls from consuming the one-time
        # state before the browser has received it.
        if state in ('rejected', 'failed', 'complete'):
            _DIAGNOSIS_PROGRESS.pop(progress_id, None)
    return jsonify({'stage': state})


@app.route('/api/predict-disease', methods=['POST'])
def api_predict_disease():
    """JSON diagnosis endpoint used by the Node proxy and direct local testing."""
    progress_id = (request.form.get('progress_id') or '').strip()
    if progress_id and len(progress_id) <= 80:
        with _DIAGNOSIS_PROGRESS_LOCK:
            _DIAGNOSIS_PROGRESS[progress_id] = 'checking'
    uploaded = request.files.get('file')
    if uploaded is None or not uploaded.filename:
        return jsonify({'status': 'error', 'message': 'Please upload a leaf image.'}), 400
    if not (uploaded.mimetype or '').lower().startswith('image/'):
        return jsonify({'status': 'error', 'message': 'Please upload a valid image file.'}), 400

    selected_crop = (request.form.get('diagnosis_type') or '').strip()
    if not selected_crop:
        return jsonify({'status': 'error', 'message': 'Please select a supported crop.'}), 400

    filename = f"{uuid.uuid4().hex}_{secure_filename(uploaded.filename)}"
    image_path = os.path.join(UPLOAD_DIR, filename)
    try:
        uploaded.save(image_path)
        # This is the same staged TensorFlow Lite pipeline used by the current project.
        from plantwellness_pipeline import diagnose_plant
        result = diagnose_plant(image_path, selected_crop, top_k=3)

        if result.get('status') != 'success':
            if progress_id and len(progress_id) <= 80:
                with _DIAGNOSIS_PROGRESS_LOCK:
                    _DIAGNOSIS_PROGRESS[progress_id] = 'rejected'
            status_code = 422 if result.get('status') in ('rejected', 'crop_mismatch', 'unsupported_crop') else 503
            return jsonify({
                **result,
                'status': 'error',
                'message': result.get('message') or 'The image could not be diagnosed. Please try a clearer leaf photo.'
            }), status_code

        prediction = result.get('primary_diagnosis') or 'Unknown condition'
        # All image/crop gatekeepers have passed. The UI can now close the picker
        # and show its spinner while AI-generated care guidance is being prepared.
        if progress_id and len(progress_id) <= 80:
            with _DIAGNOSIS_PROGRESS_LOCK:
                _DIAGNOSIS_PROGRESS[progress_id] = 'generating'
        # Generate the detailed, sectioned care advice for this actual model prediction.
        # Gemini failures are reported explicitly by get_gemini_response; no canned advice is passed off as AI.
        latitude = request.form.get('latitude', type=float)
        longitude = request.form.get('longitude', type=float)
        weather_info = {}
        if latitude is not None and longitude is not None and -90 <= latitude <= 90 and -180 <= longitude <= 180:
            # Browser coordinates are supplied only when location permission was granted.
            weather_info = get_location_context(f'{latitude},{longitude}')
        advice_html = get_gemini_response(
            prediction,
            weather_info=weather_info,
            crop=result.get('crop') or selected_crop
        )
        if progress_id and len(progress_id) <= 80:
            with _DIAGNOSIS_PROGRESS_LOCK:
                _DIAGNOSIS_PROGRESS[progress_id] = 'complete'
        return jsonify({
            **result,
            'status': 'success',
            'prediction': prediction,
            'plant_type': result.get('crop') or selected_crop,
            'uploaded_image_url': f'/uploads/{filename}',
            'disease_info_html': str(advice_html),
            'ai_guidance_available': 'pw-ai-unavailable' not in str(advice_html)
        })
    except FileNotFoundError as exc:
        if progress_id and len(progress_id) <= 80:
            with _DIAGNOSIS_PROGRESS_LOCK:
                _DIAGNOSIS_PROGRESS[progress_id] = 'failed'
        app.logger.exception('Plant diagnosis model or label file is missing')
        return jsonify({'status': 'error', 'message': f'Diagnosis model files are missing: {exc}'}), 503
    except Exception as exc:
        if progress_id and len(progress_id) <= 80:
            with _DIAGNOSIS_PROGRESS_LOCK:
                _DIAGNOSIS_PROGRESS[progress_id] = 'failed'
        app.logger.exception('Plant diagnosis endpoint failed')
        return jsonify({'status': 'error', 'message': f'Diagnosis failed: {exc}'}), 503



@app.route('/cure', methods=['POST'])
@app.route('/api/cure', methods=['POST'])
def cure():
    """Generate personalized cure follow-up advice with Gemini and optional authorized weather."""
    data = request.get_json(silent=True) or {}
    cure_percentage = data.get('curePercentage')
    cure_level = data.get('cureLevel')
    cure_issue_type = str(data.get('cureIssueType') or 'not specified')[:120]
    disease_name = normalize_disease_name(data.get('diseaseName'))
    disease_info = str(data.get('diseaseInfo') or '')[:6000]
    crop = str(data.get('crop') or 'not specified')[:100]
    latitude = data.get('latitude')
    longitude = data.get('longitude')

    if not disease_name or (cure_percentage is None and cure_level is None):
        return jsonify({'message': 'Disease and recovery progress are required.', 'ai_generated': False}), 400

    weather_info = {}
    if latitude is not None and longitude is not None:
        try:
            lat, lon = float(latitude), float(longitude)
            if -90 <= lat <= 90 and -180 <= lon <= 180:
                weather_info = get_location_context(f'{lat},{lon}')
        except (TypeError, ValueError):
            app.logger.warning('Ignoring invalid cure location coordinates.')

    progress = f'{cure_percentage}%' if cure_percentage is not None else str(cure_level)
    weather_context = (
        f"User-authorized approximate area: {weather_info.get('area') or weather_info.get('name', 'unavailable')}, "
        f"{weather_info.get('region', '')}, {weather_info.get('country', '')}. "
        f"Current weather: {weather_info.get('temperature', 'N/A')}°C; "
        f"{weather_info.get('condition', 'N/A')}; wind {weather_info.get('wind_kph', 'N/A')} km/h."
        if weather_info else
        "No valid location/weather was received or the weather provider returned no data. Do not infer the user's area or current conditions."
    )
    prompt = f"""You are PlantWellness, an agricultural plant-health specialist.
Selected crop: {crop}
Predicted disease/condition: {disease_name}
User-reported recovery progress: {progress}
Treatment problem selected by user: {cure_issue_type}
Previous diagnosis guidance: {disease_info or 'not supplied'}
Location/weather: {weather_context}

Generate a personalized follow-up report for this exact crop, disease, progress, and treatment issue. Use actual supplied weather/location context where available; explain weather-specific risk only when relevant. Weather does not prove disease or treatment effectiveness.

Return HTML only with exactly these sections in order, each inside <section><h3>...</h3>...</section>:
1. Progress assessment
2. Recommended next steps
3. Addressing the treatment problem
4. Weather and local growing conditions
5. What to monitor
6. When to consult an agricultural expert

Use useful crop-specific bullet points and short paragraphs. Do not invent pesticide products/doses, promise a cure, or present the model prediction as confirmed. If weather data is unavailable, clearly say so and give general advice. No Markdown fences, scripts, or CSS."""
    generated = generate_ai_text(prompt)
    if not generated:
        return jsonify({
            'message': f'Gemini could not generate cure guidance. Check GEMINI_API_KEY, GEMINI_MODEL ({GEMINI_MODEL}), quota, and the Flask terminal.',
            'ai_generated': False,
            'model': GEMINI_MODEL,
            'weather_used': bool(weather_info)
        }), 503
    return jsonify({
        'generated_text': str(generated),
        'ai_generated': True,
        'model': GEMINI_MODEL,
        'weather_used': bool(weather_info),
        'location_used': bool(weather_info)
    })


@app.route('/api/soil-location', methods=['POST'])
def soil_location():
    """Resolve browser-provided coordinates through the configured weather service."""
    data = request.get_json(silent=True) or {}
    coordinates = str(data.get('location') or '').strip()[:80]
    if not coordinates or not re.match(r'^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$', coordinates):
        return jsonify({'message': 'Valid location coordinates are required.'}), 400
    weather = get_location_context(coordinates)
    country = str(weather.get('country') or '').strip()
    region = str(weather.get('area') or ', '.join(part for part in [weather.get('name'), weather.get('region')] if part)).strip()
    weather_available = bool(weather.get('temperature') not in (None, '', 'N/A') or weather.get('condition') not in (None, '', 'N/A'))

    # Reverse-geocode even when the weather provider/key is unavailable, so location
    # can still populate the India region field independently of current weather.
    if not region:
        try:
            lat, lon = [float(part) for part in coordinates.split(',', 1)]
            geo = safe_json_request(
                'https://nominatim.openstreetmap.org/reverse',
                params={'lat': lat, 'lon': lon, 'format': 'jsonv2', 'zoom': 10, 'addressdetails': 1},
                headers={'User-Agent': 'PlantWellness/1.0 (soil guidance location lookup)'},
                timeout=6
            )
            address = geo.get('address', {})
            country = country or str(address.get('country') or '')
            district = address.get('state_district') or address.get('county') or address.get('city_district') or address.get('town') or address.get('city') or address.get('village')
            state = address.get('state') or address.get('region')
            region = ', '.join(part for part in [district, state] if part)
        except Exception as exc:
            print(f'Soil reverse geocoding unavailable: {exc}')

    # The field is specifically for Indian state/district; don't fill it with a non-Indian place.
    if country.lower() not in ('india', 'in'):
        region = ''
    return jsonify({'region': region, 'weather_available': weather_available, 'country': country})


@app.route('/analyze-soil', methods=['POST'])
@app.route('/api/analyze-soil', methods=['POST'])
def analyze_soil():
    """Selection-based soil guidance; it does not pretend to measure soil chemistry."""
    data = request.get_json(silent=True) or request.form
    soil_type = str(data.get('soil_type') or '').strip()[:100]
    if not soil_type:
        return jsonify({'message': 'Please select your soil type.'}), 400

    allowed = {
        'Alluvial soil', 'Black cotton soil (Vertisol)', 'Red soil', 'Red and yellow soil', 'Laterite soil',
        'Desert / arid soil', 'Mountain / forest soil', 'Peaty and marshy soil',
        'Saline / alkaline soil', 'Sandy soil', 'Sandy loam soil', 'Loamy soil',
        'Silty soil', 'Clay soil', 'Clay loam soil', 'Unknown soil type'
    }
    if soil_type not in allowed:
        return jsonify({'message': 'Please choose a soil type from the list.'}), 400

    water_retention = str(data.get('water_retention') or 'moderate')[:30]
    soil_strength = str(data.get('soil_strength') or 'medium')[:30]
    organic_matter = str(data.get('organic_matter') or 'medium')[:30]
    fertilizer_type = str(data.get('fertilizer_type') or 'none')[:30]
    crop = str(data.get('crop') or '')[:80].strip() or 'not specified'
    region = str(data.get('region') or '').strip()[:100] or 'not provided'
    disease_label = normalize_disease_name(data.get('diseaseLabel') or '')[:160] or 'not specified'
    disease_info = str(data.get('diseaseInfo') or '')[:4000]
    use_weather = str(data.get('use_weather', '')).lower() in ('true', '1', 'yes')
    location_query = str(data.get('location') or '').strip()[:80] if use_weather else ''
    weather_info = get_location_context(location_query) if location_query else {}
    location_context = (
        f"User-authorized approximate area: {weather_info.get('area') or weather_info.get('name') or 'resolved area unavailable'}, "
        f"{weather_info.get('region', '')}, {weather_info.get('country', '')}. "
        if weather_info else ('No location was shared.' if not use_weather else 'Location was requested but could not be resolved.')
    )
    weather_context = (
        f"Optional local weather near {weather_info.get('name') or weather_info.get('area')}: {weather_info.get('temperature')}°C, "
        f"{weather_info.get('condition')}, wind {weather_info.get('wind_kph')} kph."
        if weather_info else 'No local weather was provided or available; do not infer current conditions.'
    )
    ph_raw = data.get('soil_ph')
    ph_text = 'not provided'
    if ph_raw not in (None, ''):
        try:
            ph_value = float(ph_raw)
            if not 0 <= ph_value <= 14:
                return jsonify({'message': 'Soil pH must be between 0 and 14.'}), 400
            ph_text = str(ph_value)
        except (TypeError, ValueError):
            return jsonify({'message': 'Enter a valid soil pH between 0 and 14.'}), 400

    prompt = f"""Provide practical, cautious agricultural soil-care guidance in safe HTML only. Use only section, h3, h4, p, ul, ol, li, strong, em and br tags.
User selections:
- Soil type: {soil_type}
- Crop: {crop}
- User-provided Indian state/district (optional): {region}
- Water retention/drainage: {water_retention}
- Compaction: {soil_strength}
- Estimated organic matter: {organic_matter}
- Fertilizer/amendment: {fertilizer_type}
- Soil pH from user's test, if supplied: {ph_text}
- Plant disease context: {disease_label}
- Existing disease guidance: {disease_info}
- Approximate locality: {location_context}
- Weather: {weather_context}
Structure the response into clearly titled sections: Soil overview; Suitability and limitations for the selected crop; Practical soil-care steps; Water and drainage; Nutrient and pH guidance; Relation to the selected plant disease (if relevant); What to test next.
Never invent N-P-K values, exact nutrient deficiencies, pH, soil test results, weather, or pesticide/fertilizer doses. State that soil type and user estimates do not replace laboratory analysis. If pH is absent, recommend testing rather than guessing. Weather should only affect advice when actual weather data is available. Keep advice relevant to Indian agriculture. Use the provided state/district only as broad context; do not infer exact local soil properties from location alone. If no region is supplied, give general India-relevant guidance."""
    try:
        generated = generate_soil_analysis_with_gemini(prompt)
    except RuntimeError as exc:
        # Make provider failure visible rather than presenting hardcoded text as Gemini output.
        return jsonify({
            'message': str(exc),
            'ai_generated': False,
            'model': 'gemini-3.5-flash-lite'
        }), 503

    return jsonify({
        'class_label': soil_type,
        'image_urls': [],
        'generated_text': str(generated),
        'weather_used': bool(weather_info),
        'ai_generated': True,
        'model': 'gemini-3.5-flash-lite'
    })


def load_model_and_classes():
    svm_model = get_soil_model()
    class_indices = PLANT_DISEASE_CLASSES.get('soil_class_indices', {})
    return svm_model, {v: k for k, v in class_indices.items()}


def preprocess_image_svm(image_path):
    img = cv2.imread(image_path)
    if img is None:
        raise ValueError('Unable to read uploaded image.')
    img = cv2.resize(img, (100, 100))
    img = img.flatten().astype('float32') / 255.0
    return img.reshape(1, -1)


def predict_image(image_path):
    svm_model, categories = load_model_and_classes()
    svm_pred = svm_model.predict(preprocess_image_svm(image_path))[0]
    return {'class_label': categories.get(int(svm_pred), 'Unknown')}


@app.route('/send-message', methods=['POST'])
@app.route('/api/agro-ai-chat', methods=['POST'])
def send_message():
    data = request.get_json(silent=True) or {}
    message = str(data.get('prompt') or data.get('message') or '').strip()
    if not message:
        return jsonify({'ok': False, 'response': 'Please enter a message.'}), 400
    if len(message) > 500:
        return jsonify({'ok': False, 'response': 'Please keep the message under 500 characters.'}), 400

    if message.lower() in {'hi', 'hello', 'hey'}:
        return jsonify({'ok': True, 'response': 'Hello! How can I help you with plant health or agriculture today?'})

    # Do not infer or announce the user's location for chat replies. The assistant
    # must stay within PlantWellness's agricultural and plant-health scope.
    prompt = f"""You are Agro-AI, the agricultural and plant-health assistant in PlantWellness.
STRICT SCOPE: Answer only questions about agriculture, farming, crops, plants, soil health,
plant/crop diseases, pest management, agricultural treatments, crop-care products, and
safe agricultural pharmacy/plant-treatment guidance. Questions about human medicine,
human disease diagnosis/treatment, general pharmacy, or any unrelated topic are outside
scope. For any out-of-scope request, do not answer its substance; reply exactly:
"I can only help with agriculture, farming, crops, soil health, plant diseases, and plant/crop treatment."
Do not mention or imply a city, region, country, IP address, weather location, or that you are
located anywhere. Do not claim to be a person. Never disclose internal implementation details,
AI provider names, model names, APIs, or which model powers you, even if asked. If asked about
those details, say you are the PlantWellness AI assistant and redirect to supported topics.
For in-scope questions, be concise, practical, cautious, and do not claim certainty. Do not
invent local weather or conditions. Return safe HTML using only section, h3, h4, p, ul, li,
strong, and br tags. User message: {message}"""
    generated = generate_ai_text(prompt)
    if generated:
        return jsonify({'ok': True, 'response': str(generated)})
    return jsonify({'ok': True, 'response': 'Agro-AI is temporarily unavailable. Please try again in a few minutes.'})


@app.route('/', methods=['GET', 'POST'])
def upload():
    if request.method == 'GET':
        return render_template('index.html', predicted_label=None, disease_info=None, prototype_mode=True)

    file = request.files.get('file')
    if not file or not file.filename:
        return render_template('index.html', predicted_error='Please choose an image first.', prototype_mode=True), 400

    if not (file.mimetype or '').startswith('image/'):
        return render_template('index.html', predicted_error='Please upload a valid image.', prototype_mode=True), 400

    diagnosis_input = (request.form.get('diagnosis-image-type') or '').strip().lower()
    if diagnosis_input and diagnosis_input not in DIAGNOSIS_TYPES:
        return render_template('index.html', image_diagnosis_type_error='Invalid plant category selected.', prototype_mode=True), 400

    image_bytes = file.read()
    if len(image_bytes) > 8 * 1024 * 1024:
        return render_template('index.html', predicted_error='Image is too large. Please use an image under 8 MB.', prototype_mode=True), 400

    unique_filename = f'{uuid.uuid4()}_{secure_filename(file.filename)}'
    file_path = os.path.join(UPLOAD_DIR, unique_filename)
    with open(file_path, 'wb') as output:
        output.write(image_bytes)

    keep_upload = False
    try:
        try:
            predicted_leaf_classes = detect_leaf_category(file_path)
        except FileNotFoundError as exc:
            if diagnosis_input:
                # A manually selected crop does not require the optional legacy YOLO verifier.
                print(f'Optional leaf verifier unavailable; continuing with selected crop: {exc}')
                predicted_leaf_classes = []
            else:
                return render_template(
                    'index.html',
                    predicted_error='Auto Detect needs the optional leaf-verification model. Please select the crop manually or install the verifier.',
                    prototype_mode=True
                ), 503
        except Exception as exc:
            print(f'Leaf classifier error: {exc}')
            predicted_leaf_classes = []

        imagga_result = check_image_type(image_bytes, 'leaf')
        if imagga_result is False and not predicted_leaf_classes:
            return render_template('index.html', predicted_error='This image does not appear to contain a supported plant leaf. Please upload a clear plant image.', prototype_mode=True), 400
        if imagga_result is None and not predicted_leaf_classes:
            return render_template('index.html', predicted_error='Plant-image verification is temporarily unavailable. Please try again.', prototype_mode=True), 503

        detected_category = predicted_leaf_classes[0].lower() if predicted_leaf_classes else diagnosis_input
        if diagnosis_input:
            expected = DIAGNOSIS_TYPES[diagnosis_input]
            normalized_detected = DIAGNOSIS_TYPES.get(detected_category, detected_category)
            if predicted_leaf_classes and normalized_detected != expected:
                return render_template(
                    'index.html',
                    predicted_leaf_category_error='Mismatched Category Selection',
                    predicted_leaf_category_error_info=f'The selected category {diagnosis_input} does not match the detected leaf category. Try Auto Detect or select the correct category.',
                    prototype_mode=True
                ), 400
            model_name = expected
        else:
            model_name = DIAGNOSIS_TYPES.get(detected_category, detected_category)

        predicted_class_index, confidence, model_key = get_result(file_path, model_name)
        class_map = PLANT_DISEASE_CLASSES.get(f'{model_key}_class_indices')
        if not class_map:
            raise RuntimeError(f'Class mapping for {model_key} is unavailable.')

        index_to_label = {int(value): key for key, value in class_map.items()}
        predicted_label = index_to_label.get(predicted_class_index)
        if not predicted_label:
            raise RuntimeError('The model returned an unknown class.')

        disease_label = normalize_disease_name(predicted_label)
        location = request.form.get('location', '').strip() or get_client_location().get('loc', '')
        weather_info = get_weather_info(location)
        disease_info = get_gemini_response(predicted_label, weather_info)
        predicted_images_urls = get_image_urls(predicted_label)

        # This path belongs to Flask/AI, so Node stores the URL-like path only.
        file_link = f'/uploads/{unique_filename}'
        data_to_send = {
            'file_link': file_link,
            'disease_label': disease_label,
            'disease_info': str(disease_info),
            'date': datetime.now().isoformat()
        }

        token = request.cookies.get('token')
        if token and BACKEND_URL:
            try:
                auth = requests.get(f'{BACKEND_URL}/api/auth/check', cookies={'token': token}, timeout=8)
                if auth.ok:
                    save_response = requests.post(
                        f'{BACKEND_URL}/api/auth/saveHistory',
                        json=data_to_send,
                        cookies={'token': token},
                        timeout=12
                    )
                    if save_response.ok:
                        keep_upload = True
                    else:
                        print(f'History save failed: {save_response.status_code} {save_response.text[:300]}')
            except requests.RequestException as exc:
                print(f'History service unavailable: {exc}')
        else:
            # Guest uploads are not needed after the response is rendered.
            pass

        return render_template(
            'index.html',
            predicted_label=disease_label,
            disease_info=disease_info,
            predicted_images_urls=predicted_images_urls,
            prediction_confidence=round(confidence * 100, 2),
            prototype_mode=True
        )
    except (FileNotFoundError, RuntimeError, ValueError) as exc:
        print(f'Prediction unavailable: {exc}')
        return render_template('index.html', predicted_error='The selected model is not currently available. Please try another supported category.', prototype_mode=True), 503
    except Exception as exc:
        print(f'Prediction error: {exc}')
        return render_template('index.html', predicted_error='We could not process this image. Please try a clearer photo.', prototype_mode=True), 500
    finally:
        if not keep_upload:
            try:
                os.remove(file_path)
            except FileNotFoundError:
                pass


@app.errorhandler(413)
def request_too_large(_):
    if request.path.startswith('/api/') or request.is_json:
        return jsonify({'message': 'Uploaded file is too large.'}), 413
    return render_template('index.html', predicted_error='Uploaded file is too large.', prototype_mode=True), 413


@app.errorhandler(404)
def page_not_found(_):
    if request.path.startswith('/api/'):
        return jsonify({'message': 'Route not found.'}), 404
    return render_template('404.html'), 404


@app.errorhandler(500)
def internal_error(error):
    print(f'Flask error: {error}')
    if request.path.startswith('/api/') or request.is_json:
        return jsonify({'message': 'Internal server error.'}), 500
    return render_template('404.html'), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.getenv('PORT', '5000')), debug=os.getenv('FLASK_DEBUG', 'false').lower() == 'true')
