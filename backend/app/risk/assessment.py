"""Assistive-technology risk and uncertainty assessment module."""

import re
from typing import List, Set

from app.schemas.task import (
    EnvironmentType,
    Modality,
    RiskAssessment,
    RiskLevel,
    ScoreFactor,
    TaskProfile,
    TaskRequest,
)

HIGH_STAKES_KEYWORDS: Set[str] = {
    "stairs",
    "step",
    "curb",
    "crosswalk",
    "traffic",
    "car",
    "vehicle",
    "intersection",
    "medicine",
    "medication",
    "prescription",
    "dosage",
    "pill",
    "allergen",
    "allergy",
    "expiry",
    "expired",
    "hot",
    "stove",
    "fire",
    "knife",
    "sharp",
    "hazard",
    "danger",
    "safe",
    "emergency",
}


class RiskAssessor:
    """Computes transparent safety risk and input uncertainty scores."""

    def assess(self, request: TaskRequest, profile: TaskProfile) -> RiskAssessment:
        tokens = set(re.findall(r"[a-z0-9]+", request.task_description.lower()))
        hazard_hits = sorted(tokens.intersection(HIGH_STAKES_KEYWORDS))

        score = 0.08
        factors: List[ScoreFactor] = [
            ScoreFactor(
                name="baseline_assistive_risk",
                delta=0.08,
                reason="Assistive-technology outputs carry inherent user reliance risk.",
            )
        ]
        uncertainty_flags: List[str] = []

        if request.safety_critical:
            score += 0.30
            factors.append(
                ScoreFactor(
                    name="explicit_safety_critical_flag",
                    delta=0.30,
                    reason="Caller marked this task as safety-critical.",
                )
            )

        if hazard_hits:
            delta = min(0.32, 0.14 + 0.06 * len(hazard_hits))
            score += delta
            factors.append(
                ScoreFactor(
                    name="high_stakes_domain_cues",
                    delta=round(delta, 3),
                    reason=f"Detected safety-sensitive keywords: {', '.join(hazard_hits[:5])}.",
                )
            )

        if request.environment == EnvironmentType.STREET_CROSSING:
            score += 0.25
            factors.append(
                ScoreFactor(
                    name="street_crossing_environment",
                    delta=0.25,
                    reason="Street crossing carries high physical mobility risk.",
                )
            )

        if request.environment == EnvironmentType.UNKNOWN and request.modality != Modality.TEXT:
            score += 0.08
            uncertainty_flags.append("unspecified_environment_context")
            factors.append(
                ScoreFactor(
                    name="unknown_environment",
                    delta=0.08,
                    reason="Environment context is unknown, increasing contextual uncertainty.",
                )
            )

        if request.image_metadata:
            if request.image_metadata.low_light:
                score += 0.12
                uncertainty_flags.append("low_light_degradation")
                factors.append(
                    ScoreFactor(
                        name="low_light_uncertainty",
                        delta=0.12,
                        reason="Low-light conditions increase false-negative visual risk.",
                    )
                )
            if request.image_metadata.motion_blur:
                score += 0.14
                uncertainty_flags.append("motion_blur_degradation")
                factors.append(
                    ScoreFactor(
                        name="motion_blur_uncertainty",
                        delta=0.14,
                        reason="Motion blur may corrupt text recognition or obstacle boundaries.",
                    )
                )
            if request.image_metadata.high_clutter:
                score += 0.08
                uncertainty_flags.append("high_clutter_occlusion")
                factors.append(
                    ScoreFactor(
                        name="clutter_occlusion_uncertainty",
                        delta=0.08,
                        reason="Visual clutter increases occlusion and misattribution risk.",
                    )
                )

        if len(request.task_description.strip().split()) <= 2:
            score += 0.08
            uncertainty_flags.append("underspecified_prompt")
            factors.append(
                ScoreFactor(
                    name="underspecified_prompt",
                    delta=0.08,
                    reason="Very brief task description may leave user intent ambiguous.",
                )
            )

        risk_score = round(min(1.0, max(0.0, score)), 3)
        if risk_score < 0.30:
            risk_level = RiskLevel.LOW
        elif risk_score < 0.55:
            risk_level = RiskLevel.MODERATE
        elif risk_score < 0.80:
            risk_level = RiskLevel.HIGH
        else:
            risk_level = RiskLevel.CRITICAL

        requires_verification = (
            request.safety_critical
            or risk_score >= 0.45
            or profile.complexity_score >= 0.70
        )

        return RiskAssessment(
            risk_score=risk_score,
            risk_level=risk_level,
            requires_verification=requires_verification,
            uncertainty_flags=uncertainty_flags,
            factors=factors,
        )

