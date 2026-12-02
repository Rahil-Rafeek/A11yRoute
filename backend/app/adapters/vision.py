"""Real YOLOv8n object detection adapter with lazy singleton loading."""

import logging
import os
import tempfile
import threading
import time
from pathlib import Path
from typing import List, Optional

from PIL import Image

from app.core.config import get_settings
from app.schemas.task import DetectedObject, VisionOutput

logger = logging.getLogger("a11yroute.adapters.vision")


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
    """Lazy-loading wrapper around Ultralytics YOLOv8n."""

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
        self._device: str = "cpu"
        self._lock = threading.Lock()

    def _get_model(self):
        """Lazily load YOLOv8n on first inference call."""
        if self._model is not None:
            return self._model, None

        with self._lock:
            if self._model is not None:
                return self._model, None

            load_start = time.perf_counter()
            _ensure_writable_yolo_config_dir()
            import torch
            from ultralytics import YOLO

            self._device = "mps" if torch.backends.mps.is_available() else "cpu"
            model_ref = self._model_path if Path(self._model_path).exists() else "yolov8n.pt"
            self._model = YOLO(model_ref)
            load_ms = round((time.perf_counter() - load_start) * 1000.0, 2)
            logger.info(
                "Lazily loaded YOLOv8n from %s on device=%s in %.2f ms",
                model_ref,
                self._device,
                load_ms,
            )
            return self._model, load_ms

    def detect(self, image: Image.Image) -> VisionOutput:
        """Run object detection on a PIL image and return structured detections."""
        rgb_image = image.convert("RGB") if image.mode != "RGB" else image
        model, load_ms = self._get_model()

        infer_start = time.perf_counter()
        results = model.predict(
            source=rgb_image,
            imgsz=640,
            conf=self._conf_threshold,
            iou=0.45,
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
                    raw_label = str(names.get(cls_idx, cls_idx)) if isinstance(names, dict) else str(names[cls_idx])
                    label = " ".join(raw_label.strip().lower().split())
                    conf = round(float(box.conf[0]), 4)
                    xyxy = [round(float(coord), 1) for coord in box.xyxy[0].tolist()]
                    detections.append(
                        DetectedObject(label=label, confidence=conf, bbox=xyxy)
                    )

        # Prioritize closest & most certain hazards using confidence * bbox area
        detections.sort(
            key=lambda d: d.confidence * max(1.0, (d.bbox[2] - d.bbox[0]) * (d.bbox[3] - d.bbox[1])),
            reverse=True,
        )
        return VisionOutput(
            detections=detections,
            object_count=len(detections),
            inference_ms=inference_ms,
            model_load_ms=load_ms,
            device=self._device,
            image_width=rgb_image.width,
            image_height=rgb_image.height,
        )

