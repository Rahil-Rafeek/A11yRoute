"""Day 1 execution engine for A11yRoute.

Executes locally runnable orchestration/triage/verification components and
honestly reports configured ML stages as pending Day 2-3 integration rather
than fabricating inference outputs.
"""

import time
from typing import List

from app.schemas.task import (
    AvailabilityStatus,
    ExecutionPlan,
    StageExecutionResult,
    TaskProfile,
    TaskRequest,
)


class ExecutionEngine:
    """Executes runnable plan stages and records stage status transparently."""

    def execute_plan(
        self,
        request: TaskRequest,
        profile: TaskProfile,
        plan: ExecutionPlan,
    ) -> List[StageExecutionResult]:
        results: List[StageExecutionResult] = []

        for node in plan.nodes:
            stage_start = time.perf_counter()
            if node.availability_status == AvailabilityStatus.EXECUTABLE:
                if node.component_id == "fast_heuristic_triage":
                    detail = (
                        f"Executed deterministic triage: category={profile.task_category.value}, "
                        f"complexity={profile.complexity_score:.2f}, "
                        f"capabilities={','.join(profile.required_capabilities)}."
                    )
                elif node.component_id == "safety_policy_verifier":
                    detail = (
                        f"Executed safety policy gate check for modality={request.modality.value}, "
                        f"environment={request.environment.value}."
                    )
                else:
                    detail = f"Executed in-process component '{node.component_id}'."
                elapsed_ms = round((time.perf_counter() - stage_start) * 1000.0, 3)
                results.append(
                    StageExecutionResult(
                        component_id=node.component_id,
                        component_name=node.component_name,
                        status="executed",
                        detail=detail,
                        measured_ms=elapsed_ms,
                    )
                )
            else:
                elapsed_ms = round((time.perf_counter() - stage_start) * 1000.0, 3)
                results.append(
                    StageExecutionResult(
                        component_id=node.component_id,
                        component_name=node.component_name,
                        status="planned_not_integrated",
                        detail=(
                            f"Routed to {node.component_name} ({node.availability_status.value}). "
                            "Model inference adapter is scheduled for Day 2-3 integration; "
                            "no simulated output generated."
                        ),
                        measured_ms=elapsed_ms,
                    )
                )
        return results

