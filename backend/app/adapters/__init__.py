"""Lazy-loaded local ML inference adapters for vision and OCR."""

from app.adapters.ocr import OcrReaderAdapter
from app.adapters.vision import YoloDetectorAdapter

__all__ = ["YoloDetectorAdapter", "OcrReaderAdapter"]
