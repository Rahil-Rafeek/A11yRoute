"""Open-vocabulary YOLOWorld assistive object detector service (conf=0.55, strict gate >=0.68)."""

import importlib.util
import logging
import time
from pathlib import Path
from typing import List, Optional

import app.adapters.vision as _vision_adapter
from app.adapters.vision import (
    HAZARD_PRIORITY_WEIGHTS,
    STRICT_LOCAL_CONFIDENCE,
    UNCERTAIN_CONFIDENCE_FLOOR,
    YoloDetectorAdapter,
    _ensure_writable_yolo_config_dir,
    describe_spatial_direction,
    detection_priority_score,
)
from app.core.config import BACKEND_ROOT

logger = logging.getLogger("a11yroute.services.detector")

ASSISTIVE_VOCABULARY: List[str] = [
    "person",
    "car",
    "bus",
    "motorcycle",
    "bicycle",
    "traffic light",
    "stop sign",
    "crosswalk",
    "stairs",
    "door",
    "chair",
    "table",
    "couch",
    "backpack",
    "laptop",
    "keyboard",
    "computer mouse",
    "cell phone",
    "water bottle",
    "cup",
    "book",
    "document",
    "eyeglasses",
    "keys",
    "watch",
    "umbrella",
    "scissors",
    "medicine bottle",
    "pill strip",
    "pen",
    "exit sign",
]

# Synchronize adapter vocabulary & default 0.55 floor / 0.68 strict verification gate
_vision_adapter.ASSISTIVE_VOCABULARY = ASSISTIVE_VOCABULARY
_vision_adapter.STRICT_LOCAL_CONFIDENCE = STRICT_LOCAL_CONFIDENCE
_vision_adapter.UNCERTAIN_CONFIDENCE_FLOOR = 0.55


def _yoloworld_get_model(self: YoloDetectorAdapter):
    """Load custom weights -> YOLOWorld('yolov8s-worldv2.pt') -> local fallback cleanly."""
    if self._model is not None:
        return self._model, None

    with self._lock:
        if self._model is not None:
            return self._model, None

        load_start = time.perf_counter()
        _ensure_writable_yolo_config_dir()
        import torch
        from ultralytics import YOLO, YOLOWorld

        self._device = "mps" if torch.backends.mps.is_available() else "cpu"
        custom_weights = BACKEND_ROOT / "models" / "a11yroute_custom.pt"
        world_candidates = [
            BACKEND_ROOT / "models" / "yolov8s-worldv2.pt",
            BACKEND_ROOT / "yolov8s-worldv2.pt",
        ]
        local_world = next((p for p in world_candidates if p.exists()), None)
        has_clip = importlib.util.find_spec("clip") is not None

        loaded_model = None
        loaded_ref = ""

        if custom_weights.exists():
            loaded_model = YOLO(str(custom_weights))
            loaded_ref = str(custom_weights)

        if loaded_model is None and (local_world is not None or has_clip):
            try:
                world_ref = str(local_world) if local_world else "yolov8s-worldv2.pt"
                world_model = YOLOWorld(world_ref)
                world_model.set_classes(ASSISTIVE_VOCABULARY)
                loaded_model = world_model
                loaded_ref = world_ref
            except Exception as exc:
                logger.warning(
                    "YOLOWorld yolov8s-worldv2.pt unavailable (%s); falling back.",
                    exc,
                )

        if loaded_model is None:
            yolov8s_candidates = [
                BACKEND_ROOT / "models" / "yolov8s.pt",
                BACKEND_ROOT / "yolov8s.pt",
            ]
            local_v8s = next((p for p in yolov8s_candidates if p.exists()), None)
            if local_v8s is not None:
                try:
                    loaded_model = YOLO(str(local_v8s))
                    loaded_ref = str(local_v8s)
                except Exception as exc:
                    logger.info("yolov8s.pt fallback failed (%s); using yolov8n.pt.", exc)

        if loaded_model is None:
            model_ref = (
                self._model_path
                if Path(self._model_path).exists()
                else str(BACKEND_ROOT / "yolov8n.pt")
            )
            loaded_model = YOLO(model_ref)
            loaded_ref = model_ref

        self._model = loaded_model
        self._active_model_ref = Path(loaded_ref).name
        if self._conf_threshold < 0.55:
            self._conf_threshold = 0.55
        load_ms = round((time.perf_counter() - load_start) * 1000.0, 2)
        logger.info(
            "Node 1 detector active=%s conf=%.2f strict_gate=%.2f load_ms=%.2f",
            self._active_model_ref,
            self._conf_threshold,
            STRICT_LOCAL_CONFIDENCE,
            load_ms,
        )
        return self._model, load_ms


YoloDetectorAdapter._get_model = _yoloworld_get_model  # type: ignore[method-assign]

__all__ = [
    "ASSISTIVE_VOCABULARY",
    "HAZARD_PRIORITY_WEIGHTS",
    "STRICT_LOCAL_CONFIDENCE",
    "UNCERTAIN_CONFIDENCE_FLOOR",
    "YoloDetectorAdapter",
    "describe_spatial_direction",
    "detection_priority_score",
]
