"""Transparent, rule-based task complexity profiler for A11yRoute."""

import re
from typing import List, Set, Tuple

from app.schemas.task import (
    ComplexityLevel,
    EnvironmentType,
    Modality,
    ScoreFactor,
    TaskCategory,
    TaskProfile,
    TaskRequest,
)

OBJECT_KEYWORDS: Set[str] = {
    "object",
    "obstacle",
    "chair",
    "table",
    "door",
    "stairs",
    "step",
    "curb",
    "car",
    "vehicle",
    "bus",
    "bicycle",
    "person",
    "people",
    "crosswalk",
    "traffic",
    "bottle",
    "shelf",
    "locate",
    "find",
    "detect",
    "where",
    "ahead",
    "path",
}

OCR_KEYWORDS: Set[str] = {
    "read",
    "text",
    "label",
    "sign",
    "signage",
    "menu",
    "medicine",
    "medication",
    "prescription",
    "dosage",
    "price",
    "receipt",
    "document",
    "page",
    "board",
    "whiteboard",
    "expiry",
    "ingredient",
    "allergen",
    "number",
    "bus number",
    "street name",
}

REASONING_KEYWORDS: Set[str] = {
    "explain",
    "describe",
    "safe",
    "safety",
    "why",
    "compare",
    "summarize",
    "context",
    "situation",
    "relationship",
    "crowded",
    "ambiguous",
    "confusing",
    "decide",
    "should i",
    "which one",
    "matches",
    "interpret",
}


def _tokenize(text: str) -> Set[str]:
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def _match_keywords(text_lower: str, tokens: Set[str], keywords: Set[str]) -> List[str]:
    matches: List[str] = []
    for kw in sorted(keywords):
        if " " in kw:
            if kw in text_lower:
                matches.append(kw)
        elif kw in tokens:
            matches.append(kw)
    return matches


class TaskProfiler:
    """Evaluates incoming assistive tasks with deterministic, explainable rules."""

    def profile(self, request: TaskRequest) -> TaskProfile:
        text_lower = request.task_description.lower()
        tokens = _tokenize(request.task_description)

        obj_hits = _match_keywords(text_lower, tokens, OBJECT_KEYWORDS)
        ocr_hits = _match_keywords(text_lower, tokens, OCR_KEYWORDS)
        reason_hits = _match_keywords(text_lower, tokens, REASONING_KEYWORDS)

        needs_detection = bool(obj_hits) or request.environment in {
            EnvironmentType.INDOOR,
            EnvironmentType.OUTDOOR,
            EnvironmentType.STREET_CROSSING,
        }
        needs_ocr = bool(ocr_hits) or request.environment == EnvironmentType.DOCUMENT
        needs_reasoning = bool(reason_hits) or len(request.task_description.split()) >= 18

        # Text-only tasks should not trigger visual object detection unless explicitly needed.
        if request.modality == Modality.TEXT:
            needs_detection = False
        elif request.environment == EnvironmentType.DOCUMENT:
            spatial_verbs = {"locate", "find", "detect", "where", "ahead", "path"}
            if not tokens.intersection(spatial_verbs):
                needs_detection = False

        category, required_capabilities = self._classify_task(
            modality=request.modality,
            environment=request.environment,
            needs_detection=needs_detection,
            needs_ocr=needs_ocr,
            needs_reasoning=needs_reasoning,
        )

        factors: List[ScoreFactor] = []
        score = 0.15  # Baseline triage complexity
        factors.append(
            ScoreFactor(
                name="baseline_triage",
                delta=0.15,
                reason="Base orchestration and intent triage overhead.",
            )
        )

        active_modalities = sum([needs_detection, needs_ocr, needs_reasoning])
        if active_modalities >= 2:
            delta = 0.20 if active_modalities == 2 else 0.32
            score += delta
            factors.append(
                ScoreFactor(
                    name="multi_capability_pipeline",
                    delta=delta,
                    reason=(
                        f"Task spans {active_modalities} distinct capabilities "
                        f"({', '.join(required_capabilities)})."
                    ),
                )
            )

        if needs_reasoning:
            score += 0.22
            factors.append(
                ScoreFactor(
                    name="contextual_reasoning_demand",
                    delta=0.22,
                    reason=(
                        f"Reasoning cues detected ({', '.join(reason_hits[:4])})"
                        if reason_hits
                        else "Long multi-clause query (>= 18 words) requires semantic synthesis."
                    ),
                )
            )

        if request.modality == Modality.VIDEO_FRAME:
            score += 0.15
            factors.append(
                ScoreFactor(
                    name="real_time_video_frame",
                    delta=0.15,
                    reason="Video frame stream requires tight temporal responsiveness.",
                )
            )

        if request.environment == EnvironmentType.STREET_CROSSING:
            score += 0.18
            factors.append(
                ScoreFactor(
                    name="dynamic_street_environment",
                    delta=0.18,
                    reason="Street crossing involves moving hazards and spatial relationships.",
                )
            )

        if request.image_metadata:
            if request.image_metadata.low_light:
                score += 0.10
                factors.append(
                    ScoreFactor(
                        name="low_light_condition",
                        delta=0.10,
                        reason="Low-light visual input increases perception difficulty.",
                    )
                )
            if request.image_metadata.motion_blur:
                score += 0.10
                factors.append(
                    ScoreFactor(
                        name="motion_blur_condition",
                        delta=0.10,
                        reason="Motion blur degrades detector and OCR reliability.",
                    )
                )
            if request.image_metadata.high_clutter:
                score += 0.12
                factors.append(
                    ScoreFactor(
                        name="high_scene_clutter",
                        delta=0.12,
                        reason="Cluttered scene increases disambiguation complexity.",
                    )
                )

        complexity_score = round(min(1.0, max(0.0, score)), 3)
        if complexity_score < 0.40:
            complexity_level = ComplexityLevel.LOW
        elif complexity_score < 0.70:
            complexity_level = ComplexityLevel.MODERATE
        else:
            complexity_level = ComplexityLevel.HIGH

        routing_requirements = self._build_routing_requirements(
            request=request,
            needs_detection=needs_detection,
            needs_ocr=needs_ocr,
            needs_reasoning=needs_reasoning,
        )

        return TaskProfile(
            task_category=category,
            complexity_score=complexity_score,
            complexity_level=complexity_level,
            required_capabilities=required_capabilities,
            routing_requirements=routing_requirements,
            factors=factors,
        )

    def _classify_task(
        self,
        modality: Modality,
        environment: EnvironmentType,
        needs_detection: bool,
        needs_ocr: bool,
        needs_reasoning: bool,
    ) -> Tuple[TaskCategory, List[str]]:
        capabilities: List[str] = ["task_triage"]

        if modality == Modality.TEXT:
            capabilities.append("contextual_reasoning")
            return TaskCategory.GENERAL_QUERY, capabilities

        if needs_detection and needs_ocr:
            capabilities.extend(["object_detection", "text_extraction"])
            if needs_reasoning:
                capabilities.append("contextual_reasoning")
            return TaskCategory.MULTIMODAL_ASSIST, capabilities

        if needs_ocr and not needs_detection:
            capabilities.append("text_extraction")
            if needs_reasoning:
                capabilities.append("contextual_reasoning")
            return TaskCategory.DOCUMENT_READING, capabilities

        if needs_detection and needs_reasoning:
            capabilities.extend(["object_detection", "contextual_reasoning"])
            return TaskCategory.SCENE_REASONING, capabilities

        if needs_detection:
            capabilities.append("object_detection")
            return TaskCategory.OBJECT_NAVIGATION, capabilities

        if needs_reasoning or environment != EnvironmentType.UNKNOWN:
            capabilities.append("contextual_reasoning")
            return TaskCategory.SCENE_REASONING, capabilities

        capabilities.append("contextual_reasoning")
        return TaskCategory.GENERAL_QUERY, capabilities

    def _build_routing_requirements(
        self,
        request: TaskRequest,
        needs_detection: bool,
        needs_ocr: bool,
        needs_reasoning: bool,
    ) -> List[str]:
        reqs: List[str] = []
        if request.modality == Modality.VIDEO_FRAME or request.environment == EnvironmentType.STREET_CROSSING:
            reqs.append("low_latency_preferred")
        if needs_detection:
            reqs.append("spatial_object_detection")
        if needs_ocr:
            reqs.append("optical_text_extraction")
        if needs_reasoning:
            reqs.append("semantic_scene_reasoning")
        if request.safety_critical:
            reqs.append("safety_verification_gate")
        return reqs
