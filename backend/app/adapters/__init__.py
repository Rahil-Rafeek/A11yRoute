"""Lazy-loaded local ML inference and contextual reasoning adapters."""

from app.adapters.ocr import OcrReaderAdapter
from app.adapters.vision import YoloDetectorAdapter
from app.adapters.vlm import VlmReasonerAdapter

__all__ = ["YoloDetectorAdapter", "OcrReaderAdapter", "VlmReasonerAdapter"]
