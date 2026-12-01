"""Computational budget resolution and comparison utilities."""

from app.schemas.task import BudgetConstraints, BudgetTier, TaskRequest

TIER_DEFAULTS = {
    BudgetTier.LOW: {"max_latency_ms": 250, "max_cost_units": 2.0},
    BudgetTier.BALANCED: {"max_latency_ms": 800, "max_cost_units": 5.0},
    BudgetTier.HIGH: {"max_latency_ms": 2500, "max_cost_units": 12.0},
}


class BudgetManager:
    """Resolves task latency and cost budgets from tier presets and overrides."""

    def resolve(self, request: TaskRequest) -> BudgetConstraints:
        defaults = TIER_DEFAULTS[request.budget_tier]
        overridden = (
            request.max_latency_ms is not None or request.max_cost_units is not None
        )
        return BudgetConstraints(
            tier=request.budget_tier,
            max_latency_ms=request.max_latency_ms or defaults["max_latency_ms"],
            max_cost_units=request.max_cost_units or defaults["max_cost_units"],
            overridden_by_user=overridden,
        )

