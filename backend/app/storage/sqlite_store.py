"""SQLite persistence layer for A11yRoute execution traces and telemetry."""

import sqlite3
import threading
from pathlib import Path
from typing import Dict, List, Optional

from app.schemas.benchmark import BenchmarkRunReport
from app.schemas.task import SystemMetrics, TaskExecutionResponse


class SQLiteHistoryStore:
    """Thread-safe SQLite store persisting routed tasks, escalations, and metrics."""

    def __init__(self, db_path: str) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS task_executions (
                    task_id TEXT PRIMARY KEY,
                    submitted_at TEXT NOT NULL,
                    task_description TEXT NOT NULL,
                    modality TEXT NOT NULL,
                    environment TEXT NOT NULL,
                    task_category TEXT NOT NULL,
                    complexity_score REAL NOT NULL,
                    risk_level TEXT NOT NULL,
                    pathway_id TEXT NOT NULL,
                    estimated_latency_ms INTEGER NOT NULL,
                    actual_latency_ms REAL NOT NULL,
                    orchestration_latency_ms REAL NOT NULL,
                    estimated_latency_savings_pct REAL NOT NULL,
                    estimated_cost_savings_pct REAL NOT NULL,
                    has_image INTEGER NOT NULL DEFAULT 0,
                    escalated_at_runtime INTEGER NOT NULL DEFAULT 0,
                    escalation_blocked_by_budget INTEGER NOT NULL DEFAULT 0,
                    response_json TEXT NOT NULL
                );
                """
            )
            existing_cols = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(task_executions);").fetchall()
            }
            if "escalated_at_runtime" not in existing_cols:
                conn.execute(
                    "ALTER TABLE task_executions ADD COLUMN escalated_at_runtime INTEGER NOT NULL DEFAULT 0;"
                )
            if "escalation_blocked_by_budget" not in existing_cols:
                conn.execute(
                    "ALTER TABLE task_executions ADD COLUMN escalation_blocked_by_budget INTEGER NOT NULL DEFAULT 0;"
                )

            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_task_executions_submitted_at
                ON task_executions (submitted_at DESC);
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS benchmark_runs (
                    run_id TEXT PRIMARY KEY,
                    executed_at TEXT NOT NULL,
                    suite_duration_ms REAL NOT NULL,
                    total_scenarios INTEGER NOT NULL,
                    avg_latency_savings_pct REAL NOT NULL,
                    avg_cost_savings_pct REAL NOT NULL,
                    report_json TEXT NOT NULL
                );
                """
            )
            conn.commit()

    def insert(self, item: TaskExecutionResponse) -> None:
        payload_json = item.model_dump_json()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO task_executions (
                    task_id,
                    submitted_at,
                    task_description,
                    modality,
                    environment,
                    task_category,
                    complexity_score,
                    risk_level,
                    pathway_id,
                    estimated_latency_ms,
                    actual_latency_ms,
                    orchestration_latency_ms,
                    estimated_latency_savings_pct,
                    estimated_cost_savings_pct,
                    has_image,
                    escalated_at_runtime,
                    escalation_blocked_by_budget,
                    response_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    item.task_id,
                    item.submitted_at.isoformat(),
                    item.task_description,
                    item.modality.value,
                    item.environment.value,
                    item.profile.task_category.value,
                    item.profile.complexity_score,
                    item.risk.risk_level.value,
                    item.plan.pathway_id,
                    item.plan.estimated_total_latency_ms,
                    item.actual_total_latency_ms,
                    item.orchestration_latency_ms,
                    item.plan.estimated_latency_savings_pct,
                    item.plan.estimated_cost_savings_pct,
                    1 if item.has_image else 0,
                    1 if item.plan.escalated_at_runtime else 0,
                    1 if item.plan.escalation_blocked_by_budget else 0,
                    payload_json,
                ),
            )
            conn.commit()

    def list_recent(self, limit: int = 25) -> List[TaskExecutionResponse]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT response_json
                FROM task_executions
                ORDER BY rowid DESC
                LIMIT ?;
                """,
                (limit,),
            ).fetchall()
        return [TaskExecutionResponse.model_validate_json(row["response_json"]) for row in rows]

    def total_count(self) -> int:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS cnt FROM task_executions;").fetchone()
        return int(row["cnt"]) if row else 0

    def compute_metrics(self) -> SystemMetrics:
        with self._lock, self._connect() as conn:
            agg = conn.execute(
                """
                SELECT
                    COUNT(*) AS cnt,
                    COALESCE(AVG(orchestration_latency_ms), 0.0) AS avg_orch,
                    COALESCE(AVG(actual_latency_ms), 0.0) AS avg_actual,
                    COALESCE(AVG(estimated_latency_savings_pct), 0.0) AS avg_lat_sav,
                    COALESCE(AVG(estimated_cost_savings_pct), 0.0) AS avg_cost_sav,
                    COALESCE(SUM(has_image), 0) AS total_images,
                    COALESCE(SUM(escalated_at_runtime), 0) AS total_escalations,
                    COALESCE(SUM(escalation_blocked_by_budget), 0) AS total_blocked
                FROM task_executions;
                """
            ).fetchone()

            count = int(agg["cnt"]) if agg else 0
            if count == 0:
                return SystemMetrics(
                    total_tasks_routed=0,
                    avg_orchestration_latency_ms=0.0,
                    avg_actual_latency_ms=0.0,
                    avg_estimated_latency_savings_pct=0.0,
                    avg_estimated_cost_savings_pct=0.0,
                    total_images_processed=0,
                    total_escalations=0,
                    total_budget_blocked_escalations=0,
                    pathway_distribution={},
                    category_distribution={},
                    risk_distribution={},
                )

            pathway_rows = conn.execute(
                "SELECT pathway_id, COUNT(*) AS cnt FROM task_executions GROUP BY pathway_id;"
            ).fetchall()
            category_rows = conn.execute(
                "SELECT task_category, COUNT(*) AS cnt FROM task_executions GROUP BY task_category;"
            ).fetchall()
            risk_rows = conn.execute(
                "SELECT risk_level, COUNT(*) AS cnt FROM task_executions GROUP BY risk_level;"
            ).fetchall()

        pathway_dist: Dict[str, int] = {row["pathway_id"]: int(row["cnt"]) for row in pathway_rows}
        category_dist: Dict[str, int] = {row["task_category"]: int(row["cnt"]) for row in category_rows}
        risk_dist: Dict[str, int] = {row["risk_level"]: int(row["cnt"]) for row in risk_rows}

        return SystemMetrics(
            total_tasks_routed=count,
            avg_orchestration_latency_ms=round(float(agg["avg_orch"]), 3),
            avg_actual_latency_ms=round(float(agg["avg_actual"]), 2),
            avg_estimated_latency_savings_pct=round(float(agg["avg_lat_sav"]), 1),
            avg_estimated_cost_savings_pct=round(float(agg["avg_cost_sav"]), 1),
            total_images_processed=int(agg["total_images"]),
            total_escalations=int(agg["total_escalations"]),
            total_budget_blocked_escalations=int(agg["total_blocked"]),
            pathway_distribution=pathway_dist,
            category_distribution=category_dist,
            risk_distribution=risk_dist,
        )

    def insert_benchmark_run(self, report: BenchmarkRunReport) -> None:
        report_json = report.model_dump_json()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO benchmark_runs (
                    run_id,
                    executed_at,
                    suite_duration_ms,
                    total_scenarios,
                    avg_latency_savings_pct,
                    avg_cost_savings_pct,
                    report_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    report.run_id,
                    report.executed_at.isoformat(),
                    report.suite_duration_ms,
                    report.aggregate.total_scenarios,
                    report.aggregate.avg_latency_savings_pct,
                    report.aggregate.avg_cost_savings_pct,
                    report_json,
                ),
            )
            conn.commit()

    def get_latest_benchmark_run(self) -> Optional[BenchmarkRunReport]:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                """
                SELECT report_json
                FROM benchmark_runs
                ORDER BY rowid DESC
                LIMIT 1;
                """
            ).fetchone()
        if not row:
            return None
        return BenchmarkRunReport.model_validate_json(row["report_json"])
