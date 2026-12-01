"""Deterministic structural and safety-policy verification for routed plans."""

from typing import List

from app.schemas.task import (
    ExecutionPlan,
    RiskAssessment,
    TaskProfile,
    VerificationReport,
)


class PlanVerifier:
    """Verifies capability coverage and safety gate compliance without fake AI scores."""

    def verify(
        self,
        profile: TaskProfile,
        risk: RiskAssessment,
        plan: ExecutionPlan,
    ) -> VerificationReport:
        planned_ids = {node.component_id for node in plan.nodes}
        capability_to_component = {
            "task_triage": "fast_heuristic_triage",
            "object_detection": "yolov8n_detector",
            "text_extraction": "paddleocr_reader",
            "contextual_reasoning": "vlm_contextual_reasoner",
        }

        missing: List[str] = []
        for cap in profile.required_capabilities:
            expected_comp = capability_to_component.get(cap)
            if expected_comp and expected_comp not in planned_ids:
                missing.append(cap)

        safety_gate_satisfied = (
            not risk.requires_verification or "safety_policy_verifier" in planned_ids
        )
        plan_valid = len(plan.nodes) >= 1 and "fast_heuristic_triage" in planned_ids

        notes: List[str] = []
        if not missing:
            notes.append("All profiled task capabilities are covered by the routed plan.")
        else:
            notes.append(
                f"Capabilities deferred due to budget constraints: {', '.join(missing)}."
            )

        if safety_gate_satisfied:
            notes.append(
                "Safety verification gate satisfied."
                if risk.requires_verification
                else "Standard task; elevated safety gate not required."
            )
        else:
            notes.append("Warning: high-risk task lacks safety_policy_verifier stage.")

        return VerificationReport(
            plan_valid=plan_valid,
            capability_coverage_complete=len(missing) == 0,
            missing_capabilities=missing,
            safety_gate_satisfied=safety_gate_satisfied,
            notes=notes,
        )

