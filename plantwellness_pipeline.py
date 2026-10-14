"""Lightweight staged PlantWellness inference pipeline.

The OOD energy threshold is a configurable prototype threshold and should be
calibrated against representative supported/unsupported images before production.
"""
from __future__ import annotations

import os
import threading
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent
MODEL_DIR = ROOT / "trained_model"
GATEKEEPER_PATH = MODEL_DIR / "plant_gatekeeper_model.keras"
CROP_VERIFIER_PATH = MODEL_DIR / "crop_verifier.tflite"
DISEASE_MODEL_PATH = MODEL_DIR / "plant_disease_single_model.tflite"
CROP_LABELS_PATH = MODEL_DIR / "crop_14_labels.txt"
DISEASE_LABELS_PATH = MODEL_DIR / "class_labels.txt"
ENERGY_THRESHOLD = float(os.getenv("PLANT_OOD_ENERGY_THRESHOLD", "7.0"))

BOTANICAL_FAMILIES = {
    "Rosaceae": ["Apple", "Peach", "Cherry (including sour)", "Strawberry"],
    "Solanaceae": ["Tomato", "Potato", "Pepper, bell"],
    "Vitaceae": ["Grape"],
    "Rutaceae": ["Orange"],
    "Poaceae": ["Corn (maize)"],
    "Cucurbitaceae": ["Squash"],
    "Fabaceae": ["Soybean"],
    "Ericaceae": ["Blueberry"],
    # Kept as a distinct project-specific group for compatibility with the supplied design.
    "Rosaceae_Rubus": ["Raspberry"],
}

_GATEKEEPER: Any = None
_INTERPRETERS: dict[str, Any] = {}
_LABELS: dict[str, list[str]] = {}
# TFLite interpreters are not safe to invoke concurrently; serialize inference to cap peak RAM.
_INFERENCE_LOCK = threading.Lock()


def _load_labels(path: Path) -> list[str]:
    if not path.exists():
        raise FileNotFoundError(f"Required labels file is missing: {path}")
    return [line.strip() for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def _crop_labels() -> list[str]:
    if "crops" not in _LABELS:
        _LABELS["crops"] = [x.replace("_", " ") for x in _load_labels(CROP_LABELS_PATH)]
    return _LABELS["crops"]


def _disease_labels() -> list[str]:
    if "diseases" not in _LABELS:
        _LABELS["diseases"] = _load_labels(DISEASE_LABELS_PATH)
    return _LABELS["diseases"]


def _load_tflite(key: str, path: Path):
    if key in _INTERPRETERS:
        return _INTERPRETERS[key]
    if not path.exists():
        raise FileNotFoundError(f"Required model is missing: {path}")
    # Prefer the standalone LiteRT runtime. TensorFlow 2.18's bundled TFLite
    # interpreter can raise IndexError while reading some valid model metadata
    # (notably quantization parameters on Windows). LiteRT is the maintained
    # runtime for these .tflite artifacts.
    interpreter = None
    runtime_errors = []
    try:
        from ai_edge_litert.interpreter import Interpreter
        interpreter = Interpreter(model_path=str(path), num_threads=2)
    except ImportError as exc:
        runtime_errors.append(f"LiteRT unavailable: {exc}")
    except Exception as exc:
        runtime_errors.append(f"LiteRT could not load {path.name}: {exc}")

    if interpreter is None:
        try:
            from tflite_runtime.interpreter import Interpreter
            interpreter = Interpreter(model_path=str(path), num_threads=2)
        except ImportError as exc:
            runtime_errors.append(f"tflite-runtime unavailable: {exc}")
        except Exception as exc:
            runtime_errors.append(f"tflite-runtime could not load {path.name}: {exc}")

    if interpreter is None:
        try:
            import tensorflow as tf
            interpreter = tf.lite.Interpreter(model_path=str(path), num_threads=2)
        except Exception as exc:
            runtime_errors.append(f"TensorFlow Lite could not load {path.name}: {exc}")
            raise RuntimeError(
                "Unable to load the TFLite model. Install ai-edge-litert and restart the Flask service. "
                + " | ".join(runtime_errors)
            ) from exc

    try:
        interpreter.allocate_tensors()
    except Exception as exc:
        raise RuntimeError(
            f"Could not allocate tensors for {path.name}. Check that the model file is complete and compatible: {exc}"
        ) from exc
    _INTERPRETERS[key] = interpreter
    return interpreter


def _load_gatekeeper():
    global _GATEKEEPER
    if _GATEKEEPER is None:
        if not GATEKEEPER_PATH.exists():
            raise FileNotFoundError(f"Required model is missing: {GATEKEEPER_PATH}")
        import tensorflow as tf
        _GATEKEEPER = tf.keras.models.load_model(GATEKEEPER_PATH, compile=False)
    return _GATEKEEPER


def _prepare_input(image_array: np.ndarray, detail: dict[str, Any]) -> np.ndarray:
    """Adapt raw RGB 0..255 pixels to the model's declared tensor dtype."""
    shape = tuple(int(v) for v in detail["shape"])
    height, width = (shape[1], shape[2]) if len(shape) == 4 and shape[1] > 0 and shape[2] > 0 else (224, 224)
    resized = np.asarray(Image.fromarray(image_array.astype(np.uint8)).resize((width, height)), dtype=np.float32)
    tensor = resized[None, ...]
    dtype = detail["dtype"]
    if np.issubdtype(dtype, np.integer):
        params = detail.get("quantization_parameters", {})
        scales = params.get("scales", [])
        zeros = params.get("zero_points", [])
        scale = float(scales[0]) if len(scales) else float(detail.get("quantization", (0.0, 0))[0])
        zero = int(zeros[0]) if len(zeros) else int(detail.get("quantization", (0.0, 0))[1])
        if scale > 0:
            tensor = np.round(tensor / scale + zero)
        limits = np.iinfo(dtype)
        tensor = np.clip(tensor, limits.min, limits.max)
    return tensor.astype(dtype)


def _dequantize(output: np.ndarray, detail: dict[str, Any]) -> np.ndarray:
    result = output.astype(np.float32)
    if np.issubdtype(output.dtype, np.integer):
        params = detail.get("quantization_parameters", {})
        scales = params.get("scales", [])
        zeros = params.get("zero_points", [])
        scale = float(scales[0]) if len(scales) else float(detail.get("quantization", (0.0, 0))[0])
        zero = int(zeros[0]) if len(zeros) else int(detail.get("quantization", (0.0, 0))[1])
        if scale > 0:
            result = (result - zero) * scale
    return result


def _softmax(values: np.ndarray) -> np.ndarray:
    values = np.asarray(values, dtype=np.float64).reshape(-1)
    shifted = values - np.max(values)
    exp = np.exp(np.clip(shifted, -80, 80))
    return exp / (np.sum(exp) + 1e-12)


def _energy(logits: np.ndarray) -> float:
    values = np.asarray(logits, dtype=np.float64).reshape(-1)
    maximum = float(np.max(values))
    return maximum + float(np.log(np.sum(np.exp(np.clip(values - maximum, -80, 80)))))


def _canonical(value: str) -> str:
    return " ".join(str(value).lower().replace("_", " ").replace(",", " ").replace("(", " ").replace(")", " ").split())


def _crop_from_label(label: str) -> str:
    return label.split("___", 1)[0].replace("_", " ")


def _botanical_family(crop: str) -> str:
    for family, members in BOTANICAL_FAMILIES.items():
        if any(_canonical(member) == _canonical(crop) for member in members):
            return family
    return _canonical(crop)


def _gatekeeper(image_array: np.ndarray) -> tuple[bool, str, float, list[str]]:
    import tensorflow as tf
    model = _load_gatekeeper()
    gate_input = tf.keras.applications.mobilenet_v2.preprocess_input(image_array.astype(np.float32).copy())
    prediction = np.asarray(model.predict(gate_input[None, ...], verbose=0)).reshape(-1)
    decoded = tf.keras.applications.mobilenet_v2.decode_predictions(prediction[None, ...], top=5)[0]
    tags = [str(item[1]).lower() for item in decoded]
    foliage_keywords = ["leaf", "pot", "buckeye", "head_of_cabbage", "cardoon", "daisy", "zucchini", "corn"]
    texture_artifacts = ["electric_ray", "stingray", "poncho", "vestment", "velvet", "quilt", "carpet", "handkerchief"]
    has_foliage = any(any(word in tag for word in foliage_keywords) for tag in tags)
    has_texture = any(any(word in tag for word in texture_artifacts) for tag in tags)
    small = np.asarray(Image.fromarray(image_array.astype(np.uint8)).resize((64, 64)), dtype=np.float32)
    green_dominance = float(np.mean(small[:, :, 1])) > float(np.mean(small[:, :, 0])) * 0.82
    accepted = has_foliage or (has_texture and green_dominance)
    top_name = str(decoded[0][1]).replace("_", " ") if decoded else "unknown object"
    confidence = float(decoded[0][2]) if decoded else 0.0
    return accepted, top_name, confidence, tags


def _diagnose_plant_locked(image_path: str | Path, selected_crop: str, top_k: int = 3) -> dict[str, Any]:
    path = Path(image_path)
    if not path.exists():
        return {"status": "error", "message": "Uploaded image could not be found."}
    crops = _crop_labels()
    target = next((crop for crop in crops if _canonical(crop) == _canonical(selected_crop)), None)
    if target is None:
        return {"status": "invalid_crop_selection", "message": f"Select a supported crop: {', '.join(crops)}."}

    # Keep the original upload unchanged on disk, but bound the in-memory working
    # image before preparing model tensors. This avoids large RGB copies for 4K+
    # uploads while preserving the same 224x224 model input dimensions.
    with Image.open(path) as opened:
        opened.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
        with opened.convert("RGB") as raw:
            with raw.resize((224, 224), Image.Resampling.BILINEAR) as resized:
                image_array = np.asarray(resized, dtype=np.uint8).copy()

    # Stage 1: Generic ImageNet MobileNetV2 gatekeeper.
    accepted, detected_object, gate_confidence, tags = _gatekeeper(image_array)

    if not accepted:
        return {
            "status": "rejected",
            "stage": "gatekeeper",
            "detected_object": detected_object,
            "confidence": round(gate_confidence * 100, 2),
            "message": (
                "We couldn't confidently identify a plant in this image. "
                "Please upload a clear photo of a plant leaf."
            )
        }

    # Stage 2: 14-crop OOD verifier; dequantize outputs before stable log-sum-exp.
    crop_interpreter = _load_tflite("crop", CROP_VERIFIER_PATH)
    crop_input = crop_interpreter.get_input_details()[0]
    crop_output = crop_interpreter.get_output_details()[0]
    crop_interpreter.set_tensor(crop_input["index"], _prepare_input(image_array, crop_input))
    crop_interpreter.invoke()
    crop_logits = _dequantize(crop_interpreter.get_tensor(crop_output["index"]), crop_output).reshape(-1)
    energy = _energy(crop_logits)
    # Use the verifier's predicted crop as a second signal before rejecting an
    # otherwise plant-like image. Some supported leaf images can have a low
    # aggregate energy score even when the verifier's top crop is relevant.
    verifier_probs = _softmax(crop_logits)
    verifier_top_crop = crops[int(np.argmax(verifier_probs))] if len(verifier_probs) == len(crops) else ""
    target_family = _botanical_family(target)
    verifier_family_match = (
        bool(verifier_top_crop)
        and (
            _canonical(verifier_top_crop) == _canonical(target)
            or _botanical_family(verifier_top_crop) == target_family
        )
    )
    if energy < ENERGY_THRESHOLD and not verifier_family_match:
        return {"status": "unsupported_crop", "stage": "crop_verifier", "energy_score": round(energy, 3),
                "message": f"The image did not pass the supported-crop verifier. Supported crops: {', '.join(crops)}."}

    # Stage 3: 38-class classifier, supporting float and quantized TFLite tensors.
    disease_interpreter = _load_tflite("disease", DISEASE_MODEL_PATH)
    disease_input = disease_interpreter.get_input_details()[0]
    disease_output = disease_interpreter.get_output_details()[0]
    disease_interpreter.set_tensor(disease_input["index"], _prepare_input(image_array, disease_input))
    disease_interpreter.invoke()
    outputs = _dequantize(disease_interpreter.get_tensor(disease_output["index"]), disease_output).reshape(-1)
    labels = _disease_labels()
    if len(outputs) != len(labels):
        return {"status": "error", "stage": "disease_classifier", "message": f"Model output has {len(outputs)} scores but {len(labels)} labels are configured."}
    total = float(np.sum(outputs))
    if np.any(outputs < 0) or not (0.90 <= total <= 1.10):
        raw_probs = _softmax(outputs)
    else:
        raw_probs = np.clip(outputs.astype(np.float64), 0, None)
        raw_probs = raw_probs / (np.sum(raw_probs) + 1e-12)

    crop_by_label = [_crop_from_label(label) for label in labels]
    crop_mass: dict[str, float] = {}
    for crop, prob in zip(crop_by_label, raw_probs):
        crop_mass[crop] = crop_mass.get(crop, 0.0) + float(prob)
    sorted_crops = sorted(crop_mass.items(), key=lambda pair: pair[1], reverse=True)
    top_disease_crop = sorted_crops[0][0] if sorted_crops else ""

    # Stage 4: cross-model grounding. Keep crop-family ambiguity only where botanical families match.
    target_key = _canonical(target)
    target_mass = sum(float(prob) for crop, prob in zip(crop_by_label, raw_probs) if _canonical(crop) == target_key)
    verifier_probs = _softmax(crop_logits)
    verifier_top_crop = crops[int(np.argmax(verifier_probs))] if len(verifier_probs) == len(crops) else ""
    target_family = _botanical_family(target)
    family_match = (target_family == _botanical_family(top_disease_crop)) or (target_family == _botanical_family(verifier_top_crop))
    if target_mass < 0.03 and not family_match:
        return {"status": "crop_mismatch", "stage": "cross_validation", "selected_crop": target,
                "detected_candidates": [crop for crop, _ in sorted_crops[:3]],
                "message": f"The selected crop ({target}) does not align with the strongest visual crop signals. Please verify your selection and upload a clearer leaf image."}

    # Stage 5: normalize probabilities only across disease classes belonging to selected crop.
    valid_indices = [i for i, crop in enumerate(crop_by_label) if _canonical(crop) == target_key]
    if not valid_indices:
        return {"status": "error", "message": f"No disease classes are configured for {target}."}
    scoped = raw_probs[valid_indices]
    scoped = scoped / (np.sum(scoped) + 1e-12)
    ranked = np.argsort(scoped)[::-1][:max(1, min(int(top_k), len(valid_indices)))]
    predictions = []
    for rank_index in ranked:
        label = labels[valid_indices[int(rank_index)]]
        predictions.append({"class": label.replace("___", " - ").replace("_", " "),
                            "confidence": f"{float(scoped[int(rank_index)]) * 100:.2f}%"})
    return {"status": "success", "crop": target, "energy_score": round(energy, 3),
            "primary_diagnosis": predictions[0]["class"], "confidence": predictions[0]["confidence"],
            "top_predictions": predictions, "gatekeeper_tags": tags[:5]}



def diagnose_plant(image_path: str | Path, selected_crop: str, top_k: int = 3) -> dict[str, Any]:
    """Run one inference at a time to prevent overlapping model tensors exceeding RAM."""
    with _INFERENCE_LOCK:
        return _diagnose_plant_locked(image_path, selected_crop, top_k)
