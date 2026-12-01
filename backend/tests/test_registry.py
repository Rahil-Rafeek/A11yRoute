"""Tests for the A11yRoute model registry."""

from app.registry.models import ModelRegistry
from app.schemas.task import AvailabilityStatus


def test_registry_distinguishes_executable_and_configured_components() -> None:
    registry = ModelRegistry()
    all_models = registry.list_all()
    assert len(all_models) >= 5

    counts = registry.counts_by_status()
    assert counts[AvailabilityStatus.EXECUTABLE.value] == 5
    assert counts[AvailabilityStatus.CONFIGURED.value] == 0

    yolo = registry.get("yolov8n_detector")
    assert yolo is not None
    assert yolo.availability_status == AvailabilityStatus.EXECUTABLE
    assert "object_detection" in yolo.capabilities

    ocr = registry.get("paddleocr_reader")
    assert ocr is not None
    assert ocr.availability_status == AvailabilityStatus.EXECUTABLE
    assert "text_extraction" in ocr.capabilities

    vlm = registry.get("vlm_contextual_reasoner")
    assert vlm is not None
    assert vlm.availability_status == AvailabilityStatus.EXECUTABLE
    assert "contextual_reasoning" in vlm.capabilities

    triage = registry.get("fast_heuristic_triage")
    assert triage is not None
    assert triage.availability_status == AvailabilityStatus.EXECUTABLE
