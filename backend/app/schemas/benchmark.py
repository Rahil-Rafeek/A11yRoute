"""Pydantic schemas for the Day 4 quantitative benchmark runner and reports."""

from datetime import datetime
from typing import Dict, List, Optional

from pydantic import BaseModel, Field


class BenchmarkScenarioSpec(BaseModel):
    """Definition of a reproducible benchmark scenario."""

    scenario_id: str
    name: str
    description: str
    expected_behavior: str
    task_description: str
    modality: str
    environment: str
    safety_critical: bool = False
    budget_tier: str = "balanced"
    max_latency_ms: Optional[int] = None
    max_cost_units: Optional[float] = None
    low_light: bool = False
    motion_blur: bool = False
    high_clutter: bool = False
    image_asset: Optional[str] = None


class ScenarioBenchmarkResult(BaseModel):
    """Side-by-side measured Fixed vs Adaptive metrics for a single scenario."""

    scenario_id: str
    scenario_name: str
    expected_behavior: str
    has_image: bool
    image_asset: Optional[str] = None

    # Fixed Baseline measurements
    fixed_stages_executed: List[str]
    fixed_actual_latency_ms: float
    fixed_cost_units: float
    fixed_model_invocations: int

    # Adaptive A11yRoute measurements
    adaptive_pathway_id: str
    adaptive_pathway_name: str
    adaptive_stages_executed: List[str]
    adaptive_skipped_stages: List[str]
    adaptive_actual_latency_ms: float
    adaptive_cost_units: float
    adaptive_model_invocations: int
    escalated_at_runtime: bool
    escalation_blocked_by_budget: bool
    escalation_reasons: List[str] = Field(default_factory=list)
    safety_gate_satisfied: bool

    # Computed savings
    latency_saved_ms: float
    latency_savings_pct: float
    cost_saved_units: float
    cost_savings_pct: float
    model_calls_saved: int


class BenchmarkAggregateMetrics(BaseModel):
    """Aggregate benchmark metrics across all executed scenarios."""

    total_scenarios: int
    fixed_total_latency_ms: float
    fixed_avg_latency_ms: float
    adaptive_total_latency_ms: float
    adaptive_avg_latency_ms: float
    total_latency_saved_ms: float
    avg_latency_savings_pct: float

    fixed_total_cost_units: float
    fixed_avg_cost_units: float
    adaptive_total_cost_units: float
    adaptive_avg_cost_units: float
    total_cost_saved_units: float
    avg_cost_savings_pct: float

    fixed_total_model_invocations: int
    adaptive_total_model_invocations: int
    model_invocations_saved_pct: float

    escalation_count: int
    escalation_rate_pct: float
    budget_blocked_count: int
    budget_blocked_rate_pct: float
    safety_gate_compliance_rate_pct: float
    pathway_distribution: Dict[str, int]


class BenchmarkRunReport(BaseModel):
    """Complete persisted benchmark suite run report."""

    run_id: str
    executed_at: datetime
    suite_duration_ms: float
    scenarios: List[ScenarioBenchmarkResult]
    aggregate: BenchmarkAggregateMetrics
