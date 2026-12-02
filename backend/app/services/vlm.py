"""Native Gemini (x-goog-api-key) + OpenRouter VLM service for Node 3 contextual reasoning."""

import json
import logging
import os
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from dotenv import load_dotenv
from PIL import Image

import app.services.detector  # noqa: F401 - activates Node 1 YOLOWorld assistive upgrade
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

_orig_init = VlmReasonerAdapter.__init__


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
    verified_summary = (
        [
            {"label": d.label, "confidence": d.confidence}
            for d in vision_output.detections[:6]
            if getattr(d, "verified_local", d.confidence >= 0.68)
        ]
        if vision_output is not None
        else "not_run"
    )
    ocr_text = (
        ocr_output.full_text.strip()
        if ocr_output is not None and ocr_output.line_count > 0
        else "none"
    )
    return (
        "You are the vision engine of smart glasses for a blind user. Focus on the central "
        "physical object or document in the scene (ignore surrounding browser tabs or UI "
        "borders if this is a screenshot). In 1–2 concise sentences (under 25 words), state "
        "clearly what the object is, any important printed text or dosage, and whether there "
        "is any immediate safety hazard.\n"
        f"User Query: {request.task_description}\n"
        f"Verified Local Detections (>=0.68): {json.dumps(verified_summary)}\n"
        f"PP-OCRv4 Extracted Text: {ocr_text}\n"
        'Respond either directly in plain concise sentences or JSON {"assistive_response": '
        'str, "primary_objects": [str], "confidence": float, "safety_warnings": [str]}.'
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

    for candidate in (cleaned,):
        try:
            parsed = json.loads(candidate)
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

    # Regex fallback for truncated or fence-wrapped JSON responses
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
            "reasoning_summary": "Extracted speech from Gemini JSON response.",
            "confidence": 0.85,
            "safety_warnings": [],
        }

    # Plain-text response safety: ensure raw JSON syntax never leaks to TTS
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
        "reasoning_summary": "Parsed Gemini response cleanly without raw JSON leakage.",
        "confidence": 0.82,
        "safety_warnings": [],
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
    candidate_models = [m for m in raw_candidates if m not in _UNAVAILABLE_404_MODELS] or raw_candidates
    headers = {
        "Content-Type": "application/json",
    }

    last_error = "no Gemini model candidates"
    data = None
    active_model = candidate_models[0]

    with httpx.Client(timeout=self._timeout) as client:
        for model_name in candidate_models:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{model_name}:generateContent?key={api_key.strip()}"
            )
            resp = client.post(
                url,
                headers=headers,
                json={
                    "contents": [{"parts": parts}],
                    "generationConfig": {
                        "maxOutputTokens": 512,
                        "temperature": 0.2,
                        "responseMimeType": "application/json",
                    },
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
                exc,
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


_orig_reason = VlmReasonerAdapter.reason
VlmReasonerAdapter.__init__ = _pathed_init  # type: ignore[method-assign]
VlmReasonerAdapter._build_grounded_prompt = _native_build_grounded_prompt  # type: ignore[method-assign]
VlmReasonerAdapter._call_gemini = _native_call_gemini  # type: ignore[method-assign]
VlmReasonerAdapter.reason = _native_reason  # type: ignore[method-assign]

__all__ = ["GEMINI_ENGINE_LABEL", "GEMINI_FALLBACK_MODELS", "VlmReasonerAdapter"]
