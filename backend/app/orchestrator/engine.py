"""Core orchestration engine coordinating profiling, risk, budget, routing, and verification."""

import logging
import time
import uuid
from datetime import datetime, timezone

from app.benchmarking.tracker import BenchmarkTracker
from app.budget.manager import BudgetManager
from app.execution.engine import ExecutionEngine
from app.profiler.complexity import TaskProfiler
from app.registry.models import ModelRegistry
from app.risk.assessment import RiskAssessor
from app.routing.planner import AdaptiveRoutingPlanner
from app.schemas.task import TaskExecutionResponse, TaskRequest
from app.verification.confidence import PlanVerifier

logger = logging.getLogger("a11yroute.orchestrator")


class OrchestrationEngine:
    """Coordinates the end-to-end Day 1 adaptive inference routing workflow."""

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
    ) -> None:
        self.registry = registry or ModelRegistry()
        self.profiler = profiler or TaskProfiler()
        self.risk_assessor = risk_assessor or RiskAssessor()
        self.budget_manager = budget_manager or BudgetManager()
        self.planner = planner or AdaptiveRoutingPlanner(self.registry)
        self.execution_engine = execution_engine or ExecutionEngine()
        self.verifier = verifier or PlanVerifier()
        self.tracker = tracker or BenchmarkTracker()

    def process_task(self, request: TaskRequest) -> TaskExecutionResponse:
        start = time.perf_counter()
        task_id = f"task_{uuid.uuid4().hex[:10]}"

        profile = self.profiler.profile(request)
        risk = self.risk_assessor.assess(request, profile)
        budget = self.budget_manager.resolve(request)
        plan = self.planner.plan(profile=profile, risk=risk, budget=budget)
        execution_stages = self.execution_engine.execute_plan(
            request=request, profile=profile, plan=plan
        )
        verification = self.verifier.verify(profile=profile, risk=risk, plan=plan)

        orchestration_ms = round((time.perf_counter() - start) * 1000.0, 3)

        response = TaskExecutionResponse(
            task_id=task_id,
            submitted_at=datetime.now(timezone.utc),
            task_description=request.task_description,
            modality=request.modality,
            environment=request.environment,
            profile=profile,
            risk=risk,
            budget=budget,
            plan=plan,
            execution_stages=execution_stages,
            verification=verification,
            orchestration_latency_ms=orchestration_ms,
        )
        self.tracker.record(response)

        logger.info(
            "Routed %s -> pathway=%s category=%s complexity=%.2f risk=%.2f latency=%.3fms",
            task_id,
            plan.pathway_id,
            profile.task_category.value,
            profile.complexity_score,
            risk.risk_score,
            orchestration_ms,
        )
        return response

