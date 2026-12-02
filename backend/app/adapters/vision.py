"""Real YOLO object detection adapter with open-vocabulary assistive classes and offline fallbacks."""

import importlib.util
import logging
import math
import os
import tempfile
import threading
import time
from pathlib import Path
from typing import Dict, List, Optional, Sequence

import cv2
import numpy as np
from PIL import Image

from app.core.config import BACKEND_ROOT, get_settings
from app.schemas.task import DetectedObject, VisionOutput

logger = logging.getLogger("a11yroute.adapters.vision")

STRICT_LOCAL_CONFIDENCE = 0.68
UNCERTAIN_CONFIDENCE_FLOOR = 0.55

ASSISTIVE_VOCABULARY: List[str] = [
    # Navigation & Street Hazards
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
    # Indoor Obstacles & Tech
    "chair",
    "table",
    "couch",
    "backpack",
    "laptop",
    "keyboard",
    "computer mouse",
    "cell phone",
    # Everyday & Assistive Handheld Items
    "water bottle",
    "cup",
    "book",
    "document",
    "eyeglasses",
    "keys",
    "watch",
    "umbrella",
    "scissors",
    "fork",
    "spoon",
    "knife",
    "banana",
    "apple",
    "medicine bottle",
    "pill strip",
    "pen",
    "exit sign",
]

HAZARD_PRIORITY_WEIGHTS: Dict[str, float] = {
    # High-risk street & mobility hazards
    "bus": 2.0,
    "car": 2.0,
    "truck": 2.0,
    "motorcycle": 2.0,
    "bicycle": 1.9,
    "stop sign": 1.95,
    "traffic light": 1.9,
    "stairs": 1.95,
    "crosswalk": 1.8,
    "knife": 1.85,
    "scissors": 1.75,
    # Primary human/assistive safety objects
    "person": 1.7,
    "exit sign": 1.7,
    "medicine bottle": 1.65,
    "pill strip": 1.65,
    "door": 1.55,
    # Handheld & indoor obstacles
    "chair": 1.3,
    "table": 1.25,
    "couch": 1.2,
    "backpack": 1.2,
    "laptop": 1.15,
    "keyboard": 1.15,
    "computer mouse": 1.15,
    "water bottle": 1.2,
    "bottle": 1.2,
    "cup": 1.2,
    "cell phone": 1.25,
    "book": 1.15,
    "eyeglasses": 1.35,
    "watch": 1.15,
    "umbrella": 1.2,
    "fork": 1.15,
    "spoon": 1.15,
    "banana": 1.15,
    "apple": 1.15,
    "pen": 1.15,
}


def detection_priority_score(det: DetectedObject) -> float:
    """Rank foreground & high-risk objects using hazard_weight * confidence * sqrt(area)."""
    width = max(1.0, det.bbox[2] - det.bbox[0])
    height = max(1.0, det.bbox[3] - det.bbox[1])
    area = width * height
    weight = HAZARD_PRIORITY_WEIGHTS.get(det.label.strip().lower(), 1.0)
    return weight * det.confidence * math.sqrt(area)


def describe_spatial_direction(
    bbox: Sequence[float], image_width: Optional[int]
) -> str:
    """Return intuitive wearer-relative horizontal bearing for a bounding box."""
    if not bbox or len(bbox) < 4 or not image_width or image_width <= 0:
        return "directly ahead"
    cx_norm = ((float(bbox[0]) + float(bbox[2])) / 2.0) / float(image_width)
    if cx_norm < 0.33:
        return "on your left"
    if cx_norm > 0.67:
        return "on your right"
    return "directly ahead"


def _preprocess_frame(image: Image.Image) -> Image.Image:
    """Apply mild LAB CLAHE luminance normalization only on genuine dim/shadowed frames."""
    rgb_image = image.convert("RGB") if image.mode != "RGB" else image
    rgb_arr = np.array(rgb_image)
    lab = cv2.cvtColor(rgb_arr, cv2.COLOR_RGB2LAB)
    l_chan, a_chan, b_chan = cv2.split(lab)
    mean_l = float(l_chan.mean())
    std_l = float(l_chan.std())

    # Guard std_l >= 14 so near-uniform dark synthetic test plates are not artificially contrasted
    if 25.0 <= mean_l < 110.0 and std_l >= 14.0:
        l_clahe = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(8, 8)).apply(l_chan)
        l_blended = cv2.addWeighted(l_clahe, 0.65, l_chan, 0.35, 0)
        enhanced = cv2.cvtColor(
            cv2.merge((l_blended, a_chan, b_chan)), cv2.COLOR_LAB2RGB
        )
        return Image.fromarray(enhanced)
    return rgb_image


def _ensure_writable_yolo_config_dir() -> None:
    """Point Ultralytics config dir to a writable temp location if needed."""
    if os.environ.get("YOLO_CONFIG_DIR"):
        return
    default_dir = Path.home() / "Library" / "Application Support" / "Ultralytics"
    try:
        default_dir.mkdir(parents=True, exist_ok=True)
        probe = default_dir / ".write_test"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
    except OSError:
        os.environ["YOLO_CONFIG_DIR"] = str(Path(tempfile.gettempdir()) / "Ultralytics")


class YoloDetectorAdapter:
    """Lazy-loading object detector supporting custom weights, YOLOWorld open vocabulary, and offline fallbacks."""

    def __init__(
        self,
        model_path: Optional[str] = None,
        conf_threshold: Optional[float] = None,
    ) -> None:
        settings = get_settings()
        self._model_path = model_path or settings.yolo_model_path
        self._conf_threshold = (
            conf_threshold if conf_threshold is not None else settings.yolo_conf_threshold
        )
        self._model = None
        self._active_model_ref: str = Path(self._model_path).name
        self._device: str = "cpu"
        self._lock = threading.Lock()

    def _get_model(self):
        """Lazily load custom weights, YOLOWorld open vocabulary, or fallback YOLO weights."""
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

            # 1. Custom fine-tuned weights take top priority when present
            if custom_weights.exists():
                loaded_model = YOLO(str(custom_weights))
                loaded_ref = str(custom_weights)

            # 2. Open-vocabulary YOLOWorld with assistive classes (if cached/available + clip installed)
            if loaded_model is None and has_clip and (local_world is not None or self._model_path == settings_default_path()):
                try:
                    world_ref = str(local_world) if local_world else "yolov8s-worldv2.pt"
                    world_model = YOLOWorld(world_ref)
                    world_model.set_classes(ASSISTIVE_VOCABULARY)
                    loaded_model = world_model
                    loaded_ref = world_ref
                except Exception as exc:
                    logger.info(
                        "YOLOWorld unavailable offline (%s); falling back to standard YOLO weights.",
                        exc,
                    )

            # 3. Clean fallback to yolov8s.pt (if locally present) -> yolov8n.pt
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
                    else "yolov8n.pt"
                )
                loaded_model = YOLO(model_ref)
                loaded_ref = model_ref

            self._model = loaded_model
            self._active_model_ref = Path(loaded_ref).name
            load_ms = round((time.perf_counter() - load_start) * 1000.0, 2)
            logger.info(
                "Lazily loaded %s from %s on device=%s in %.2f ms",
                self._active_model_ref,
                loaded_ref,
                self._device,
                load_ms,
            )
            return self._model, load_ms

    def detect(self, image: Image.Image) -> VisionOutput:
        """Run object detection on a PIL image and return priority-ranked detections."""
        preprocessed = _preprocess_frame(image)
        model, load_ms = self._get_model()

        infer_start = time.perf_counter()
        results = model.predict(
            source=preprocessed,
            imgsz=640,
            conf=self._conf_threshold,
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
                    verified_local = conf >= STRICT_LOCAL_CONFIDENCE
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
        uncertain_count = sum(1 for det in detections if det.uncertain)
        needs_vlm_escalation = (verified_count == 0) or (
            bool(detections) and detections[0].uncertain
        )
        return VisionOutput(
            detections=detections,
            object_count=len(detections),
            verified_count=verified_count,
            uncertain_count=uncertain_count,
            needs_vlm_escalation=needs_vlm_escalation,
            inference_ms=inference_ms,
            model_load_ms=load_ms,
            device=self._device,
            image_width=preprocessed.width,
            image_height=preprocessed.height,
        )


def settings_default_path() -> str:
    """Return default configured YOLO weights path for default-mode check."""
    return get_settings().yolo_model_path
