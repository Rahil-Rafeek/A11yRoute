"""In-memory execution history and orchestration telemetry tracker."""

from collections import Counter
from typing import List

from app.schemas.task import SystemMetrics, TaskExecutionResponse


class BenchmarkTracker:
    """Stores routed task executions and computes live aggregate metrics."""

    def __init__(self, max_history: int = 100) -> None:
        self._history: List[TaskExecutionResponse] = []
        self._max_history = max_history

    def record(self, item: TaskExecutionResponse) -> None:
        self._history.insert(0, item)
        if len(self._history) > self._max_history:
            self._history = self._history[: self._max_history]

    def list_history(self, limit: int = 25) -> List[TaskExecutionResponse]:
        return self._history[:limit]

    def total_count(self) -> int:
        return len(self._history)

    def metrics(self) -> SystemMetrics:
        count = len(self._history)
        if count == 0:
            return SystemMetrics(
                total_tasks_routed=0,
                avg_orchestration_latency_ms=0.0,
                avg_estimated_latency_savings_pct=0.0,
                avg_estimated_cost_savings_pct=0.0,
                pathway_distribution={},
                category_distribution={},
                risk_distribution={},
            )

        avg_orch = round(
            sum(item.orchestration_latency_ms for item in self._history) / count, 3
        )
        avg_lat_sav = round(
            sum(item.plan.estimated_latency_savings_pct for item in self._history) / count,
            1,
        )
        avg_cost_sav = round(
            sum(item.plan.estimated_cost_savings_pct for item in self._history) / count,
            1,
        )

        pathway_dist = dict(Counter(item.plan.pathway_id for item in self._history))
        category_dist = dict(Counter(item.profile.task_category.value for item in self._history))
        risk_dist = dict(Counter(item.risk.risk_level.value for item in self._history))

        return SystemMetrics(
            total_tasks_routed=count,
            avg_orchestration_latency_ms=avg_orch,
            avg_estimated_latency_savings_pct=avg_lat_sav,
            avg_estimated_cost_savings_pct=avg_cost_sav,
            pathway_distribution=pathway_dist,
            category_distribution=category_dist,
            risk_distribution=risk_dist,
        )

