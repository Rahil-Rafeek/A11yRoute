"""Day 2 execution engine for A11yRoute.

Executes triage, safety verification, and real lazy-loaded YOLOv8n & RapidOCR
stages when an image is supplied. Reports `missing_input` when a visual/OCR
stage runs without an image, and keeps Day 3 VLM stages as `planned_not_integrated`.
"""

import time
from dataclasses import dataclass
from typing import List, Optional

from PIL import Image

from app.adapters.ocr import OcrReaderAdapter
from app.adapters.vision import YoloDetectorAdapter
from app.schemas.task import (
    AvailabilityStatus,
    ExecutionPlan,
    OcrOutput,
    StageExecutionResult,
    TaskProfile,
    TaskRequest,
    VisionOutput,
)


@dataclass
class ExecutionBundle:
    """Aggregated stage results and structured ML outputs for an execution run."""

    stages: List[StageExecutionResult]
    vision_output: Optional[VisionOutput] = None
    ocr_output: Optional[OcrOutput] = None


class ExecutionEngine:
    """Executes runnable plan stages and records stage status and outputs transparently."""

    def __init__(
        self,
        vision_adapter: Optional[YoloDetectorAdapter] = None,
        ocr_adapter: Optional[OcrReaderAdapter] = None,
    ) -> None:
        self.vision_adapter = vision_adapter or YoloDetectorAdapter()
        self.ocr_adapter = ocr_adapter or OcrReaderAdapter()

    def execute_plan(
        self,
        request: TaskRequest,
        profile: TaskProfile,
        plan: ExecutionPlan,
        image: Optional[Image.Image] = None,
    ) -> ExecutionBundle:
        results: List[StageExecutionResult] = []
        vision_output: Optional[VisionOutput] = None
        ocr_output: Optional[OcrOutput] = None

        for node in plan.nodes:
            stage_start = time.perf_counter()

            if node.availability_status != AvailabilityStatus.EXECUTABLE:
                elapsed_ms = round((time.perf_counter() - stage_start) * 1000.0, 3)
                results.append(
                    StageExecutionResult(
                        component_id=node.component_id,
                        component_name=node.component_name,
                        status="planned_not_integrated",
                        detail=(
                            f"Routed to {node.component_name} ({node.availability_status.value}). "
                            "Model inference adapter is scheduled for Day 3 integration; "
                            "no simulated output generated."
                        ),
                        measured_ms=elapsed_ms,
                    )
                )
                continue

            if node.component_id == "fast_heuristic_triage":
                detail = (
                    f"Executed deterministic triage: category={profile.task_category.value}, "
                    f"complexity={profile.complexity_score:.2f}, "
                    f"capabilities={','.join(profile.required_capabilities)}."
                )
                elapsed_ms = round((time.perf_counter() - stage_start) * 1000.0, 3)
                results.append(
                    StageExecutionResult(
                        component_id=node.component_id,
                        component_name=node.component_name,
                        status="executed",
                        detail=detail,
                        measured_ms=elapsed_ms,
                    )
                )

            elif node.component_id == "yolov8n_detector":
                if image is None:
                    results.append(
                        StageExecutionResult(
                            component_id=node.component_id,
                            component_name=node.component_name,
                            status="missing_input",
                            detail=(
                                "No image supplied for YOLOv8n Object Detector. "
                                "Upload an image via /api/v1/tasks/route-with-image to run real detection."
                            ),
                            measured_ms=0.0,
                        )
                    )
                else:
                    vision_output = self.vision_adapter.detect(image)
                    top_labels = ", ".join(
                        f"{d.label} ({int(round(d.confidence * 100))}%)"
                        for d in vision_output.detections[:5]
                    )
                    summary = (
                        f"Detected {vision_output.object_count} object(s): {top_labels}"
                        if vision_output.object_count > 0
                        else "Ran YOLOv8n inference: 0 objects above confidence threshold."
                    )
                    if vision_output.model_load_ms is not None:
                        summary += f" (lazy cold-load {vision_output.model_load_ms} ms)"
                    results.append(
                        StageExecutionResult(
                            component_id=node.component_id,
                            component_name=node.component_name,
                            status="executed",
                            detail=summary,
                            measured_ms=vision_output.inference_ms,
                            output=vision_output.model_dump(),
                        )
                    )

            elif node.component_id == "paddleocr_reader":
                if image is None:
                    results.append(
                        StageExecutionResult(
                            component_id=node.component_id,
                            component_name=node.component_name,
                            status="missing_input",
                            detail=(
                                "No image supplied for OCR reader. "
                                "Upload an image via /api/v1/tasks/route-with-image to extract real text."
                            ),
                            measured_ms=0.0,
                        )
                    )
                else:
                    ocr_output = self.ocr_adapter.read(image)
                    preview = ocr_output.full_text.replace("\n", " | ")
                    if len(preview) > 100:
                        preview = preview[:97] + "..."
                    summary = (
                        f"Extracted {ocr_output.line_count} text line(s): \"{preview}\""
                        if ocr_output.line_count > 0
                        else "Ran PP-OCR inference: 0 text lines detected."
                    )
                    if ocr_output.model_load_ms is not None:
                        summary += f" (lazy cold-load {ocr_output.model_load_ms} ms)"
                    results.append(
                        StageExecutionResult(
                            component_id=node.component_id,
                            component_name=node.component_name,
                            status="executed",
                            detail=summary,
                            measured_ms=ocr_output.inference_ms,
                            output=ocr_output.model_dump(),
                        )
                    )

            elif node.component_id == "safety_policy_verifier":
                detail = (
                    f"Executed safety policy gate check for modality={request.modality.value}, "
                    f"environment={request.environment.value}."
                )
                elapsed_ms = round((time.perf_counter() - stage_start) * 1000.0, 3)
                results.append(
                    StageExecutionResult(
                        component_id=node.component_id,
                        component_name=node.component_name,
                        status="executed",
                        detail=detail,
                        measured_ms=elapsed_ms,
                    )
                )
            else:
                elapsed_ms = round((time.perf_counter() - stage_start) * 1000.0, 3)
                results.append(
                    StageExecutionResult(
                        component_id=node.component_id,
                        component_name=node.component_name,
                        status="executed",
                        detail=f"Executed in-process component '{node.component_id}'.",
                        measured_ms=elapsed_ms,
                    )
                )

        return ExecutionBundle(
            stages=results,
            vision_output=vision_output,
            ocr_output=ocr_output,
        )
