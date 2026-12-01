"""Real lightweight OCR adapter using RapidOCR ONNX Runtime (PP-OCR models)."""

import logging
import threading
import time
from typing import List, Optional

import cv2
import numpy as np
from PIL import Image

from app.schemas.task import OcrLine, OcrOutput

logger = logging.getLogger("a11yroute.adapters.ocr")


class OcrReaderAdapter:
    """Lazy-loading PP-OCR ONNX wrapper compatible with Python 3.14 arm64 macOS."""

    def __init__(self) -> None:
        self._ocr = None
        self._lock = threading.Lock()

    def _get_engine(self):
        """Lazily initialize RapidOCR ONNX Runtime on first inference call."""
        if self._ocr is not None:
            return self._ocr, None

        with self._lock:
            if self._ocr is not None:
                return self._ocr, None

            load_start = time.perf_counter()
            from rapidocr_onnxruntime import RapidOCR

            self._ocr = RapidOCR()
            load_ms = round((time.perf_counter() - load_start) * 1000.0, 2)
            logger.info("Lazily initialized RapidOCR (PP-OCR ONNX) in %.2f ms", load_ms)
            return self._ocr, load_ms

    def read(self, image: Image.Image) -> OcrOutput:
        """Extract text lines, bounding boxes, and confidences from a PIL image."""
        rgb_image = image.convert("RGB") if image.mode != "RGB" else image
        bgr_array = cv2.cvtColor(np.array(rgb_image), cv2.COLOR_RGB2BGR)

        ocr_engine, load_ms = self._get_engine()
        infer_start = time.perf_counter()
        raw_result, _elapse = ocr_engine(bgr_array)
        inference_ms = round((time.perf_counter() - infer_start) * 1000.0, 2)

        lines: List[OcrLine] = []
        if raw_result:
            for item in raw_result:
                polygon, text, conf = item[0], str(item[1]), float(item[2])
                xs = [float(pt[0]) for pt in polygon]
                ys = [float(pt[1]) for pt in polygon]
                bbox = [
                    round(min(xs), 1),
                    round(min(ys), 1),
                    round(max(xs), 1),
                    round(max(ys), 1),
                ]
                lines.append(
                    OcrLine(
                        text=text.strip(),
                        confidence=round(min(max(conf, 0.0), 1.0), 4),
                        bbox=bbox,
                    )
                )

        avg_conf: Optional[float] = None
        if lines:
            avg_conf = round(sum(line.confidence for line in lines) / len(lines), 4)

        full_text = "\n".join(line.text for line in lines if line.text)
        return OcrOutput(
            lines=lines,
            line_count=len(lines),
            full_text=full_text,
            avg_confidence=avg_conf,
            inference_ms=inference_ms,
            model_load_ms=load_ms,
            engine="rapidocr_onnxruntime",
        )

