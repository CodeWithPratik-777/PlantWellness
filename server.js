const express = require('express');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const History = require('./models/History');
const User = require('./models/User');
const SharePost = require('./models/SharePosts');
require('dotenv').config();

const authRoutes = require('./routes/authRoutes');
const { protect } = require('./middleware/authMiddleware');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const AI_BACKEND_URL = String(process.env.AI_BACKEND_URL || process.env.FLASK_URL || 'https://plantwellness-ai.onrender.com').replace(/\/$/, '');
const FRONTEND_URL = String(process.env.frontend_url || process.env.FRONTEND_URL || '').replace(/\/$/, '');
const DATABASE_URI = process.env.DATABASE_URI;

// Render free instances can return a temporary 502 while the AI service wakes.
// Wait for its health endpoint before sending a diagnosis request.
async function waitForAIBackendReady(maxWaitMs = 90000) {
  if (!AI_BACKEND_URL) throw new Error('AI_BACKEND_URL is not configured');
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${AI_BACKEND_URL}/health`, {
        method: 'GET',
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        signal: controller.signal
      });
      const payload = await response.json().catch(() => ({}));
      if (response.ok && payload.status === 'ok') return true;
    } catch (_) {
      // A timeout, cold-start page, or temporary connection error means keep waiting.
    } finally {
      clearTimeout(timeout);
    }
    await new Promise(resolve => setTimeout(resolve, 2500));
  }
  return false;
}

// ---------- Core middleware ----------
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());
app.use(cors({
  origin: FRONTEND_URL || true,
  credentials: true
}));

// ---------- Directories / static files ----------
const uploadDirs = [
  path.join(__dirname, 'uploads'),
  path.join(__dirname, 'uploads', 'diagnosis'),
  path.join(__dirname, 'static', 'images', 'user profile pictures'),
  path.join(__dirname, 'static', 'images', 'user community posts')
];
for (const dir of uploadDirs) fs.mkdirSync(dir, { recursive: true });

app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  maxAge: '1h',
  fallthrough: true
}));
app.use('/static', express.static(path.join(__dirname, 'static'), {
  maxAge: '1h',
  fallthrough: true
}));

// EJS templates were originally written with Flask's url_for(). Keep the
// templates portable instead of rewriting every HTML file.
app.locals.url_for = function urlFor(endpoint, options = {}) {
  if (endpoint === 'static') {
    const filename = String(options.filename || '').replace(/^\/+/, '');
    return `/static/${filename}`;
  }
  if (endpoint === 'runtime_config') return '/runtime-config.js';
  return '/';
};

app.set('views', path.join(__dirname, 'templates'));
app.set('view engine', 'html');

// Tiny trusted-template renderer for the project's existing EJS-style HTML.
// This keeps the prototype self-contained and avoids a template-engine
// dependency. Supported syntax: <% code %>, <%= escaped expression %>,
// and <%- raw expression %>.
function renderTemplateFile(filePath, locals, callback) {
  try {
    const source = fs.readFileSync(filePath, 'utf8');
    const parts = source.split(/(<%[=-]?[\s\S]*?%>)/g);
    let code = 'let __out = \'\';\n';
    for (const part of parts) {
      if (part.startsWith('<%=') && part.endsWith('%>')) {
        const expr = part.slice(3, -2).trim();
        code += `__out += __escape(${expr});\n`;
      } else if (part.startsWith('<%-') && part.endsWith('%>')) {
        const expr = part.slice(3, -2).trim();
        code += `__out += (${expr} ?? '');\n`;
      } else if (part.startsWith('<%') && part.endsWith('%>')) {
        code += part.slice(2, -2) + '\n';
      } else if (part) {
        code += `__out += ${JSON.stringify(part)};\n`;
      }
    }
    code += 'return __out;';
    const renderer = new Function('locals', '__escape', `with (locals) { ${code} }`);
    const escapeHtml = (value) => String(value ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/\"/g, '&quot;').replace(/\'/g, '&#39;');
    callback(null, renderer(locals || {}, escapeHtml));
  } catch (error) {
    callback(error);
  }
}
app.engine('html', renderTemplateFile);

app.get('/health', (req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.status(200).json({ status: 'ok', service: 'plantwellness-node' });
});

app.get('/runtime-config.js', (req, res) => {
  const publicOrigin = `${req.protocol}://${req.get('host')}`;
  const frontend = publicOrigin;
  const ai = AI_BACKEND_URL;
  res.type('application/javascript').send(`window.config = Object.freeze({
  frontend_url: ${JSON.stringify(frontend)},
  backendUrl: ${JSON.stringify(frontend)},
  aiUrl: ${JSON.stringify(ai)},
  assetUrl(value) {
    if (!value) return '';
    const path = String(value);
    if (/^https?:\\/\\//i.test(path)) return path;
    return path.startsWith('/') ? this.frontend_url + encodeURI(path) : path;
  }
});`);
});

// ---------- View routes ----------
function render(view, data = {}) {
  return (req, res) => res.render(view, data);
}

app.get('/', render('index.html', {
  disease_info: null,
  predicted_label: '',
  predicted_images_urls: [],
  uploaded_image_url: '',
  prediction_confidence: null,
  predicted_error: ''
}));
app.post('/', async (req, res) => {
  // The browser posts the diagnosis image here. Store it under /uploads so
  // the result, history and community flows can all reference one stable URL.
  diagnosisUpload(req, res, async (uploadError) => {
    if (uploadError) {
      return res.status(400).render('index.html', {
        predicted_error: uploadError.message || 'Unable to upload that image.',
        disease_info: null,
        predicted_label: '',
        predicted_images_urls: [],
        uploaded_image_url: ''
      });
    }

    if (!req.file) {
      return res.status(400).render('index.html', {
        predicted_error: 'Please choose a clear JPG or PNG leaf image first.',
        disease_info: null,
        predicted_label: '',
        predicted_images_urls: [],
        uploaded_image_url: ''
      });
    }

    const uploadedImageUrl = `/uploads/diagnosis/${req.file.filename}`;
    try {
      const buffer = fs.readFileSync(req.file.path);
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: req.file.mimetype }), req.file.originalname);
      form.append('diagnosis_type', String(req.body['diagnosis-image-type'] || '').trim());

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120000);
      let response;
      try {
        response = await fetch(`${AI_BACKEND_URL}/api/predict-disease`, {
          method: 'POST',
          body: form,
          signal: controller.signal
        });
      } finally {
        clearTimeout(timeout);
      }

      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.status === 'error') {
        throw new Error(payload.message || 'The AI inference service is unavailable right now.');
      }

      // If a signed-in user runs a diagnosis, persist the same stable image URL
      // used by the history/community screens. Guests still get the result.
      try {
        const token = req.cookies?.token;
        if (token && process.env.JWT_SECRET && mongoose.connection.readyState === 1) {
          const decoded = jwt.verify(token, process.env.JWT_SECRET);
          const history = await History.create({
            user: decoded.id,
            file_link: uploadedImageUrl,
            disease_label: String(payload.prediction || 'Result unavailable').slice(0, 300),
            disease_info: String(payload.disease_info_html || payload.disease_info || '').slice(0, 30000),
            date: new Date()
          });
          await SharePost.create({
            user: decoded.id,
            file_link: uploadedImageUrl,
            disease_label: history.disease_label,
            date: history.date
          });
        }
      } catch (saveError) {
        // Diagnosis should still be shown even if history persistence fails.
        console.error('[Diagnosis history]', saveError.message);
      }

      return res.render('index.html', {
        disease_info: payload.disease_info_html || payload.disease_info || '<p>No advisory was returned.</p>',
        predicted_label: payload.prediction || 'Result unavailable',
        predicted_images_urls: Array.isArray(payload.predicted_images_urls) ? payload.predicted_images_urls : [],
        uploaded_image_url: uploadedImageUrl,
        prediction_confidence: payload.confidence != null ? Number(payload.confidence).toFixed(1) : null,
        predicted_error: ''
      });
    } catch (error) {
      console.error('[Diagnosis]', error);
      return res.status(502).render('index.html', {
        predicted_error: error.name === 'AbortError'
          ? 'The AI service took too long to respond. Please try again.'
          : error.message || 'The AI service is unavailable right now.',
        disease_info: null,
        predicted_label: '',
        predicted_images_urls: [],
        uploaded_image_url: uploadedImageUrl
      });
    }
  });
});

app.get('/community', render('community.html'));
app.get('/community/share/:id', (req, res) => res.render('sharePost.html', { id: req.params.id }));
app.get('/pricing', render('pricing.html', { activePlan: 'free' }));
app.get('/contact', render('contactus.html'));
app.get('/contactus', render('contactus.html'));
app.get('/login', render('login.html'));
app.get('/signup', render('signup.html'));
app.get('/forgot-password', render('forgot-password.html'));
app.get(['/update-password', '/reset-password'], render('update-password.html'));
app.get(['/t&c', '/terms-and-conditions'], render('terms_and_conditions.html'));
app.get('/404', render('404.html'));

// Server-side page authorization. Never trust a role or user profile stored in the browser.
function noStore(_req, res, next) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
}
app.use(['/dashboard', '/admin-dashboard', '/history', '/news', '/community-share', '/profile', '/chat-ai', '/inbox', '/account-settings', '/manageUsers', '/manageCommunity', '/feedbacks', '/manageBannedUsers'], noStore);

async function resolvePageUser(req) {
  const token = req.cookies && req.cookies.token;
  if (!token || !process.env.JWT_SECRET) return null;
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('_id role isBanned').lean();
    if (!user || user.isBanned) return null;
    return user;
  } catch (_) { return null; }
}
function loginRedirect(req, res) {
  const next = encodeURIComponent(req.originalUrl || '/dashboard');
  return res.redirect(`/login?next=${next}`);
}
function requirePageUser(req, res, next) {
  resolvePageUser(req).then(user => {
    if (!user) return loginRedirect(req, res);
    req.pageUser = user;
    next();
  }).catch(() => loginRedirect(req, res));
}
// These two dashboard landing pages return 404 to unauthenticated visitors.
// Other protected pages keep their existing login redirect behavior.
function requireDashboardPageUser(req, res, next) {
  resolvePageUser(req).then(user => {
    if (!user) return res.status(404).set('Cache-Control', 'no-store').render('404.html');
    req.pageUser = user;
    next();
  }).catch(() => res.status(404).set('Cache-Control', 'no-store').render('404.html'));
}
function requireAdminPage(req, res, next) {
  requireDashboardPageUser(req, res, () => {
    if (String(req.pageUser.role || '').toLowerCase() !== 'admin') return res.status(404).set('Cache-Control', 'no-store').render('404.html');
    next();
  });
}

app.get('/dashboard', requireDashboardPageUser, (req, res) => res.render('dashboard/dashboard.html'));
app.get('/admin-dashboard', requireAdminPage, (req, res) => res.render('dashboard/admin dashboard/admin-dashboard.html'));

const dashboardPartials = {
  '/history': 'dashboard/history.html',
  '/news': 'dashboard/news.html',
  '/community-share': 'dashboard/community-share.html',
  '/profile': 'dashboard/profile.html',
  '/chat-ai': 'dashboard/chat-ai.html',
  '/inbox': 'dashboard/inbox.html',
  '/account-settings': 'dashboard/account-settings.html',
  '/manageUsers': 'dashboard/admin dashboard/manage-users.html',
  '/manageCommunity': 'dashboard/admin dashboard/manage-community.html',
  '/feedbacks': 'dashboard/admin dashboard/feedbacks.html',
  '/manageBannedUsers': 'dashboard/admin dashboard/manage-banned-users.html'
};
const adminPartialRoutes = new Set(['/manageUsers', '/manageCommunity', '/feedbacks', '/manageBannedUsers']);
Object.entries(dashboardPartials).forEach(([route, view]) => {
  app.get(route, adminPartialRoutes.has(route) ? requireAdminPage : requirePageUser, (req, res) => res.render(view));
});

// ---------- API ----------
app.use('/api/auth', authRoutes);

async function proxyJsonToAI(pathname, body) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(`${AI_BACKEND_URL}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  } finally {
    clearTimeout(timeout);
  }
}

app.post('/api/ai/agro-ai-chat', protect, async (req, res) => {
  try {
    const { response, data } = await proxyJsonToAI('/api/agro-ai-chat', { prompt: req.body.prompt || '' });
    return res.status(response.status).json(data);
  } catch (error) {
    console.error('[Agro-AI proxy]', error);
    return res.status(503).json({ status: 'error', message: 'Agro-AI is temporarily unavailable. Please try again.' });
  }
});

// Backwards-compatible endpoint used by older dashboard builds.
app.post('/send-message', protect, async (req, res) => {
  try {
    const { response, data } = await proxyJsonToAI('/api/agro-ai-chat', { prompt: req.body.message || '' });
    if (!response.ok || data.status === 'error') return res.status(response.status).json({ ok: false, message: data.message });
    return res.json({ ok: true, response: data.response });
  } catch (error) {
    return res.status(503).json({ ok: false, message: 'Agro-AI is temporarily unavailable.' });
  }
});

// Keep the GNews API token on the server instead of exposing it in browser JavaScript.
app.get('/api/news', async (req, res) => {
  const token = process.env.GNEWS_API_KEY;
  if (!token) return res.status(503).json({ articles: [], message: 'News service is not configured.' });
  const country = String(req.query.country || '').toUpperCase() === 'IN' ? 'IN' : 'US';
  const query = country === 'IN' ? 'agriculture India' : 'agriculture';
  try {
    const url = new URL('https://gnews.io/api/v4/search');
    url.searchParams.set('q', query);
    url.searchParams.set('token', token);
    url.searchParams.set('lang', 'en');
    url.searchParams.set('page', '1');
    const upstream = await fetch(url, { headers: { Accept: 'application/json' } });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error(`[News API] GNews returned HTTP ${upstream.status}:`, data && (data.errors || data.message || data.error) || 'No provider details');
      return res.status(200).json({ articles: [], message: upstream.status === 401 || upstream.status === 403 ? 'The news API key is invalid or not authorized. Please check GNEWS_API_KEY in Render.' : upstream.status === 429 ? 'The news provider rate limit has been reached. Please try again later.' : 'The news provider is temporarily unavailable. Please try again later.' });
    }
    return res.json({ articles: Array.isArray(data.articles) ? data.articles.slice(0, 10) : [], message: '' });
  } catch (error) {
    console.error('[News API]', error.message);
    return res.status(200).json({ articles: [], message: 'The news provider is temporarily unavailable. Please try again later.' });
  }
});

// ---------- Diagnosis upload ----------
const diagnosisStorage = multer.diskStorage({
  destination: path.join(__dirname, 'uploads', 'diagnosis'),
  filename: (req, file, cb) => {
    const safeExt = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${safeExt}`);
  }
});
const diagnosisUpload = multer({
  storage: diagnosisStorage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
    cb(null, allowed.has(file.mimetype));
  }
}).single('file');

// Progress proxy used to reveal the loading spinner only after all image gatekeepers pass.
app.get('/api/diagnosis-progress/:progressId', async (req, res) => {
  const progressId = String(req.params.progressId || '').slice(0, 80);
  try {
    // A sleeping Render AI instance may return an HTML 502 page while waking.
    // Keep the UI in its neutral checking state instead of flooding the console with 502s.
    const response = await fetch(`${AI_BACKEND_URL}/api/diagnosis-progress/${encodeURIComponent(progressId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return res.status(200).json({ stage: 'checking' });
    const payload = await response.json().catch(() => ({ stage: 'checking' }));
    return res.status(200).json(payload && typeof payload.stage === 'string' ? payload : { stage: 'checking' });
  } catch (error) {
    return res.status(200).json({ stage: 'checking' });
  }
});

// JSON endpoint for the staged crop-scoped diagnosis UI.
app.post('/api/predict-disease', (req, res) => {
  diagnosisUpload(req, res, async (uploadError) => {
    if (uploadError) return res.status(400).json({ status: 'error', message: uploadError.message || 'Upload failed. Use a JPG, PNG, or WEBP image under 8 MB.' });
    if (!req.file) return res.status(400).json({ status: 'error', message: 'Please upload a JPG, PNG, or WEBP leaf image.' });
    const selectedCrop = String(req.body.diagnosis_type || '').trim();
    if (!selectedCrop) {
      fs.promises.unlink(req.file.path).catch(() => {});
      return res.status(400).json({ status: 'error', message: 'Please select one of the 14 supported crops.' });
    }
    const imageUrl = `/uploads/diagnosis/${req.file.filename}`;
    try {
      // Wake/check the AI service before uploading the image. This avoids forwarding
      // Render's temporary cold-start 502 page as a diagnosis failure.
      const aiReady = await waitForAIBackendReady(210000);
      if (!aiReady) {
        fs.promises.unlink(req.file.path).catch(() => {});
        return res.status(503).json({ status: 'error', message: 'The AI service is still starting. Please wait a moment and try the diagnosis again.' });
      }
      const buffer = await fs.promises.readFile(req.file.path);
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: req.file.mimetype }), req.file.originalname);
      form.append('diagnosis_type', selectedCrop);
      if (req.body.progress_id) form.append('progress_id', String(req.body.progress_id).slice(0, 80));
      if (req.body.latitude) form.append('latitude', String(req.body.latitude));
      if (req.body.longitude) form.append('longitude', String(req.body.longitude));
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120000);
      let response;
      try {
        response = await fetch(`${AI_BACKEND_URL}/api/predict-disease`, { method: 'POST', body: form, signal: controller.signal });
      } finally { clearTimeout(timeout); }
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.status !== 'success') {
        fs.promises.unlink(req.file.path).catch(() => {});
        return res.status(response.status || 502).json({ ...payload, status: payload.status || 'error', message: payload.message || 'The diagnosis service could not process this image.' });
      }
      payload.uploaded_image_url = imageUrl;
      try {
        const token = req.cookies?.token;
        if (token && process.env.JWT_SECRET && mongoose.connection.readyState === 1) {
          const decoded = jwt.verify(token, process.env.JWT_SECRET);
          const history = await History.create({ user: decoded.id, file_link: imageUrl,
            disease_label: String(payload.prediction || 'Result unavailable').slice(0, 300),
            disease_info: String(payload.disease_info_html || '').slice(0, 30000), date: new Date() });
          await SharePost.create({ user: decoded.id, file_link: imageUrl, disease_label: history.disease_label, date: history.date });
        }
      } catch (saveError) { console.error('[Diagnosis history]', saveError.message); }
      return res.json(payload);
    } catch (error) {
      fs.promises.unlink(req.file.path).catch(() => {});
      console.error('[Diagnosis API]', error.message);
      return res.status(503).json({ status: 'error', message: 'The diagnosis service is unavailable. Please try again shortly.' });
    }
  });
});

// Proxy treatment guidance to Flask so the browser never calls the wrong service.
app.post('/api/cure', async (req, res) => {
  try {
    const response = await fetch(`${AI_BACKEND_URL}/api/cure`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body || {}), signal: AbortSignal.timeout(90000)
    });
    const payload = await response.json().catch(() => ({}));
    return res.status(response.status).json(payload);
  } catch (error) {
    console.error('[Cure proxy]', error.message);
    return res.status(502).json({ message: 'Treatment guidance service is unavailable. Please try again.' });
  }
});

// Backward-compatible route used by the dashboard's existing Cure modal.
app.post('/cure', async (req, res) => {
  try {
    const response = await fetch(`${AI_BACKEND_URL}/cure`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(90000)
    });
    const payload = await response.json().catch(() => ({}));
    return res.status(response.status).json(payload);
  } catch (error) {
    console.error('[Cure guidance proxy]', error.message);
    return res.status(502).json({ message: 'Treatment guidance service is unavailable. Please try again.' });
  }
});

// Selection-based soil analysis proxy. The dashboard sends JSON selections,
// not a soil image; keep the browser and Flask contracts aligned.
app.post('/api/analyze-soil', async (req, res) => {
  try {
    const response = await fetch(`${AI_BACKEND_URL}/api/analyze-soil`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(90000)
    });
    const payload = await response.json().catch(() => ({}));
    return res.status(response.status).json(payload);
  } catch (error) {
    console.error('[Soil analysis proxy]', error.message);
    return res.status(502).json({ message: 'Soil analysis service is unavailable. Please try again.' });
  }
});

// Persist diagnosis feedback in the existing Feedback collection.
app.post('/api/diagnosis-feedback', async (req, res) => {
  try {
    const { predicted_label, feedback } = req.body || {};
    const allowed = new Set(['happy', 'neutral', 'sad']);
    const label = String(predicted_label || '').trim().slice(0, 300);
    if (!label || !allowed.has(feedback)) return res.status(400).json({ success: false, message: 'Select a feedback option for a diagnosis.' });
    const Feedback = require('./models/Feedback');
    await Feedback.findOneAndUpdate(
      { predicted_label: label },
      { $setOnInsert: { predicted_label: label }, $inc: { [`feedback_counts.${feedback}`]: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return res.json({ success: true, message: 'Thanks for your feedback.' });
  } catch (error) {
    console.error('[Diagnosis feedback]', error.message);
    return res.status(503).json({ success: false, message: 'Feedback could not be saved right now.' });
  }
});

// ---------- Errors / startup ----------
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ success: false, message: 'Endpoint not found.' });
  return res.status(404).render('404.html');
});

app.use((err, req, res, next) => {
  console.error('[Application Error]:', err.stack || err);
  if (res.headersSent) return next(err);
  return res.status(500).json({ success: false, message: 'A server error occurred. Please try again later.' });
});

async function start() {
  if (DATABASE_URI) {
    try {
      await mongoose.connect(DATABASE_URI, { serverSelectionTimeoutMS: 10000 });
      console.log('[MongoDB] Connected');
    } catch (error) {
      console.error('[MongoDB] Connection failed:', error.message);
      console.error('The website will still start, but account/community APIs will be unavailable until MongoDB is reachable.');
    }
  } else {
    console.warn('[MongoDB] DATABASE_URI is not configured.');
  }

  app.listen(PORT, () => {
    console.log(`Plant Wellness web/API server running on http://localhost:${PORT}`);
    console.log(`AI backend: ${AI_BACKEND_URL}`);
  });
}

start();

module.exports = app;
