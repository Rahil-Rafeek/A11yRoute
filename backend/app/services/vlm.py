"""Native Gemini (x-goog-api-key) + OpenRouter VLM service for Node 3 contextual reasoning."""

import json
import logging
import os
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from dotenv import load_dotenv
from PIL import Image

from app.adapters.vlm import (
    VlmReasonerAdapter,
    _encode_image_base64,
    _extract_json_or_fallback,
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
GEMINI_GENERATE_ENDPOINT = (
    "https://generativelanguage.googleapis.com/v1beta/models/"
    "gemini-2.5-flash:generateContent"
)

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

    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }
    with httpx.Client(timeout=self._timeout) as client:
        resp = client.post(
            GEMINI_GENERATE_ENDPOINT,
            headers=headers,
            json={
                "contents": [{"parts": parts}],
                "generationConfig": {"temperature": 0.2},
            },
        )
        resp.raise_for_status()
        data = resp.json()

    raw_text = str(data["candidates"][0]["content"]["parts"][0]["text"]).strip()
    parsed = _extract_json_or_fallback(raw_text)
    normalized = self._normalize_api_payload(parsed)
    normalized["reasoning_summary"] = (
        f"Active engine: {GEMINI_ENGINE_LABEL} — {normalized['reasoning_summary']}"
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
            sources = self._collect_evidence_sources(
                image, vision_output, ocr_output, GEMINI_ENGINE_LABEL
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
                provider_mode=GEMINI_ENGINE_LABEL,
                inference_latency_ms=elapsed_ms,
            )
        except Exception as exc:
            logger.warning(
                "Gemini x-goog-api-key call unavailable (%s); falling back.",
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

__all__ = ["GEMINI_ENGINE_LABEL", "GEMINI_GENERATE_ENDPOINT", "VlmReasonerAdapter"]
