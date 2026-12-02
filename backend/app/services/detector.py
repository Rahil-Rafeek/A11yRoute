"""Compatibility alias exposing the upgraded assistive object detector service."""

from app.adapters.vision import (
    ASSISTIVE_VOCABULARY,
    HAZARD_PRIORITY_WEIGHTS,
    STRICT_LOCAL_CONFIDENCE,
    UNCERTAIN_CONFIDENCE_FLOOR,
    YoloDetectorAdapter,
    describe_spatial_direction,
    detection_priority_score,
)

__all__ = [
    "ASSISTIVE_VOCABULARY",
    "HAZARD_PRIORITY_WEIGHTS",
    "STRICT_LOCAL_CONFIDENCE",
    "UNCERTAIN_CONFIDENCE_FLOOR",
    "YoloDetectorAdapter",
    "describe_spatial_direction",
    "detection_priority_score",
]
