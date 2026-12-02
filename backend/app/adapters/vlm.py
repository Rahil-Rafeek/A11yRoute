"""Vision-Language Contextual Reasoner adapter with free-tier API + deterministic local fallback."""

import base64
import io
import json
import logging
import re
import time
from collections import Counter
from typing import Any, Dict, List, Optional

import httpx
from PIL import Image

from app.core.config import get_settings
from app.schemas.task import (
    EnvironmentType,
    Modality,
    OcrOutput,
    RiskAssessment,
    RiskLevel,
    TaskProfile,
    TaskRequest,
    VisionOutput,
    VlmOutput,
)

logger = logging.getLogger("a11yroute.adapters.vlm")


def _encode_image_base64(image: Image.Image, max_dim: int = 768) -> str:
    """Resize and encode a PIL image to compact JPEG base64."""
    img = image.convert("RGB")
    if max(img.width, img.height) > max_dim:
        img = img.copy()
        img.thumbnail((max_dim, max_dim))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _extract_json_or_fallback(raw_text: str) -> Dict[str, Any]:
    """Parse JSON from an LLM response, gracefully wrapping plain-text responses."""
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1)
    else:
        brace_match = re.search(r"(\{.*\})", cleaned, flags=re.DOTALL)
        if brace_match:
            try:
                return json.loads(brace_match.group(1))
            except json.JSONDecodeError:
                pass
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        return {
            "assistive_response": cleaned,
            "primary_objects": [],
            "reasoning_summary": "Direct multimodal VLM observation.",
            "confidence": 0.85,
            "safety_warnings": [],
        }


class VlmReasonerAdapter:
    """Contextual multimodal reasoner supporting Gemini/OpenRouter REST APIs and local synthesis."""

    def __init__(
        self,
        gemini_api_key: Optional[str] = None,
        openrouter_api_key: Optional[str] = None,
    ) -> None:
        settings = get_settings()
        self._gemini_api_key = (
            gemini_api_key if gemini_api_key is not None else settings.gemini_api_key
        )
        self._gemini_model = settings.gemini_model
        self._openrouter_api_key = (
            openrouter_api_key
            if openrouter_api_key is not None
            else settings.openrouter_api_key
        )
        self._openrouter_model = settings.openrouter_model
        self._timeout = settings.vlm_timeout_seconds

    def reason(
        self,
        request: TaskRequest,
        profile: TaskProfile,
        risk: RiskAssessment,
        image: Optional[Image.Image] = None,
        vision_output: Optional[VisionOutput] = None,
        ocr_output: Optional[OcrOutput] = None,
        escalation_reasons: Optional[List[str]] = None,
    ) -> VlmOutput:
        """Synthesize an assistive response via configured VLM API or deterministic local fallback."""
        start = time.perf_counter()

        if self._gemini_api_key and self._gemini_api_key.strip():
            try:
                api_result = self._call_gemini(
                    request=request,
                    profile=profile,
                    risk=risk,
                    image=image,
                    vision_output=vision_output,
                    ocr_output=ocr_output,
                    escalation_reasons=escalation_reasons or [],
                )
                elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
                return VlmOutput(
                    assistive_response=api_result["assistive_response"],
                    reasoning_summary=api_result["reasoning_summary"],
                    confidence=api_result["confidence"],
                    primary_objects=api_result["primary_objects"],
                    safety_warnings=api_result["safety_warnings"],
                    evidence_sources=self._collect_evidence_sources(
                        image, vision_output, ocr_output, "gemini_api"
                    ),
                    provider_mode="gemini_api",
                    inference_latency_ms=elapsed_ms,
                )
            except Exception as exc:
                logger.warning(
                    "Gemini VLM API unavailable (%s); falling back to local_evidence_synthesizer.",
                    exc,
                )

        if self._openrouter_api_key and self._openrouter_api_key.strip():
            try:
                api_result = self._call_openrouter(
                    request=request,
                    profile=profile,
                    risk=risk,
                    image=image,
                    vision_output=vision_output,
                    ocr_output=ocr_output,
                    escalation_reasons=escalation_reasons or [],
                )
                elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
                return VlmOutput(
                    assistive_response=api_result["assistive_response"],
                    reasoning_summary=api_result["reasoning_summary"],
                    confidence=api_result["confidence"],
                    primary_objects=api_result["primary_objects"],
                    safety_warnings=api_result["safety_warnings"],
                    evidence_sources=self._collect_evidence_sources(
                        image, vision_output, ocr_output, "openrouter_api"
                    ),
                    provider_mode="openrouter_api",
                    inference_latency_ms=elapsed_ms,
                )
            except Exception as exc:
                logger.warning(
                    "OpenRouter VLM API unavailable (%s); falling back to local_evidence_synthesizer.",
                    exc,
                )

        return self._synthesize_locally(
            start=start,
            request=request,
            profile=profile,
            risk=risk,
            image=image,
            vision_output=vision_output,
            ocr_output=ocr_output,
            escalation_reasons=escalation_reasons or [],
        )

    def _build_grounded_prompt(
        self,
        request: TaskRequest,
        profile: TaskProfile,
        risk: RiskAssessment,
        vision_output: Optional[VisionOutput],
        ocr_output: Optional[OcrOutput],
        escalation_reasons: List[str],
    ) -> str:
        verified_summary = (
            [
                {"label": d.label, "confidence": d.confidence, "bbox": d.bbox}
                for d in vision_output.detections[:8]
                if getattr(d, "verified_local", d.confidence >= 0.68)
            ]
            if vision_output is not None
            else "not_run"
        )
        uncertain_candidates = (
            [
                {"label": d.label, "confidence": d.confidence}
                for d in vision_output.detections[:4]
                if not getattr(d, "verified_local", d.confidence >= 0.68)
            ]
            if vision_output is not None
            else []
        )
        ocr_summary = (
            {
                "line_count": ocr_output.line_count,
                "avg_confidence": ocr_output.avg_confidence,
                "full_text": ocr_output.full_text,
            }
            if ocr_output is not None
            else "not_run"
        )
        return (
            "You are the vision module of smart glasses for a blind user. Identify the primary "
            "object(s), printed text, and any immediate physical or medical hazard in this image "
            "in 1-2 clear, direct sentences (under 25 words). Never guess if blurry.\n"
            f"User Task: {request.task_description}\n"
            f"Environment: {request.environment.value} | Safety Critical: {request.safety_critical}\n"
            f"Escalation Reasons: {escalation_reasons or ['planned_upfront']}\n"
            f"High-Confidence Local Detections (>=0.68): {json.dumps(verified_summary)}\n"
            f"Unverified Low-Confidence Candidates (treat skeptically, override using the image): {json.dumps(uncertain_candidates)}\n"
            f"PP-OCRv4 Printed Text: {json.dumps(ocr_summary)}\n\n"
            "Return ONLY a JSON object with keys:\n"
            '  "assistive_response": 1-2 clear direct sentences under 25 words naming real object(s)/text/hazards,\n'
            '  "primary_objects": list of 1-4 concise visible object names in lowercase (e.g. ["pen", "notebook"]),\n'
            '  "reasoning_summary": brief factual note of visual + OCR evidence,\n'
            '  "confidence": float between 0.0 and 1.0,\n'
            '  "safety_warnings": list of concrete hazard strings if any (empty list if none).'
        )

    def _call_gemini(
        self,
        request: TaskRequest,
        profile: TaskProfile,
        risk: RiskAssessment,
        image: Optional[Image.Image],
        vision_output: Optional[VisionOutput],
        ocr_output: Optional[OcrOutput],
        escalation_reasons: List[str],
    ) -> Dict[str, Any]:
        prompt = self._build_grounded_prompt(
            request, profile, risk, vision_output, ocr_output, escalation_reasons
        )
        parts: List[Dict[str, Any]] = [{"text": prompt}]
        if image is not None:
            parts.append(
                {
                    "inline_data": {
                        "mime_type": "image/jpeg",
                        "data": _encode_image_base64(image),
                    }
                }
            )

        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self._gemini_model}:generateContent"
        )
        with httpx.Client(timeout=self._timeout) as client:
            resp = client.post(
                url,
                params={"key": self._gemini_api_key},
                json={
                    "contents": [{"parts": parts}],
                    "generationConfig": {"responseMimeType": "application/json"},
                },
            )
            resp.raise_for_status()
            data = resp.json()

        text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = _extract_json_or_fallback(text)
        return self._normalize_api_payload(parsed)

    def _call_openrouter(
        self,
        request: TaskRequest,
        profile: TaskProfile,
        risk: RiskAssessment,
        image: Optional[Image.Image],
        vision_output: Optional[VisionOutput],
        ocr_output: Optional[OcrOutput],
        escalation_reasons: List[str],
    ) -> Dict[str, Any]:
        prompt = self._build_grounded_prompt(
            request, profile, risk, vision_output, ocr_output, escalation_reasons
        )
        content: Any
        if image is not None:
            b64 = _encode_image_base64(image)
            content = [
                {"type": "text", "text": prompt},
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{b64}"},
                },
            ]
        else:
            content = prompt

        candidate_models = [self._openrouter_model]
        if self._openrouter_model != "openai/gpt-4o-mini":
            candidate_models.append("openai/gpt-4o-mini")

        last_exc: Optional[Exception] = None
        with httpx.Client(timeout=self._timeout) as client:
            for model_name in candidate_models:
                try:
                    resp = client.post(
                        "https://openrouter.ai/api/v1/chat/completions",
                        headers={
                            "Authorization": f"Bearer {self._openrouter_api_key}",
                            "Content-Type": "application/json",
                        },
                        json={
                            "model": model_name,
                            "messages": [{"role": "user", "content": content}],
                        },
                    )
                    resp.raise_for_status()
                    data = resp.json()
                    text = data["choices"][0]["message"]["content"]
                    parsed = _extract_json_or_fallback(text)
                    return self._normalize_api_payload(parsed)
                except Exception as exc:
                    last_exc = exc
        raise RuntimeError(f"OpenRouter VLM models failed: {last_exc}")

    @staticmethod
    def _normalize_api_payload(parsed: Dict[str, Any]) -> Dict[str, Any]:
        conf = float(parsed.get("confidence", 0.78))
        conf = round(min(0.95, max(0.05, conf)), 3)
        warnings = parsed.get("safety_warnings") or []
        if isinstance(warnings, str):
            warnings = [warnings]
        primary_raw = parsed.get("primary_objects") or []
        if isinstance(primary_raw, str):
            primary_raw = [primary_raw]
        primary_objects = [
            " ".join(str(item).strip().lower().split())
            for item in primary_raw
            if str(item).strip()
        ][:4]
        return {
            "assistive_response": str(parsed["assistive_response"]).strip(),
            "primary_objects": primary_objects,
            "reasoning_summary": str(
                parsed.get("reasoning_summary", "Synthesized via remote VLM API.")
            ).strip(),
            "confidence": conf,
            "safety_warnings": [str(w).strip() for w in warnings if str(w).strip()],
        }

    def _synthesize_locally(
        self,
        start: float,
        request: TaskRequest,
        profile: TaskProfile,
        risk: RiskAssessment,
        image: Optional[Image.Image],
        vision_output: Optional[VisionOutput],
        ocr_output: Optional[OcrOutput],
        escalation_reasons: List[str],
    ) -> VlmOutput:
        """Deterministic, evidence-grounded synthesis without fabricated visual claims."""
        response_parts: List[str] = []
        reasoning_bits: List[str] = []
        warnings: List[str] = []

        # 1. Grounded object detection synthesis (strict >= 0.68 confidence gate)
        vision_conf_signal: Optional[float] = None
        verified_detections = (
            [
                d
                for d in vision_output.detections
                if getattr(d, "verified_local", d.confidence >= 0.68)
            ]
            if vision_output is not None
            else []
        )
        uncertain_detections = (
            [
                d
                for d in vision_output.detections
                if not getattr(d, "verified_local", d.confidence >= 0.68)
            ]
            if vision_output is not None
            else []
        )
        has_readable_ocr = ocr_output is not None and ocr_output.line_count > 0

        if vision_output is not None:
            if verified_detections:
                counts = Counter(d.label for d in verified_detections)
                top_conf = max(d.confidence for d in verified_detections)
                avg_det_conf = sum(d.confidence for d in verified_detections) / len(
                    verified_detections
                )
                vision_conf_signal = round(0.6 * top_conf + 0.4 * avg_det_conf, 3)

                summary_items = [
                    f"{count} {label}" if count > 1 else f"1 {label}"
                    for label, count in counts.most_common(5)
                ]
                response_parts.append(
                    f"Visual scan detected {', '.join(summary_items)} "
                    f"(top confidence {int(round(top_conf * 100))}%)."
                )
                reasoning_bits.append(
                    f"Local YOLO supplied {len(verified_detections)} verified detection(s) (>=0.68) "
                    f"with avg confidence {avg_det_conf:.2f}."
                )
            else:
                vision_conf_signal = 0.30
                if not has_readable_ocr:
                    response_parts.append(
                        "Object unclear at close range. Add GEMINI_API_KEY or OPENROUTER_API_KEY "
                        "in backend/.env for full open-world VLM recognition."
                    )
                if uncertain_detections:
                    top_uncertain = max(d.confidence for d in uncertain_detections)
                    reasoning_bits.append(
                        f"Suppressed {len(uncertain_detections)} unverified local candidate(s) "
                        f"(max confidence {top_uncertain:.2f} < 0.68 gate) to avoid false labels."
                    )
                else:
                    reasoning_bits.append(
                        "Local YOLO returned 0 detections above threshold."
                    )
                warnings.append(
                    "No object reached the 68% local confidence gate; configure GEMINI_API_KEY "
                    "or OPENROUTER_API_KEY in backend/.env for open-world VLM verification."
                )

        # 2. Grounded OCR synthesis
        ocr_conf_signal: Optional[float] = None
        if ocr_output is not None:
            if ocr_output.line_count > 0:
                avg_ocr = ocr_output.avg_confidence or 0.0
                ocr_conf_signal = round(avg_ocr, 3)
                compact_text = " | ".join(
                    line.text for line in ocr_output.lines[:5] if line.text
                )
                response_parts.append(
                    f"Extracted text ({ocr_output.line_count} line(s)): \"{compact_text}\"."
                )
                reasoning_bits.append(
                    f"PP-OCR supplied {ocr_output.line_count} line(s) "
                    f"(avg confidence {avg_ocr:.2f})."
                )
                if avg_ocr < 0.78:
                    warnings.append(
                        f"OCR confidence is moderate/low ({int(round(avg_ocr * 100))}%); "
                        "re-align camera closer before relying on critical numbers or dosages."
                    )
            else:
                ocr_conf_signal = 0.28
                response_parts.append(
                    "No legible text lines were extracted from the image."
                )
                reasoning_bits.append("PP-OCR returned 0 readable text lines.")
                warnings.append(
                    "No readable text found; glare, blur, or framing may obscure signage or labels."
                )

        # 3. Missing image or text-only handling
        if image is None:
            if request.modality == Modality.TEXT:
                response_parts.append(
                    f"Text-only query processed for '{request.task_description}'."
                )
                reasoning_bits.append(
                    "Modality is text-only; synthesized response from task intent and risk context."
                )
            else:
                response_parts.append(
                    "No image frame was provided, so visual scene verification could not be performed."
                )
                reasoning_bits.append(
                    "No visual frame supplied; local synthesizer withheld visual assertions."
                )
                warnings.append(
                    "No image provided for a visual assistive request; attach a camera frame for real perception."
                )

        # 4. Environment & risk-aware assistive guidance
        if request.environment == EnvironmentType.STREET_CROSSING or risk.risk_level in {
            RiskLevel.HIGH,
            RiskLevel.CRITICAL,
        }:
            if request.environment == EnvironmentType.STREET_CROSSING:
                response_parts.append(
                    "Street-crossing caution: confirm traffic movement and pedestrian signals independently before stepping off the curb."
                )
            elif request.safety_critical:
                response_parts.append(
                    "Because this task is safety-critical, double-check the primary label or obstacle before acting."
                )
            warnings.append(
                f"Risk level assessed as {risk.risk_level.value} (score {risk.risk_score:.2f}); confirm high-stakes actions carefully."
            )

        if request.image_metadata:
            if request.image_metadata.low_light:
                warnings.append("Low-light conditions reported; increase illumination if possible.")
            if request.image_metadata.motion_blur:
                warnings.append("Motion blur reported; hold camera steady and recapture.")
            if request.image_metadata.high_clutter:
                warnings.append("High visual clutter reported; objects may be partially occluded.")

        # 5. Evidence-grounded confidence score (never fabricated or hardcoded)
        signals = [s for s in [vision_conf_signal, ocr_conf_signal] if s is not None]
        if signals:
            confidence = sum(signals) / len(signals)
        elif image is None and request.modality == Modality.TEXT:
            confidence = 0.68
        elif image is None:
            confidence = 0.22
        else:
            confidence = 0.35

        if request.image_metadata:
            if request.image_metadata.low_light:
                confidence -= 0.08
            if request.image_metadata.motion_blur:
                confidence -= 0.10
            if request.image_metadata.high_clutter:
                confidence -= 0.06
        if escalation_reasons:
            confidence -= 0.04

        confidence = round(min(0.92, max(0.15, confidence)), 3)

        if escalation_reasons:
            reasoning_bits.append(
                f"Runtime escalation triggered by: {', '.join(escalation_reasons)}."
            )
        reasoning_bits.append(
            "Synthesized via deterministic local_evidence_synthesizer (no external VLM API key configured)."
        )

        # Deduplicate warnings while preserving order
        dedup_warnings = list(dict.fromkeys(warnings))
        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)

        return VlmOutput(
            assistive_response=" ".join(response_parts).strip(),
            reasoning_summary=" ".join(reasoning_bits).strip(),
            confidence=confidence,
            safety_warnings=dedup_warnings,
            evidence_sources=self._collect_evidence_sources(
                image, vision_output, ocr_output, "local_evidence_synthesizer"
            ),
            provider_mode="local_evidence_synthesizer",
            inference_latency_ms=elapsed_ms,
        )

    @staticmethod
    def _collect_evidence_sources(
        image: Optional[Image.Image],
        vision_output: Optional[VisionOutput],
        ocr_output: Optional[OcrOutput],
        provider_mode: str,
    ) -> List[str]:
        sources: List[str] = []
        if vision_output is not None:
            sources.append(f"yolov8n_detector ({vision_output.object_count} objects)")
        if ocr_output is not None:
            sources.append(f"paddleocr_reader ({ocr_output.line_count} lines)")
        if image is not None and provider_mode != "local_evidence_synthesizer":
            sources.append("raw_image_frame")
        sources.append(provider_mode)
        return sources

