"""Core orchestration engine coordinating profiling, risk, budget, routing, and verification."""

import logging
import time
import uuid
from datetime import datetime, timezone
from typing import Optional

from PIL import Image

from app.benchmarking.tracker import BenchmarkTracker
from app.budget.manager import BudgetManager
from app.execution.engine import ExecutionEngine
from app.profiler.complexity import TaskProfiler
from app.registry.models import ModelRegistry
from app.risk.assessment import RiskAssessor
from app.routing.planner import AdaptiveRoutingPlanner
from app.schemas.task import ImageMetadata, TaskExecutionResponse, TaskRequest
from app.verification.confidence import PlanVerifier

logger = logging.getLogger("a11yroute.orchestrator")


class OrchestrationEngine:
    """Coordinates the end-to-end adaptive inference routing and execution workflow."""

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
        plan = self.planner.plan(profile=profile, risk=risk, budget=budget)
        bundle = self.execution_engine.execute_plan(
            request=effective_request,
            profile=profile,
            plan=plan,
            image=image,
        )
        verification = self.verifier.verify(profile=profile, risk=risk, plan=plan)

        orchestration_ms = round((time.perf_counter() - start) * 1000.0, 3)
        actual_total_ms = round(sum(stage.measured_ms for stage in bundle.stages), 2)

        response = TaskExecutionResponse(
            task_id=task_id,
            submitted_at=datetime.now(timezone.utc),
            task_description=effective_request.task_description,
            modality=effective_request.modality,
            environment=effective_request.environment,
            profile=profile,
            risk=risk,
            budget=budget,
            plan=plan,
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
        )
        self.tracker.record(response)

        logger.info(
            "Routed %s -> pathway=%s category=%s has_image=%s est_ms=%d actual_ms=%.2f total_ms=%.3f",
            task_id,
            plan.pathway_id,
            profile.task_category.value,
            image is not None,
            plan.estimated_total_latency_ms,
            actual_total_ms,
            orchestration_ms,
        )
        return response
