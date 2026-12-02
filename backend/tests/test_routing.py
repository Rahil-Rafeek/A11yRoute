"""Tests verifying genuinely different routing decisions across inputs and budgets."""

from app.budget.manager import BudgetManager
from app.profiler.complexity import TaskProfiler
from app.registry.models import ModelRegistry
from app.risk.assessment import RiskAssessor
from app.routing.planner import AdaptiveRoutingPlanner
from app.schemas.task import (
    BudgetStatus,
    BudgetTier,
    EnvironmentType,
    Modality,
    TaskRequest,
)


def _route(req: TaskRequest):
    registry = ModelRegistry()
    profiler = TaskProfiler()
    risk_assessor = RiskAssessor()
    budget_mgr = BudgetManager()
    planner = AdaptiveRoutingPlanner(registry)

    profile = profiler.profile(req)
    risk = risk_assessor.assess(req, profile)
    budget = budget_mgr.resolve(req)
    return planner.plan(profile, risk, budget, source=req.source)


def test_different_inputs_produce_different_pathways() -> None:
    nav_plan = _route(
        TaskRequest(
            task_description="Detect chairs or obstacles ahead",
            modality=Modality.IMAGE,
            environment=EnvironmentType.INDOOR,
        )
    )
    ocr_plan = _route(
        TaskRequest(
            task_description="Read the menu text on this page",
            modality=Modality.IMAGE,
            environment=EnvironmentType.DOCUMENT,
        )
    )
    multimodal_plan = _route(
        TaskRequest(
            task_description="Find the medicine bottle on the shelf, read the label, and explain which one matches my prescription",
            modality=Modality.IMAGE_TEXT,
            environment=EnvironmentType.INDOOR,
            safety_critical=True,
            budget_tier=BudgetTier.HIGH,
        )
    )

    assert nav_plan.pathway_id == "fast_object_detection"
    assert ocr_plan.pathway_id == "targeted_ocr_pipeline"
    assert multimodal_plan.pathway_id == "full_multimodal_safety_cascade"

    assert nav_plan.estimated_total_cost_units < ocr_plan.estimated_total_cost_units < multimodal_plan.estimated_total_cost_units
    assert nav_plan.estimated_cost_savings_pct > 50.0


def test_safety_critical_document_reading_keeps_targeted_ocr_within_balanced_budget() -> None:
    med_plan = _route(
        TaskRequest(
            task_description="Read the medicine bottle dosage instructions and expiry date",
            modality=Modality.IMAGE,
            environment=EnvironmentType.DOCUMENT,
            safety_critical=True,
            budget_tier=BudgetTier.BALANCED,
        )
    )
    node_ids = [n.component_id for n in med_plan.nodes]
    assert med_plan.pathway_id == "targeted_ocr_pipeline"
    assert med_plan.budget_status == BudgetStatus.WITHIN_BUDGET
    assert "paddleocr_reader" in node_ids
    assert "safety_policy_verifier" in node_ids
    assert "vlm_contextual_reasoner" not in node_ids


def test_tight_budget_triggers_constrained_fallback() -> None:
    constrained_plan = _route(
        TaskRequest(
            task_description="Explain if the street crosswalk is safe with approaching cars",
            modality=Modality.IMAGE,
            environment=EnvironmentType.STREET_CROSSING,
            safety_critical=True,
            budget_tier=BudgetTier.LOW,
        )
    )

    node_ids = [n.component_id for n in constrained_plan.nodes]
    assert "vlm_contextual_reasoner" not in node_ids
    assert "vlm_contextual_reasoner" in constrained_plan.skipped_components
    assert constrained_plan.budget_status == BudgetStatus.CONSTRAINED_FALLBACK
    assert constrained_plan.pathway_id == "budget_constrained_lightweight"


def test_webcam_source_schedules_dual_local_perception_when_budget_allows() -> None:
    webcam_plan = _route(
        TaskRequest(
            task_description="Detect nearby objects in front of wearer",
            modality=Modality.VIDEO_FRAME,
            environment=EnvironmentType.OUTDOOR,
            budget_tier=BudgetTier.BALANCED,
            max_latency_ms=250,
            source="webcam",
        )
    )
    node_ids = [n.component_id for n in webcam_plan.nodes]
    assert "yolov8n_detector" in node_ids
    assert "paddleocr_reader" in node_ids

    ultra_tight_plan = _route(
        TaskRequest(
            task_description="Detect nearby objects in front of wearer",
            modality=Modality.VIDEO_FRAME,
            environment=EnvironmentType.OUTDOOR,
            budget_tier=BudgetTier.LOW,
            max_latency_ms=150,
            source="webcam",
        )
    )
    ultra_ids = [n.component_id for n in ultra_tight_plan.nodes]
    assert "yolov8n_detector" in ultra_ids
    assert "paddleocr_reader" not in ultra_ids


def test_ocr_strict_alnum_validation_rejects_short_or_symbol_noise() -> None:
    from app.adapters.ocr import _is_valid_alnum_text

    assert _is_valid_alnum_text("EXIT") is True
    assert _is_valid_alnum_text("500mg") is True
    assert _is_valid_alnum_text("AB") is False
    assert _is_valid_alnum_text("!!@@##") is False
    assert _is_valid_alnum_text("---a1---") is False

