"""SQLite-backed execution history and orchestration telemetry tracker."""

from typing import List, Optional

from app.core.config import get_settings
from app.schemas.task import SystemMetrics, TaskExecutionResponse
from app.storage.sqlite_store import SQLiteHistoryStore


class BenchmarkTracker:
    """Persists routed task executions in SQLite and computes aggregate metrics."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        resolved_path = db_path or get_settings().database_path
        self._store = SQLiteHistoryStore(resolved_path)

    def record(self, item: TaskExecutionResponse) -> None:
        self._store.insert(item)

    def list_history(self, limit: int = 25) -> List[TaskExecutionResponse]:
        return self._store.list_recent(limit=limit)

    def total_count(self) -> int:
        return self._store.total_count()

    def metrics(self) -> SystemMetrics:
        return self._store.compute_metrics()
