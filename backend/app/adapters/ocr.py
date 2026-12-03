"""Real lightweight OCR adapter using RapidOCR ONNX Runtime (PP-OCR models)."""

import logging
import threading
import time
from typing import List, Optional

import cv2
import numpy as np
from PIL import Image, ImageEnhance

from app.schemas.task import OcrLine, OcrOutput

logger = logging.getLogger("a11yroute.adapters.ocr")
MIN_OCR_LINE_CONFIDENCE = 0.68
WEBCAM_MIN_OCR_CONFIDENCE = 0.72


def _is_valid_alnum_text(text: str) -> bool:
    """Validate that extracted webcam OCR contains meaningful alphanumeric content (>= 3 chars)."""
    alnum_count = sum(1 for ch in text if ch.isalnum())
    if alnum_count < 3:
        return False
    # Reject lines dominated by random punctuation or symbols
    return alnum_count >= max(3, int(len(text.replace(" ", "")) * 0.55))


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

    def read(
        self,
        image: Image.Image,
        min_confidence: Optional[float] = None,
        strict_alnum: bool = False,
    ) -> OcrOutput:
        """Extract text lines, bounding boxes, and confidences from a PIL image."""
        rgb_image = image.convert("RGB") if image.mode != "RGB" else image
        max_dim = max(rgb_image.width, rgb_image.height)
        inv_scale = 1.0
        if max_dim > 512:
            ocr_scale = 512.0 / float(max_dim)
            inv_scale = 1.0 / ocr_scale
            rgb_image = rgb_image.resize(
                (
                    max(1, round(rgb_image.width * ocr_scale)),
                    max(1, round(rgb_image.height * ocr_scale)),
                ),
                Image.Resampling.LANCZOS,
            )
        enhanced = ImageEnhance.Contrast(rgb_image).enhance(1.25)
        enhanced = ImageEnhance.Sharpness(enhanced).enhance(1.3)
        bgr_array = cv2.cvtColor(np.array(enhanced), cv2.COLOR_RGB2BGR)

        ocr_engine, load_ms = self._get_engine()
        infer_start = time.perf_counter()
        raw_result, _elapse = ocr_engine(bgr_array)
        inference_ms = round((time.perf_counter() - infer_start) * 1000.0, 2)

        conf_floor = (
            min_confidence
            if min_confidence is not None
            else (WEBCAM_MIN_OCR_CONFIDENCE if strict_alnum else MIN_OCR_LINE_CONFIDENCE)
        )
        lines: List[OcrLine] = []
        if raw_result:
            for item in raw_result:
                polygon, raw_text, raw_conf = item[0], str(item[1]), float(item[2])
                text_clean = raw_text.strip()
                conf_clamped = round(min(max(raw_conf, 0.0), 1.0), 4)
                # Filter noisy fragments and low-confidence detections
                if conf_clamped < conf_floor or len(text_clean) < 2:
                    continue
                if strict_alnum and not _is_valid_alnum_text(text_clean):
                    continue
                xs = [float(pt[0]) * inv_scale for pt in polygon]
                ys = [float(pt[1]) * inv_scale for pt in polygon]
                bbox = [
                    round(min(xs), 1),
                    round(min(ys), 1),
                    round(max(xs), 1),
                    round(max(ys), 1),
                ]
                lines.append(
                    OcrLine(
                        text=text_clean,
                        confidence=conf_clamped,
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

