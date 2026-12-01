"""Tests for the transparent rule-based task profiler and risk assessor."""

from app.profiler.complexity import TaskProfiler
from app.risk.assessment import RiskAssessor
from app.schemas.task import (
    ComplexityLevel,
    EnvironmentType,
    ImageMetadata,
    Modality,
    RiskLevel,
    TaskCategory,
    TaskRequest,
)


def test_simple_indoor_obstacle_task_profile() -> None:
    profiler = TaskProfiler()
    risk_assessor = RiskAssessor()
    req = TaskRequest(
        task_description="Locate any chair or door ahead",
        modality=Modality.IMAGE,
        environment=EnvironmentType.INDOOR,
    )

    profile = profiler.profile(req)
    risk = risk_assessor.assess(req, profile)

    assert profile.task_category == TaskCategory.OBJECT_NAVIGATION
    assert profile.complexity_level == ComplexityLevel.LOW
    assert "object_detection" in profile.required_capabilities
    assert "text_extraction" not in profile.required_capabilities
    assert risk.risk_level == RiskLevel.LOW
    assert len(profile.factors) >= 1


def test_document_reading_task_profile() -> None:
    profiler = TaskProfiler()
    risk_assessor = RiskAssessor()
    req = TaskRequest(
        task_description="Read the medicine bottle dosage label and expiry date",
        modality=Modality.IMAGE,
        environment=EnvironmentType.DOCUMENT,
        safety_critical=True,
    )

    profile = profiler.profile(req)
    risk = risk_assessor.assess(req, profile)

    assert profile.task_category == TaskCategory.DOCUMENT_READING
    assert "text_extraction" in profile.required_capabilities
    assert risk.risk_level in {RiskLevel.HIGH, RiskLevel.CRITICAL}
    assert risk.requires_verification is True


def test_degraded_street_crossing_increases_complexity_and_risk() -> None:
    profiler = TaskProfiler()
    risk_assessor = RiskAssessor()
    req = TaskRequest(
        task_description="Explain if it is safe to cross the crosswalk ahead with cars approaching",
        modality=Modality.VIDEO_FRAME,
        environment=EnvironmentType.STREET_CROSSING,
        safety_critical=True,
        image_metadata=ImageMetadata(low_light=True, motion_blur=True, high_clutter=True),
    )

    profile = profiler.profile(req)
    risk = risk_assessor.assess(req, profile)

    assert profile.task_category == TaskCategory.SCENE_REASONING
    assert profile.complexity_level == ComplexityLevel.HIGH
    assert profile.complexity_score >= 0.70
    assert risk.risk_level == RiskLevel.CRITICAL
    assert risk.requires_verification is True
    assert "low_light_degradation" in risk.uncertainty_flags
    assert "motion_blur_degradation" in risk.uncertainty_flags

