"""Reproducible Fixed vs. Adaptive benchmark runner for A11yRoute."""

import json
import time
import uuid
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

from PIL import Image

from app.orchestrator.engine import OrchestrationEngine
from app.routing.planner import FIXED_BASELINE_IDS
from app.schemas.benchmark import (
    BenchmarkAggregateMetrics,
    BenchmarkRunReport,
    BenchmarkScenarioSpec,
    ScenarioBenchmarkResult,
)
from app.schemas.task import (
    BudgetConstraints,
    BudgetStatus,
    BudgetTier,
    EnvironmentType,
    ExecutionPlan,
    ImageMetadata,
    Modality,
    PlanEdge,
    PlanNode,
    TaskRequest,
)

BENCHMARK_DIR = Path(__file__).resolve().parent
SCENARIOS_PATH = BENCHMARK_DIR / "benchmark_scenarios.json"
ASSETS_DIR = BENCHMARK_DIR / "assets"
ML_COMPONENT_IDS = {"yolov8n_detector", "paddleocr_reader", "vlm_contextual_reasoner"}


class BenchmarkRunner:
    """Executes all curated scenarios through Fixed Baseline and Adaptive Engine."""

    def __init__(self, orchestrator: OrchestrationEngine) -> None:
        self.orchestrator = orchestrator

    def load_scenarios(self) -> List[BenchmarkScenarioSpec]:
        raw = json.loads(SCENARIOS_PATH.read_text(encoding="utf-8"))
        return [BenchmarkScenarioSpec.model_validate(item) for item in raw]

    def _warmup_adapters(self) -> None:
        """Warm up lazy ML singletons on a tiny synthetic frame to avoid cold-start skew."""
        tiny = Image.new("RGB", (64, 64), "#1e293b")
        self.orchestrator.execution_engine.vision_adapter.detect(tiny)
        self.orchestrator.execution_engine.ocr_adapter.read(tiny)

    def _build_fixed_baseline_plan(self) -> ExecutionPlan:
        nodes: List[PlanNode] = []
        edges: List[PlanEdge] = []
        prev_id: Optional[str] = None

        for idx, cid in enumerate(FIXED_BASELINE_IDS, start=1):
            comp = self.orchestrator.registry.get(cid)
            if comp is None:
                continue
            deps = [prev_id] if prev_id else []
            nodes.append(
                PlanNode(
                    step_index=idx,
                    component_id=comp.id,
                    component_name=comp.name,
                    component_type=comp.component_type,
                    role_in_plan="Fixed all-stage baseline execution",
                    availability_status=comp.availability_status,
                    expected_latency_ms=comp.expected_latency_ms,
                    expected_cost_units=comp.expected_cost_units,
                    selection_reason="Fixed baseline runs every stage unconditionally.",
                    depends_on=deps,
                )
            )
            if prev_id:
                edges.append(PlanEdge(source=prev_id, target=comp.id, condition="fixed"))
            prev_id = comp.id

        total_lat = sum(n.expected_latency_ms for n in nodes)
        total_cost = round(sum(n.expected_cost_units for n in nodes), 2)
        return ExecutionPlan(
            pathway_id="fixed_all_stage_baseline",
            pathway_name="Fixed All-Stage Baseline",
            nodes=nodes,
            edges=edges,
            estimated_total_latency_ms=total_lat,
            estimated_total_cost_units=total_cost,
            fixed_baseline_latency_ms=total_lat,
            fixed_baseline_cost_units=total_cost,
            estimated_latency_savings_pct=0.0,
            estimated_cost_savings_pct=0.0,
            budget_status=BudgetStatus.WITHIN_BUDGET,
            skipped_components=[],
            decision_rationale=["Fixed baseline unconditionally executes all 5 pipeline stages."],
        )

    def run_suite(self, persist: bool = True) -> BenchmarkRunReport:
        suite_start = time.perf_counter()
        self._warmup_adapters()

        scenarios = self.load_scenarios()
        fixed_plan_template = self._build_fixed_baseline_plan()
        results: List[ScenarioBenchmarkResult] = []

        for spec in scenarios:
            image: Optional[Image.Image] = None
            if spec.image_asset:
                asset_path = ASSETS_DIR / spec.image_asset
                if asset_path.exists():
                    image = Image.open(asset_path).convert("RGB")

            req = TaskRequest(
                task_description=spec.task_description,
                modality=Modality(spec.modality),
                environment=EnvironmentType(spec.environment),
                safety_critical=spec.safety_critical,
                budget_tier=BudgetTier(spec.budget_tier),
                max_latency_ms=spec.max_latency_ms,
                max_cost_units=spec.max_cost_units,
                image_metadata=ImageMetadata(
                    width=image.width if image is not None else None,
                    height=image.height if image is not None else None,
                    low_light=spec.low_light,
                    motion_blur=spec.motion_blur,
                    high_clutter=spec.high_clutter,
                ),
            )

            profile = self.orchestrator.profiler.profile(req)
            risk = self.orchestrator.risk_assessor.assess(req, profile)
            budget: BudgetConstraints = self.orchestrator.budget_manager.resolve(req)

            # 1. Execute Fixed Baseline (all 5 stages unconditionally, budget=None)
            fixed_bundle = self.orchestrator.execution_engine.execute_plan(
                request=req,
                profile=profile,
                plan=fixed_plan_template.model_copy(deep=True),
                risk=risk,
                budget=None,
                registry=self.orchestrator.registry,
                image=image,
            )
            fixed_executed = [
                s.component_id
                for s in fixed_bundle.stages
                if s.status in {"executed", "escalated_executed"}
            ]
            fixed_actual_ms = round(
                sum(s.measured_ms for s in fixed_bundle.stages), 2
            )
            fixed_cost = fixed_plan_template.fixed_baseline_cost_units
            fixed_ml_calls = sum(
                1
                for s in fixed_bundle.stages
                if s.component_id in ML_COMPONENT_IDS
                and s.status in {"executed", "escalated_executed"}
            )

            # 2. Execute A11yRoute Adaptive Pipeline
            initial_plan = self.orchestrator.planner.plan(
                profile=profile, risk=risk, budget=budget
            )
            adaptive_bundle = self.orchestrator.execution_engine.execute_plan(
                request=req,
                profile=profile,
                plan=initial_plan,
                risk=risk,
                budget=budget,
                registry=self.orchestrator.registry,
                image=image,
            )
            final_plan = adaptive_bundle.plan
            verification = self.orchestrator.verifier.verify(
                profile=profile, risk=risk, plan=final_plan
            )

            adaptive_executed = [
                s.component_id
                for s in adaptive_bundle.stages
                if s.status in {"executed", "escalated_executed"}
            ]
            adaptive_actual_ms = round(
                sum(s.measured_ms for s in adaptive_bundle.stages), 2
            )
            adaptive_cost = final_plan.estimated_total_cost_units
            adaptive_ml_calls = sum(
                1
                for s in adaptive_bundle.stages
                if s.component_id in ML_COMPONENT_IDS
                and s.status in {"executed", "escalated_executed"}
            )

            lat_saved_ms = round(fixed_actual_ms - adaptive_actual_ms, 2)
            lat_savings_pct = (
                round((lat_saved_ms / fixed_actual_ms) * 100.0, 1)
                if fixed_actual_ms > 0
                else 0.0
            )
            cost_saved = round(fixed_cost - adaptive_cost, 2)
            cost_savings_pct = (
                round((cost_saved / fixed_cost) * 100.0, 1)
                if fixed_cost > 0
                else 0.0
            )

            results.append(
                ScenarioBenchmarkResult(
                    scenario_id=spec.scenario_id,
                    scenario_name=spec.name,
                    expected_behavior=spec.expected_behavior,
                    has_image=image is not None,
                    image_asset=spec.image_asset,
                    fixed_stages_executed=fixed_executed,
                    fixed_actual_latency_ms=fixed_actual_ms,
                    fixed_cost_units=fixed_cost,
                    fixed_model_invocations=fixed_ml_calls,
                    adaptive_pathway_id=final_plan.pathway_id,
                    adaptive_pathway_name=final_plan.pathway_name,
                    adaptive_stages_executed=adaptive_executed,
                    adaptive_skipped_stages=list(final_plan.skipped_components),
                    adaptive_actual_latency_ms=adaptive_actual_ms,
                    adaptive_cost_units=adaptive_cost,
                    adaptive_model_invocations=adaptive_ml_calls,
                    escalated_at_runtime=final_plan.escalated_at_runtime,
                    escalation_blocked_by_budget=final_plan.escalation_blocked_by_budget,
                    escalation_reasons=list(final_plan.escalation_reasons),
                    safety_gate_satisfied=verification.safety_gate_satisfied,
                    latency_saved_ms=lat_saved_ms,
                    latency_savings_pct=lat_savings_pct,
                    cost_saved_units=cost_saved,
                    cost_savings_pct=cost_savings_pct,
                    model_calls_saved=fixed_ml_calls - adaptive_ml_calls,
                )
            )

        aggregate = self._aggregate(results)
        suite_ms = round((time.perf_counter() - suite_start) * 1000.0, 2)
        report = BenchmarkRunReport(
            run_id=f"bench_{uuid.uuid4().hex[:10]}",
            executed_at=datetime.now(timezone.utc),
            suite_duration_ms=suite_ms,
            scenarios=results,
            aggregate=aggregate,
        )

        if persist:
            self.orchestrator.tracker._store.insert_benchmark_run(report)

        return report

    @staticmethod
    def _aggregate(results: List[ScenarioBenchmarkResult]) -> BenchmarkAggregateMetrics:
        n = len(results)
        fixed_total_lat = round(sum(r.fixed_actual_latency_ms for r in results), 2)
        adaptive_total_lat = round(sum(r.adaptive_actual_latency_ms for r in results), 2)
        total_lat_saved = round(fixed_total_lat - adaptive_total_lat, 2)
        avg_lat_savings_pct = (
            round((total_lat_saved / fixed_total_lat) * 100.0, 1)
            if fixed_total_lat > 0
            else 0.0
        )

        fixed_total_cost = round(sum(r.fixed_cost_units for r in results), 2)
        adaptive_total_cost = round(sum(r.adaptive_cost_units for r in results), 2)
        total_cost_saved = round(fixed_total_cost - adaptive_total_cost, 2)
        avg_cost_savings_pct = (
            round((total_cost_saved / fixed_total_cost) * 100.0, 1)
            if fixed_total_cost > 0
            else 0.0
        )

        fixed_calls = sum(r.fixed_model_invocations for r in results)
        adaptive_calls = sum(r.adaptive_model_invocations for r in results)
        calls_saved_pct = (
            round(((fixed_calls - adaptive_calls) / fixed_calls) * 100.0, 1)
            if fixed_calls > 0
            else 0.0
        )

        esc_count = sum(1 for r in results if r.escalated_at_runtime)
        blocked_count = sum(1 for r in results if r.escalation_blocked_by_budget)
        safety_ok_count = sum(1 for r in results if r.safety_gate_satisfied)

        pathway_dist: Dict[str, int] = dict(
            Counter(r.adaptive_pathway_id for r in results)
        )

        return BenchmarkAggregateMetrics(
            total_scenarios=n,
            fixed_total_latency_ms=fixed_total_lat,
            fixed_avg_latency_ms=round(fixed_total_lat / n, 2) if n else 0.0,
            adaptive_total_latency_ms=adaptive_total_lat,
            adaptive_avg_latency_ms=round(adaptive_total_lat / n, 2) if n else 0.0,
            total_latency_saved_ms=total_lat_saved,
            avg_latency_savings_pct=avg_lat_savings_pct,
            fixed_total_cost_units=fixed_total_cost,
            fixed_avg_cost_units=round(fixed_total_cost / n, 2) if n else 0.0,
            adaptive_total_cost_units=adaptive_total_cost,
            adaptive_avg_cost_units=round(adaptive_total_cost / n, 2) if n else 0.0,
            total_cost_saved_units=total_cost_saved,
            avg_cost_savings_pct=avg_cost_savings_pct,
            fixed_total_model_invocations=fixed_calls,
            adaptive_total_model_invocations=adaptive_calls,
            model_invocations_saved_pct=calls_saved_pct,
            escalation_count=esc_count,
            escalation_rate_pct=round((esc_count / n) * 100.0, 1) if n else 0.0,
            budget_blocked_count=blocked_count,
            budget_blocked_rate_pct=round((blocked_count / n) * 100.0, 1) if n else 0.0,
            safety_gate_compliance_rate_pct=(
                round((safety_ok_count / n) * 100.0, 1) if n else 0.0
            ),
            pathway_distribution=pathway_dist,
        )
