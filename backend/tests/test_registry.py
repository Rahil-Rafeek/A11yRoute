"""Tests for the A11yRoute model registry."""

from app.registry.models import ModelRegistry
from app.schemas.task import AvailabilityStatus


def test_registry_distinguishes_executable_and_configured_components() -> None:
    registry = ModelRegistry()
    all_models = registry.list_all()
    assert len(all_models) >= 5

    counts = registry.counts_by_status()
    assert counts[AvailabilityStatus.EXECUTABLE.value] == 2
    assert counts[AvailabilityStatus.CONFIGURED.value] == 3

    yolo = registry.get("yolov8n_detector")
    assert yolo is not None
    assert yolo.availability_status == AvailabilityStatus.CONFIGURED
    assert "object_detection" in yolo.capabilities

    triage = registry.get("fast_heuristic_triage")
    assert triage is not None
    assert triage.availability_status == AvailabilityStatus.EXECUTABLE

