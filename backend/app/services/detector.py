"""Two-tier YOLOWorld detector: fast Tier-A navigation obstacles (>=0.78) & Tier-B foreground candidates (conf=0.25)."""

import importlib.util
import logging
import time
from pathlib import Path
from typing import Dict, List, Optional, Set

from PIL import Image

import app.adapters.vision as _vision_adapter
from app.adapters.vision import (
    HAZARD_PRIORITY_WEIGHTS,
    YoloDetectorAdapter,
    _ensure_writable_yolo_config_dir,
    _preprocess_frame,
    describe_spatial_direction,
    detection_priority_score,
)
from app.core.config import BACKEND_ROOT
from app.schemas.task import DetectedObject, VisionOutput

logger = logging.getLogger("a11yroute.services.detector")

# Tier-A: high structural reliability navigation obstacles (require conf >= 0.78 for local early-exit)
NAVIGATION_CLASSES: Set[str] = {
    "person",
    "car",
    "bus",
    "truck",
    "motorcycle",
    "bicycle",
    "traffic light",
    "stop sign",
    "chair",
    "couch",
    "door",
    "stairs",
}

# Tier-B: open-world foreground objects detected down to conf=0.25 to locate 3D position; never trusted locally
FOREGROUND_CLASSES: Set[str] = {
    "cell phone",
    "pen",
    "eyeglasses",
    "bottle",
    "cup",
    "medicine",
    "book",
    "bag",
    "laptop",
    "keyboard",
    "keys",
    "wallet",
    "watch",
    "box",
    "tool",
    "food",
    "screen",
}

STRICT_LOCAL_CONFIDENCE = 0.78
UNCERTAIN_CONFIDENCE_FLOOR = 0.25

ASSISTIVE_VOCABULARY: List[str] = [
    # Tier-A Navigation Obstacles
    "person",
    "car",
    "bus",
    "truck",
    "motorcycle",
    "bicycle",
    "traffic light",
    "stop sign",
    "chair",
    "couch",
    "door",
    "stairs",
    # Tier-B Foreground & Handheld Candidates
    "cell phone",
    "pen",
    "eyeglasses",
    "bottle",
    "cup",
    "medicine",
    "book",
    "bag",
    "laptop",
    "keyboard",
    "keys",
    "wallet",
    "watch",
    "box",
    "tool",
    "food",
    "screen",
    # Additional assistive descriptors
    "medicine bottle",
    "pill strip",
    "exit sign",
    "document",
    "crosswalk",
]

# Synchronize adapter module constants cleanly
_vision_adapter.ASSISTIVE_VOCABULARY = ASSISTIVE_VOCABULARY
_vision_adapter.STRICT_LOCAL_CONFIDENCE = STRICT_LOCAL_CONFIDENCE
_vision_adapter.UNCERTAIN_CONFIDENCE_FLOOR = UNCERTAIN_CONFIDENCE_FLOOR


def is_verified_navigation_detection(label: str, confidence: float) -> bool:
    """Return True iff label is a Tier-A navigation obstacle with conf >= 0.78."""
    normalized = " ".join(label.strip().lower().split())
    return (
        normalized in NAVIGATION_CLASSES
        and normalized not in FOREGROUND_CLASSES
        and confidence >= STRICT_LOCAL_CONFIDENCE
    )


def sanitize_unverified_display_label(label: str, verified_local: bool) -> str:
    """Never surface false guesses like 'remote' for unverified Tier-B candidates."""
    normalized = " ".join(label.strip().lower().split())
    if verified_local:
        return normalized
    if normalized in NAVIGATION_CLASSES:
        return normalized
    return "object"


def requires_vlm_verification(det: DetectedObject) -> bool:
    """Return True for all Tier-B candidates and any detection below 0.78 confidence."""
    return not bool(getattr(det, "verified_local", False))


_orig_init = YoloDetectorAdapter.__init__


def _two_tier_init(
    self: YoloDetectorAdapter,
    model_path: Optional[str] = None,
    conf_threshold: Optional[float] = None,
) -> None:
    _orig_init(self, model_path=model_path, conf_threshold=conf_threshold)
    self._explicit_conf_threshold = conf_threshold
    if conf_threshold is None:
        self._conf_threshold = UNCERTAIN_CONFIDENCE_FLOOR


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
        load_ms = round((time.perf_counter() - load_start) * 1000.0, 2)
        logger.info(
            "Node 1 YOLOWorld detector active=%s conf=%.2f strict_nav_gate=%.2f load_ms=%.2f",
            self._active_model_ref,
            self._conf_threshold,
            STRICT_LOCAL_CONFIDENCE,
            load_ms,
        )
        return self._model, load_ms


def _two_tier_detect(self: YoloDetectorAdapter, image: Image.Image) -> VisionOutput:
    """Run two-tier detection at conf>=0.25 so Tier-B foreground candidates trigger VLM cleanly."""
    preprocessed = _preprocess_frame(image)
    model, load_ms = self._get_model()

    effective_conf = (
        self._explicit_conf_threshold
        if getattr(self, "_explicit_conf_threshold", None) is not None
        else UNCERTAIN_CONFIDENCE_FLOOR
    )

    infer_start = time.perf_counter()
    results = model.predict(
        source=preprocessed,
        imgsz=640,
        conf=effective_conf,
        iou=0.45,
        agnostic_nms=True,
        device=self._device,
        verbose=False,
    )
    inference_ms = round((time.perf_counter() - infer_start) * 1000.0, 2)

    detections: List[DetectedObject] = []
    if results:
        result = results[0]
        names = getattr(result, "names", None) or getattr(model, "names", {})
        boxes = result.boxes
        if boxes is not None and len(boxes) > 0:
            for box in boxes:
                cls_idx = int(box.cls[0])
                if isinstance(names, dict):
                    raw_label = str(names.get(cls_idx, cls_idx))
                elif isinstance(names, (list, tuple)) and cls_idx < len(names):
                    raw_label = str(names[cls_idx])
                else:
                    raw_label = str(cls_idx)
                label = " ".join(raw_label.strip().lower().split())
                conf = round(float(box.conf[0]), 4)
                xyxy = [round(float(coord), 1) for coord in box.xyxy[0].tolist()]

                verified_local = is_verified_navigation_detection(label, conf)
                uncertain = not verified_local
                detections.append(
                    DetectedObject(
                        label=label,
                        confidence=conf,
                        bbox=xyxy,
                        verified_local=verified_local,
                        uncertain=uncertain,
                        needs_vlm_escalation=uncertain,
                    )
                )

    detections.sort(key=detection_priority_score, reverse=True)
    verified_count = sum(1 for det in detections if det.verified_local)
    uncertain_count = sum(1 for det in detections if not det.verified_local)
    has_person = any(det.label == "person" for det in detections)
    person_with_other = has_person and len(detections) > 1
    needs_escalation = (
        verified_count == 0
        or uncertain_count > 0
        or person_with_other
    )

    return VisionOutput(
        detections=detections,
        object_count=len(detections),
        verified_count=verified_count,
        uncertain_count=uncertain_count,
        needs_vlm_escalation=needs_escalation,
        inference_ms=inference_ms,
        model_load_ms=load_ms,
        device=self._device,
        image_width=preprocessed.width,
        image_height=preprocessed.height,
    )


YoloDetectorAdapter.__init__ = _two_tier_init  # type: ignore[method-assign]
YoloDetectorAdapter._get_model = _yoloworld_get_model  # type: ignore[method-assign]
YoloDetectorAdapter.detect = _two_tier_detect  # type: ignore[method-assign]

__all__ = [
    "ASSISTIVE_VOCABULARY",
    "FOREGROUND_CLASSES",
    "HAZARD_PRIORITY_WEIGHTS",
    "NAVIGATION_CLASSES",
    "STRICT_LOCAL_CONFIDENCE",
    "UNCERTAIN_CONFIDENCE_FLOOR",
    "YoloDetectorAdapter",
    "describe_spatial_direction",
    "detection_priority_score",
    "is_verified_navigation_detection",
    "requires_vlm_verification",
]
