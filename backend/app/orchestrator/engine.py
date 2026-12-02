"""Core orchestration engine coordinating profiling, risk, budget, routing, and verification."""

import logging
import time
import uuid
from collections import Counter
from datetime import datetime, timezone
from typing import List, Optional

from PIL import Image

from app.adapters.vision import describe_spatial_direction

from app.benchmarking.tracker import BenchmarkTracker
from app.budget.manager import BudgetManager
from app.execution.engine import ExecutionBundle, ExecutionEngine
from app.profiler.complexity import TaskProfiler
from app.registry.models import ModelRegistry
from app.risk.assessment import RiskAssessor
from app.routing.planner import FIXED_BASELINE_IDS, AdaptiveRoutingPlanner
from app.schemas.task import (
    BaselineComparison,
    ExecutionPlan,
    ImageMetadata,
    RiskAssessment,
    TaskExecutionResponse,
    TaskRequest,
)
from app.verification.confidence import PlanVerifier

logger = logging.getLogger("a11yroute.orchestrator")


class OrchestrationEngine:
    """Coordinates the end-to-end closed-loop adaptive inference routing workflow."""

    def __init__(
        self,
        registry: ModelRegistry | None = None,
        profiler: TaskProfiler | None = None,
        risk_assessor: RiskAssessor | None = None,
        budget_manager: BudgetManager | None = None,
        planner: AdaptiveRoutingPlanner | None = None,
        execution_engine: ExecutionEngine | None = None,
        verifier: PlanVerifier | None = None,
        tracker: BenchmarkTracker | None = None,
        db_path: str | None = None,
    ) -> None:
        self.registry = registry or ModelRegistry()
        self.profiler = profiler or TaskProfiler()
        self.risk_assessor = risk_assessor or RiskAssessor()
        self.budget_manager = budget_manager or BudgetManager()
        self.planner = planner or AdaptiveRoutingPlanner(self.registry)
        self.execution_engine = execution_engine or ExecutionEngine()
        self.verifier = verifier or PlanVerifier()
        self.tracker = tracker or BenchmarkTracker(db_path=db_path)

    def process_task(
        self,
        request: TaskRequest,
        image: Optional[Image.Image] = None,
        image_filename: Optional[str] = None,
    ) -> TaskExecutionResponse:
        start = time.perf_counter()
        task_id = f"task_{uuid.uuid4().hex[:10]}"

        effective_request = request
        if image is not None:
            meta = request.image_metadata or ImageMetadata()
            updated_meta = meta.model_copy(
                update={
                    "width": meta.width or image.width,
                    "height": meta.height or image.height,
                }
            )
            effective_request = request.model_copy(update={"image_metadata": updated_meta})

        profile = self.profiler.profile(effective_request)
        risk = self.risk_assessor.assess(effective_request, profile)
        budget = self.budget_manager.resolve(effective_request)
        initial_plan = self.planner.plan(
            profile=profile,
            risk=risk,
            budget=budget,
            source=effective_request.source,
        )

        bundle = self.execution_engine.execute_plan(
            request=effective_request,
            profile=profile,
            plan=initial_plan,
            risk=risk,
            budget=budget,
            registry=self.registry,
            image=image,
        )
        final_plan = bundle.plan
        verification = self.verifier.verify(profile=profile, risk=risk, plan=final_plan)

        orchestration_ms = round((time.perf_counter() - start) * 1000.0, 3)
        actual_total_ms = round(sum(stage.measured_ms for stage in bundle.stages), 2)

        baseline_comparison = self._build_baseline_comparison(
            plan=final_plan,
            bundle=bundle,
            actual_total_ms=actual_total_ms,
        )
        assistive_response, safety_warnings = self._build_assistive_summary(
            request=effective_request,
            risk=risk,
            bundle=bundle,
            image=image,
        )

        response = TaskExecutionResponse(
            task_id=task_id,
            submitted_at=datetime.now(timezone.utc),
            task_description=effective_request.task_description,
            modality=effective_request.modality,
            environment=effective_request.environment,
            profile=profile,
            risk=risk,
            budget=budget,
            plan=final_plan,
            execution_stages=bundle.stages,
            verification=verification,
            orchestration_latency_ms=orchestration_ms,
            actual_total_latency_ms=actual_total_ms,
            has_image=image is not None,
            image_filename=image_filename if image is not None else None,
            image_width=image.width if image is not None else None,
            image_height=image.height if image is not None else None,
            vision_output=bundle.vision_output,
            ocr_output=bundle.ocr_output,
            vlm_output=bundle.vlm_output,
            assistive_response=assistive_response,
            safety_warnings=safety_warnings,
            baseline_comparison=baseline_comparison,
        )
        self.tracker.record(response)

        logger.info(
            "Routed %s -> pathway=%s escalated=%s blocked=%s est_ms=%d actual_ms=%.2f",
            task_id,
            final_plan.pathway_id,
            final_plan.escalated_at_runtime,
            final_plan.escalation_blocked_by_budget,
            final_plan.estimated_total_latency_ms,
            actual_total_ms,
        )
        return response

    @staticmethod
    def _build_baseline_comparison(
        plan: ExecutionPlan,
        bundle: ExecutionBundle,
        actual_total_ms: float,
    ) -> BaselineComparison:
        executed_stages = [
            s.component_id
            for s in bundle.stages
            if s.status in {"executed", "escalated_executed"}
        ]
        escalated_stages = [
            n.component_id for n in plan.nodes if n.triggered_by_escalation
        ]
        unnecessary_avoided = [
            cid for cid in FIXED_BASELINE_IDS if cid in plan.skipped_components
        ]

        fixed_lat = plan.fixed_baseline_latency_ms
        fixed_cost = plan.fixed_baseline_cost_units
        lat_saved_ms = round(fixed_lat - actual_total_ms, 2)
        cost_saved = round(fixed_cost - plan.estimated_total_cost_units, 2)

        return BaselineComparison(
            fixed_pipeline_stages=list(FIXED_BASELINE_IDS),
            fixed_pipeline_latency_ms=fixed_lat,
            fixed_pipeline_cost_units=fixed_cost,
            adaptive_executed_stages=executed_stages,
            adaptive_skipped_stages=list(plan.skipped_components),
            adaptive_escalated_stages=escalated_stages,
            adaptive_estimated_latency_ms=plan.estimated_total_latency_ms,
            adaptive_actual_latency_ms=actual_total_ms,
            adaptive_cost_units=plan.estimated_total_cost_units,
            latency_saved_vs_fixed_ms=lat_saved_ms,
            latency_savings_pct=plan.estimated_latency_savings_pct,
            cost_units_saved=cost_saved,
            cost_savings_pct=plan.estimated_cost_savings_pct,
            unnecessary_stages_avoided=unnecessary_avoided,
        )

    @staticmethod
    def _build_assistive_summary(
        request: TaskRequest,
        risk: RiskAssessment,
        bundle: ExecutionBundle,
        image: Optional[Image.Image],
    ) -> tuple[str, List[str]]:
        if bundle.vlm_output is not None:
            warnings = list(dict.fromkeys(bundle.vlm_output.safety_warnings + bundle.extra_warnings))
            return bundle.vlm_output.assistive_response, warnings

        parts: List[str] = []
        warnings: List[str] = list(bundle.extra_warnings)

        has_vision = bundle.vision_output is not None and bundle.vision_output.object_count > 0
        has_ocr = bundle.ocr_output is not None and bundle.ocr_output.line_count > 0
        is_webcam = request.source == "webcam"

        if bundle.vision_output is not None:
            if has_vision:
                counts = Counter(d.label for d in bundle.vision_output.detections)
                top_det = bundle.vision_output.detections[0]
                top_conf = max(d.confidence for d in bundle.vision_output.detections)
                bearing = describe_spatial_direction(
                    top_det.bbox, bundle.vision_output.image_width
                )
                items = [
                    f"{cnt} {lbl}" if cnt > 1 else f"1 {lbl}"
                    for lbl, cnt in counts.most_common(5)
                ]
                parts.append(
                    f"Fast-path object scan detected {', '.join(items)} "
                    f"({top_det.label} {bearing}, top confidence {int(round(top_conf * 100))}%)."
                )
            elif not (is_webcam and has_ocr):
                parts.append("Object detector found 0 recognizable COCO objects in frame.")

        if bundle.ocr_output is not None:
            if has_ocr:
                compact = " | ".join(l.text for l in bundle.ocr_output.lines[:5] if l.text)
                parts.append(
                    f"Fast-path OCR extracted {bundle.ocr_output.line_count} line(s): \"{compact}\"."
                )
            elif not (is_webcam and has_vision):
                parts.append("OCR reader found 0 readable text lines in frame.")

        if image is None and not parts:
            parts.append(
                "No visual frame was attached; upload an image to run real perception."
            )
            if request.modality.value != "text":
                warnings.append("Missing image input: visual stages did not execute.")

        if bundle.plan.escalation_blocked_by_budget and bundle.plan.budget_block_reason:
            parts.append(bundle.plan.budget_block_reason)

        if risk.uncertainty_flags:
            warnings.append(
                f"Input uncertainty flags present: {', '.join(risk.uncertainty_flags)}."
            )

        return " ".join(parts).strip(), list(dict.fromkeys(warnings))
