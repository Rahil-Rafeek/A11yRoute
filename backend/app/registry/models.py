"""Model and component registry for A11yRoute.

Explicitly distinguishes components that are locally executable (triage,
YOLOv8n object detection, PP-OCR ONNX reader, safety verifier) from external
or heavy ML components configured for Day 3 integration (VLM reasoning).
"""

from typing import Dict, List, Optional

from app.schemas.task import (
    AvailabilityStatus,
    ComponentType,
    ModelComponent,
    TaskCategory,
)


def _default_components() -> List[ModelComponent]:
    return [
        ModelComponent(
            id="fast_heuristic_triage",
            name="Fast Heuristic Triage Engine",
            component_type=ComponentType.RULE_PROFILER,
            supported_categories=[
                TaskCategory.OBJECT_NAVIGATION,
                TaskCategory.DOCUMENT_READING,
                TaskCategory.SCENE_REASONING,
                TaskCategory.MULTIMODAL_ASSIST,
                TaskCategory.GENERAL_QUERY,
            ],
            capabilities=["task_triage", "low_latency_filter"],
            expected_cost_units=0.1,
            expected_latency_ms=5,
            availability_status=AvailabilityStatus.EXECUTABLE,
            execution_method="in_process_python",
            documentation_note=(
                "Active Day 1 deterministic triage, keyword/metadata extraction, "
                "and capability requirement analyzer."
            ),
        ),
        ModelComponent(
            id="yolov8n_detector",
            name="YOLOv8n Object Detector",
            component_type=ComponentType.DETECTOR,
            supported_categories=[
                TaskCategory.OBJECT_NAVIGATION,
                TaskCategory.SCENE_REASONING,
                TaskCategory.MULTIMODAL_ASSIST,
            ],
            capabilities=["object_detection", "spatial_bounding", "obstacle_localization"],
            expected_cost_units=1.2,
            expected_latency_ms=65,
            availability_status=AvailabilityStatus.EXECUTABLE,
            execution_method="ultralytics_yolov8n_local",
            documentation_note=(
                "Active Day 2: lightweight 80-class COCO YOLOv8n object and obstacle "
                "detector with lazy singleton loading."
            ),
        ),
        ModelComponent(
            id="paddleocr_reader",
            name="PaddleOCR PP-OCRv4 Reader",
            component_type=ComponentType.OCR,
            supported_categories=[
                TaskCategory.DOCUMENT_READING,
                TaskCategory.MULTIMODAL_ASSIST,
            ],
            capabilities=["text_extraction", "document_layout", "sign_reading"],
            expected_cost_units=1.8,
            expected_latency_ms=140,
            availability_status=AvailabilityStatus.EXECUTABLE,
            execution_method="rapidocr_onnxruntime_ppocr",
            documentation_note=(
                "Active Day 2: PP-OCR ONNX text detection and recognition via "
                "rapidocr-onnxruntime (Python 3.14 macOS arm64 compatible)."
            ),
        ),
        ModelComponent(
            id="vlm_contextual_reasoner",
            name="Vision-Language Contextual Reasoner",
            component_type=ComponentType.VLM,
            supported_categories=[
                TaskCategory.SCENE_REASONING,
                TaskCategory.MULTIMODAL_ASSIST,
                TaskCategory.GENERAL_QUERY,
                TaskCategory.DOCUMENT_READING,
            ],
            capabilities=["contextual_reasoning", "semantic_synthesis", "ambiguity_resolution"],
            expected_cost_units=6.0,
            expected_latency_ms=950,
            availability_status=AvailabilityStatus.CONFIGURED,
            execution_method="vlm_adapter_pending_day3",
            documentation_note=(
                "Configured target for Day 3: high-cost multimodal reasoning for complex "
                "or ambiguous scenes. Escalated only when cheaper stages are insufficient."
            ),
        ),
        ModelComponent(
            id="safety_policy_verifier",
            name="Deterministic Safety & Plan Verifier",
            component_type=ComponentType.VERIFIER,
            supported_categories=[
                TaskCategory.OBJECT_NAVIGATION,
                TaskCategory.DOCUMENT_READING,
                TaskCategory.SCENE_REASONING,
                TaskCategory.MULTIMODAL_ASSIST,
                TaskCategory.GENERAL_QUERY,
            ],
            capabilities=["safety_verification", "plan_consistency_check"],
            expected_cost_units=0.2,
            expected_latency_ms=8,
            availability_status=AvailabilityStatus.EXECUTABLE,
            execution_method="in_process_python",
            documentation_note=(
                "Active Day 1 rule-based verifier validating capability coverage, "
                "budget constraints, and high-risk safety gate compliance."
            ),
        ),
    ]


class ModelRegistry:
    """In-memory registry of AI and orchestration components."""

    def __init__(self, components: Optional[List[ModelComponent]] = None) -> None:
        items = components if components is not None else _default_components()
        self._components: Dict[str, ModelComponent] = {item.id: item for item in items}

    def list_all(self) -> List[ModelComponent]:
        return list(self._components.values())

    def get(self, component_id: str) -> Optional[ModelComponent]:
        return self._components.get(component_id)

    def find_by_capability(self, capability: str) -> List[ModelComponent]:
        return [
            comp
            for comp in self._components.values()
            if capability in comp.capabilities
            and comp.availability_status != AvailabilityStatus.UNAVAILABLE
        ]

    def counts_by_status(self) -> Dict[str, int]:
        counts = {status.value: 0 for status in AvailabilityStatus}
        for comp in self._components.values():
            counts[comp.availability_status.value] += 1
        return counts

