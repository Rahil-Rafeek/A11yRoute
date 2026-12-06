"""Native Gemini (?key= query auth) + YOLOWorld & salience router wiring for Node 3."""

import json
import logging
import os
import re
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from dotenv import load_dotenv
from PIL import Image

import app.services.detector  # noqa: F401 - activates Node 1 YOLOWorld two-tier detector
import app.services.router  # noqa: F401 - activates universal salience & uncertainty router
from app.adapters.vision import describe_spatial_direction
from app.adapters.vlm import (
    VlmReasonerAdapter,
    _encode_image_base64,
)
from app.core.config import get_settings
from app.schemas.task import (
    OcrOutput,
    RiskAssessment,
    TaskProfile,
    TaskRequest,
    VisionOutput,
    VlmOutput,
)

# Always load backend/.env regardless of working directory before resolving API keys
load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=True)
get_settings.cache_clear()

logger = logging.getLogger("a11yroute.services.vlm")
GEMINI_ENGINE_LABEL = "gemini-2.5-flash"
GEMINI_FALLBACK_MODELS = (
    "gemini-2.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash-lite",
)
_UNAVAILABLE_404_MODELS: set[str] = set()
_CLIENT_LOCK = threading.Lock()
_GEMINI_HTTP_CLIENT: Optional[httpx.Client] = None


def _get_persistent_gemini_client(timeout: float) -> httpx.Client:
    """Reuse a persistent keep-alive TLS session across Gemini VLM requests."""
    global _GEMINI_HTTP_CLIENT
    if _GEMINI_HTTP_CLIENT is not None and not _GEMINI_HTTP_CLIENT.is_closed:
        return _GEMINI_HTTP_CLIENT
    with _CLIENT_LOCK:
        if _GEMINI_HTTP_CLIENT is None or _GEMINI_HTTP_CLIENT.is_closed:
            _GEMINI_HTTP_CLIENT = httpx.Client(
                timeout=timeout,
                limits=httpx.Limits(
                    max_keepalive_connections=10,
                    max_connections=20,
                    keepalive_expiry=60.0,
                ),
            )
    return _GEMINI_HTTP_CLIENT

_orig_init = VlmReasonerAdapter.__init__
_orig_reason = VlmReasonerAdapter.reason


def _pathed_init(
    self: VlmReasonerAdapter,
    gemini_api_key: Optional[str] = None,
    openrouter_api_key: Optional[str] = None,
) -> None:
    _orig_init(self, gemini_api_key=gemini_api_key, openrouter_api_key=openrouter_api_key)
    self._explicit_gemini_key = gemini_api_key
    if gemini_api_key is None and not (self._gemini_api_key and self._gemini_api_key.strip()):
        env_key = os.getenv("GEMINI_API_KEY", "").strip()
        if env_key:
            self._gemini_api_key = env_key
    self._gemini_model = GEMINI_ENGINE_LABEL


def _resolve_gemini_api_key(self: VlmReasonerAdapter) -> str:
    if getattr(self, "_explicit_gemini_key", None) is not None:
        return (self._explicit_gemini_key or "").strip()
    env_key = os.getenv("GEMINI_API_KEY", "").strip()
    if env_key:
        return env_key
    return (self._gemini_api_key or "").strip()


def _native_build_grounded_prompt(
    self: VlmReasonerAdapter,
    request: TaskRequest,
    profile: TaskProfile,
    risk: RiskAssessment,
    vision_output: Optional[VisionOutput],
    ocr_output: Optional[OcrOutput],
    escalation_reasons: List[str],
) -> str:
    spatial_hints = []
    if vision_output is not None:
        for d in vision_output.detections[:6]:
            bearing = describe_spatial_direction(d.bbox, vision_output.image_width)
            status = "verified_nav" if getattr(d, "verified_local", False) else "unverified_candidate"
            spatial_hints.append(
                {
                    "label": d.label,
                    "confidence": d.confidence,
                    "tier": status,
                    "bearing": bearing,
                }
            )
    ocr_text = (
        ocr_output.full_text.strip()
        if ocr_output is not None and ocr_output.line_count > 0
        else "none"
    )
    return (
        "You are the real-time vision engine of AI smart glasses for a blind user. "
        "Analyze the scene holistically and respond in 1–2 clear, direct sentences (max 28 words):\n"
        "1. If a person is holding or presenting an object toward the camera, identify the exact "
        "object in their hand (and any readable text/dosage) rather than just announcing a person.\n"
        "2. If text, labels, medicine packaging, or signs are visible, read the key "
        "name/dosage/warning accurately.\n"
        "3. If navigating indoors or outdoors, state the primary obstacle, drop-off "
        "(stairs/curb), or moving vehicle with its direction (left, center, right) and immediate safety action.\n"
        "Never mention browser UI or screenshots unless no physical scene exists.\n"
        f"User Query: {request.task_description}\n"
        f"Spatial Detections & Bearing Hints: {json.dumps(spatial_hints)}\n"
        f"PP-OCRv4 Extracted Text: {ocr_text}\n"
        'Return ONLY valid JSON: {"assistive_response": "...", "primary_objects": ["..."], '
        '"hazard_level": "none|caution|danger", "confidence": 0.0}'
    )


def _strip_markdown_fences(raw_text: str) -> str:
    """Remove leading/trailing ```json or ``` markdown fences before JSON parsing."""
    cleaned = raw_text.strip()
    cleaned = re.sub(r"^\s*```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```\s*$", "", cleaned)
    return cleaned.strip()


def _parse_gemini_json_cleanly(raw_text: str) -> Dict[str, Any]:
    """Parse Gemini JSON cleanly, using regex extraction on truncated/malformed payloads."""
    cleaned = _strip_markdown_fences(raw_text)

    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict) and parsed.get("assistive_response"):
            return parsed
    except json.JSONDecodeError:
        pass

    brace_match = re.search(r"(\{.*\})", cleaned, flags=re.DOTALL)
    if brace_match:
        try:
            parsed = json.loads(brace_match.group(1))
            if isinstance(parsed, dict) and parsed.get("assistive_response"):
                return parsed
        except json.JSONDecodeError:
            pass

    speech_match = re.search(
        r'"assistive_response"\s*:\s*"((?:[^"\\]|\\.)*)"', cleaned
    ) or re.search(r'"assistive_response"\s*:\s*"([^"\n]+)', cleaned)

    objects_match = re.search(r'"primary_objects"\s*:\s*\[([^\]]*)', cleaned)
    primary_objects: List[str] = []
    if objects_match:
        primary_objects = [
            obj.strip()
            for obj in re.findall(r'"([^"]+)"', objects_match.group(1))
            if obj.strip()
        ][:4]

    hazard_match = re.search(r'"hazard_level"\s*:\s*"(none|caution|danger)"', cleaned, re.IGNORECASE)
    hazard_level = hazard_match.group(1).lower() if hazard_match else "none"

    if speech_match:
        extracted = (
            speech_match.group(1)
            .replace('\\"', '"')
            .replace("\\n", " ")
            .strip()
        )
        return {
            "assistive_response": extracted,
            "primary_objects": primary_objects,
            "hazard_level": hazard_level,
            "reasoning_summary": "Extracted speech from Gemini JSON response.",
            "confidence": 0.86,
            "safety_warnings": (
                [f"Hazard level: {hazard_level}"] if hazard_level in {"caution", "danger"} else []
            ),
        }

    if cleaned.lstrip().startswith("{") or '"assistive_response"' in cleaned:
        fallback_speech = (
            f"Detected {', '.join(primary_objects)} ahead."
            if primary_objects
            else "Visual scene inspected, please hold steady and try again."
        )
    else:
        fallback_speech = cleaned

    return {
        "assistive_response": fallback_speech,
        "primary_objects": primary_objects,
        "hazard_level": hazard_level,
        "reasoning_summary": "Parsed Gemini response cleanly without raw JSON leakage.",
        "confidence": 0.82,
        "safety_warnings": (
            [f"Hazard level: {hazard_level}"] if hazard_level in {"caution", "danger"} else []
        ),
    }


def _native_call_gemini(
    self: VlmReasonerAdapter,
    request: TaskRequest,
    profile: TaskProfile,
    risk: RiskAssessment,
    image: Optional[Image.Image],
    vision_output: Optional[VisionOutput],
    ocr_output: Optional[OcrOutput],
    escalation_reasons: List[str],
) -> Dict[str, Any]:
    api_key = _resolve_gemini_api_key(self)
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is missing or empty.")

    prompt = self._build_grounded_prompt(
        request, profile, risk, vision_output, ocr_output, escalation_reasons
    )
    parts: List[Dict[str, Any]] = [{"text": prompt}]
    if image is not None:
        b64_image = _encode_image_base64(image)
        parts.append(
            {
                "inline_data": {
                    "mime_type": "image/jpeg",
                    "data": b64_image,
                }
            }
        )

    configured_model = (os.getenv("GEMINI_MODEL") or GEMINI_ENGINE_LABEL).strip()
    raw_candidates = list(dict.fromkeys([configured_model, *GEMINI_FALLBACK_MODELS]))
    candidate_models = [
        m for m in raw_candidates if m not in _UNAVAILABLE_404_MODELS
    ] or raw_candidates
    headers = {
        "Content-Type": "application/json",
    }

    last_error = "no Gemini model candidates"
    data = None
    active_model = candidate_models[0]

    client = _get_persistent_gemini_client(self._timeout)
    for model_name in candidate_models:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model_name}:generateContent?key={api_key.strip()}"
        )
        generation_config: Dict[str, Any] = {
            "maxOutputTokens": 256,
            "temperature": 0.2,
            "responseMimeType": "application/json",
        }
        if "2.5" in model_name:
            generation_config["thinkingConfig"] = {"thinkingBudget": 0}
        resp = client.post(
            url,
            headers=headers,
            json={
                "contents": [{"parts": parts}],
                "generationConfig": generation_config,
            },
        )
        if resp.status_code == 400 and "thinkingConfig" in generation_config:
            generation_config.pop("thinkingConfig", None)
            resp = client.post(
                url,
                headers=headers,
                json={
                    "contents": [{"parts": parts}],
                    "generationConfig": generation_config,
                },
            )
        if resp.status_code == 200:
            data = resp.json()
            active_model = model_name
            break
        body_preview = resp.text[:600]
        logger.warning(
            "Gemini API HTTP %s for model=%s: %s",
            resp.status_code,
            model_name,
            body_preview,
        )
        last_error = f"HTTP {resp.status_code} on {model_name}: {body_preview}"
        if resp.status_code == 404:
            _UNAVAILABLE_404_MODELS.add(model_name)
        else:
            break

    if data is None:
        raise RuntimeError(last_error)

    raw_text = str(data["candidates"][0]["content"]["parts"][0]["text"]).strip()
    parsed = _parse_gemini_json_cleanly(raw_text)
    normalized = self._normalize_api_payload(parsed)

    hazard_level = str(parsed.get("hazard_level", "none")).strip().lower()
    if hazard_level in {"caution", "danger"} and not normalized["safety_warnings"]:
        normalized["safety_warnings"] = [f"Scene hazard level: {hazard_level}"]

    normalized["engine"] = active_model
    normalized["reasoning_summary"] = (
        f"Active engine: {active_model} — {normalized['reasoning_summary']}"
    )
    return normalized


def _native_reason(
    self: VlmReasonerAdapter,
    request: TaskRequest,
    profile: TaskProfile,
    risk: RiskAssessment,
    image: Optional[Image.Image] = None,
    vision_output: Optional[VisionOutput] = None,
    ocr_output: Optional[OcrOutput] = None,
    escalation_reasons: Optional[List[str]] = None,
) -> VlmOutput:
    start = time.perf_counter()
    reasons = escalation_reasons or []

    if _resolve_gemini_api_key(self):
        try:
            api_result = self._call_gemini(
                request=request,
                profile=profile,
                risk=risk,
                image=image,
                vision_output=vision_output,
                ocr_output=ocr_output,
                escalation_reasons=reasons,
            )
            elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
            active_engine = str(api_result.get("engine") or GEMINI_ENGINE_LABEL)
            sources = self._collect_evidence_sources(
                image, vision_output, ocr_output, active_engine
            )
            if "gemini_api" not in sources:
                sources.append("gemini_api")
            return VlmOutput(
                assistive_response=api_result["assistive_response"],
                reasoning_summary=api_result["reasoning_summary"],
                confidence=api_result["confidence"],
                primary_objects=api_result.get("primary_objects", []),
                safety_warnings=api_result["safety_warnings"],
                evidence_sources=sources,
                provider_mode=active_engine,
                inference_latency_ms=elapsed_ms,
            )
        except Exception as exc:
            logger.warning(
                "Gemini ?key= VLM call failed (%s); falling back.",
                type(exc).__name__,
            )

    return _orig_reason(
        self,
        request=request,
        profile=profile,
        risk=risk,
        image=image,
        vision_output=vision_output,
        ocr_output=ocr_output,
        escalation_reasons=reasons,
    )


VlmReasonerAdapter.__init__ = _pathed_init  # type: ignore[method-assign]
VlmReasonerAdapter._build_grounded_prompt = _native_build_grounded_prompt  # type: ignore[method-assign]
VlmReasonerAdapter._call_gemini = _native_call_gemini  # type: ignore[method-assign]
VlmReasonerAdapter.reason = _native_reason  # type: ignore[method-assign]

__all__ = [
    "GEMINI_ENGINE_LABEL",
    "GEMINI_FALLBACK_MODELS",
    "VlmReasonerAdapter",
    "_parse_gemini_json_cleanly",
]
