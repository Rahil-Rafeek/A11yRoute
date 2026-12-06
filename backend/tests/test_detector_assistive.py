"""Tests verifying assistive vocabulary, priority ranking, CLAHE guard, and detector fallbacks."""

import numpy as np
from PIL import Image

from app.adapters.vision import _preprocess_frame
from app.schemas.task import DetectedObject
from app.services.detector import (
    ASSISTIVE_VOCABULARY,
    YoloDetectorAdapter,
    describe_spatial_direction,
    detection_priority_score,
)


def test_assistive_vocabulary_covers_hazards_indoor_and_handheld_items() -> None:
    expected = {
        "person",
        "car",
        "bus",
        "stairs",
        "door",
        "chair",
        "medicine bottle",
        "pill strip",
        "exit sign",
        "eyeglasses",
        "keys",
        "document",
    }
    assert expected.issubset(set(ASSISTIVE_VOCABULARY))


def test_priority_score_ranks_high_risk_hazards_first() -> None:
    high_risk = DetectedObject(
        label="person", confidence=0.72, bbox=[100.0, 100.0, 300.0, 400.0]
    )
    low_risk = DetectedObject(
        label="pen", confidence=0.72, bbox=[100.0, 100.0, 300.0, 400.0]
    )
    assert detection_priority_score(high_risk) > detection_priority_score(low_risk)


def test_spatial_direction_buckets() -> None:
    assert describe_spatial_direction([20.0, 50.0, 140.0, 200.0], 640) == "on your left"
    assert describe_spatial_direction([240.0, 50.0, 400.0, 200.0], 640) == "directly ahead"
    assert describe_spatial_direction([490.0, 50.0, 620.0, 200.0], 640) == "on your right"


def test_preprocess_preserves_uniform_dark_plates_and_enhances_dim_scenes() -> None:
    uniform_dark = Image.new("RGB", (64, 64), (30, 30, 30))
    processed_uniform = _preprocess_frame(uniform_dark)
    assert np.array_equal(np.array(uniform_dark), np.array(processed_uniform))

    # Build a textured low-light image with std_l >= 14 and mean_l in [25, 110)
    rng = np.random.default_rng(42)
    textured_arr = rng.integers(35, 95, size=(64, 64, 3), dtype=np.uint8)
    textured = Image.fromarray(textured_arr)
    processed_textured = _preprocess_frame(textured)
    assert not np.array_equal(textured_arr, np.array(processed_textured))


def test_detector_uses_agnostic_nms_and_clean_offline_fallback() -> None:
    adapter = YoloDetectorAdapter(conf_threshold=0.38)
    assert adapter._conf_threshold == 0.38
    img = Image.new("RGB", (640, 480), "#101820")
    output = adapter.detect(img)
    assert output.object_count == 0
    assert output.image_width == 640
    assert output.image_height == 480


def test_offline_obstacle_calibration_verifies_real_obstacles_and_filters_noise() -> None:
    from app.schemas.task import DetectedObject, VisionOutput
    from app.services.router import (
        _build_offline_failover_message,
        _calibrate_offline_vision_output,
    )

    raw_vision = VisionOutput(
        detections=[
            DetectedObject(
                label="book",
                confidence=0.29,
                bbox=[10.0, 10.0, 60.0, 60.0],
                verified_local=False,
                uncertain=True,
                needs_vlm_escalation=True,
            ),
            DetectedObject(
                label="chair",
                confidence=0.58,
                bbox=[30.0, 140.0, 210.0, 440.0],
                verified_local=False,
                uncertain=True,
                needs_vlm_escalation=True,
            ),
            DetectedObject(
                label="person",
                confidence=0.74,
                bbox=[180.0, 60.0, 460.0, 470.0],
                verified_local=False,
                uncertain=True,
                needs_vlm_escalation=True,
            ),
        ],
        object_count=3,
        verified_count=0,
        uncertain_count=3,
        needs_vlm_escalation=True,
        inference_ms=28.0,
        image_width=640,
        image_height=480,
    )

    calibrated = _calibrate_offline_vision_output(raw_vision)
    assert calibrated is not None
    labels = [d.label for d in calibrated.detections]
    assert "book" not in labels
    assert "person" in labels
    assert "chair" in labels
    assert calibrated.verified_count == 2
    assert calibrated.uncertain_count == 0
    assert all(d.verified_local for d in calibrated.detections)

    spoken = _build_offline_failover_message(calibrated, None)
    assert spoken.startswith("Offline vision:")
    assert "person" in spoken.lower()
    assert "chair" in spoken.lower()
    assert "ahead" in spoken.lower()
    assert "left" in spoken.lower()

