"""Adaptive routing planner for A11yRoute.

Selects an execution pathway dynamically based on task profile, risk assessment,
computational budget, and registered component capabilities.
"""

from typing import Dict, List, Tuple

from app.registry.models import ModelRegistry
from app.schemas.task import (
    BudgetConstraints,
    BudgetStatus,
    ExecutionPlan,
    ModelComponent,
    PlanEdge,
    PlanNode,
    RiskAssessment,
    RiskLevel,
    TaskCategory,
    TaskProfile,
)

FIXED_BASELINE_IDS = [
    "fast_heuristic_triage",
    "yolov8n_detector",
    "paddleocr_reader",
    "vlm_contextual_reasoner",
    "safety_policy_verifier",
]


class AdaptiveRoutingPlanner:
    """Builds cost- and risk-aware execution plans from registry components."""

    def __init__(self, registry: ModelRegistry) -> None:
        self.registry = registry

    def plan(
        self,
        profile: TaskProfile,
        risk: RiskAssessment,
        budget: BudgetConstraints,
        source: Optional[str] = None,
    ) -> ExecutionPlan:
        baseline_latency, baseline_cost = self._compute_fixed_baseline()
        rationale: List[str] = []
        skipped: List[str] = []

        triage = self._require_component("fast_heuristic_triage")
        yolo = self.registry.get("yolov8n_detector")
        ocr = self.registry.get("paddleocr_reader")
        vlm = self.registry.get("vlm_contextual_reasoner")
        verifier = self._require_component("safety_policy_verifier")

        webcam_dual = source == "webcam" and budget.max_latency_ms >= 250
        wants_yolo = (
            ("object_detection" in profile.required_capabilities or webcam_dual)
            and yolo is not None
        )
        wants_ocr = (
            ("text_extraction" in profile.required_capabilities or webcam_dual)
            and ocr is not None
        )
        wants_vlm = (
            "contextual_reasoning" in profile.required_capabilities
            or profile.complexity_score >= 0.72
            or (
                risk.risk_level == RiskLevel.CRITICAL
                and profile.task_category != TaskCategory.DOCUMENT_READING
            )
        ) and vlm is not None
        wants_verifier = risk.requires_verification

        if not wants_yolo and yolo is not None:
            skipped.append(yolo.id)
            rationale.append(
                f"Skipped {yolo.name}: task does not require spatial object detection."
            )
        if not wants_ocr and ocr is not None:
            skipped.append(ocr.id)
            rationale.append(
                f"Skipped {ocr.name}: task does not require optical text extraction."
            )
        if not wants_vlm and vlm is not None:
            skipped.append(vlm.id)
            rationale.append(
                f"Skipped {vlm.name}: complexity ({profile.complexity_score:.2f}) and risk "
                f"({risk.risk_level.value}) can be served without heavy VLM escalation."
            )

        selected: List[Tuple[ModelComponent, str, str]] = [
            (
                triage,
                "Initial triage and metadata validation",
                "Always runs first with minimal overhead (5 ms) to classify task intent.",
            )
        ]

        if wants_yolo and yolo is not None:
            selected.append(
                (
                    yolo,
                    "Primary spatial obstacle & object detection",
                    "Required for object/obstacle localization in visual assistive environment.",
                )
            )
        if wants_ocr and ocr is not None:
            selected.append(
                (
                    ocr,
                    "Optical text & label extraction",
                    "Required to extract readable text from labels, signage, or documents.",
                )
            )
        if wants_vlm and vlm is not None:
            reason = (
                "Escalated for semantic scene synthesis under elevated risk or high complexity."
                if risk.risk_level in {RiskLevel.HIGH, RiskLevel.CRITICAL}
                or profile.complexity_score >= 0.72
                else "Required for open-ended contextual reasoning."
            )
            selected.append((vlm, "Contextual multimodal reasoning", reason))

        if wants_verifier:
            selected.append(
                (
                    verifier,
                    "Safety & plan verification gate",
                    f"Triggered because risk level is {risk.risk_level.value} or verification is required.",
                )
            )
        else:
            skipped.append(verifier.id)

        selected, budget_status, budget_notes = self._apply_budget_constraints(
            selected=selected,
            budget=budget,
            profile=profile,
            skipped=skipped,
            preserve_dual_perception=webcam_dual,
        )
        rationale.extend(budget_notes)

        nodes, edges = self._build_graph(selected, profile)
        est_latency = sum(node.expected_latency_ms for node in nodes)
        est_cost = round(sum(node.expected_cost_units for node in nodes), 2)

        latency_savings = self._savings_pct(baseline_latency, est_latency)
        cost_savings = self._savings_pct(baseline_cost, est_cost)

        pathway_id, pathway_name = self._name_pathway(nodes, budget_status)
        rationale.insert(
            0,
            f"Selected '{pathway_name}' for category '{profile.task_category.value}' "
            f"(complexity={profile.complexity_score:.2f}, risk={risk.risk_score:.2f}, "
            f"budget={budget.tier.value}).",
        )

        return ExecutionPlan(
            pathway_id=pathway_id,
            pathway_name=pathway_name,
            nodes=nodes,
            edges=edges,
            estimated_total_latency_ms=est_latency,
            estimated_total_cost_units=est_cost,
            fixed_baseline_latency_ms=baseline_latency,
            fixed_baseline_cost_units=baseline_cost,
            estimated_latency_savings_pct=latency_savings,
            estimated_cost_savings_pct=cost_savings,
            budget_status=budget_status,
            skipped_components=sorted(set(skipped)),
            decision_rationale=rationale,
        )

    def _require_component(self, component_id: str) -> ModelComponent:
        comp = self.registry.get(component_id)
        if comp is None:
            raise RuntimeError(f"Required core component '{component_id}' missing from registry.")
        return comp

    def _compute_fixed_baseline(self) -> Tuple[int, float]:
        latency = 0
        cost = 0.0
        for comp_id in FIXED_BASELINE_IDS:
            comp = self.registry.get(comp_id)
            if comp is not None:
                latency += comp.expected_latency_ms
                cost += comp.expected_cost_units
        return latency, round(cost, 2)

    def _apply_budget_constraints(
        self,
        selected: List[Tuple[ModelComponent, str, str]],
        budget: BudgetConstraints,
        profile: TaskProfile,
        skipped: List[str],
        preserve_dual_perception: bool = False,
    ) -> Tuple[List[Tuple[ModelComponent, str, str]], BudgetStatus, List[str]]:
        notes: List[str] = []
        current = list(selected)

        def totals(items: List[Tuple[ModelComponent, str, str]]) -> Tuple[int, float]:
            return (
                sum(c.expected_latency_ms for c, _, _ in items),
                round(sum(c.expected_cost_units for c, _, _ in items), 2),
            )

        lat, cost = totals(current)
        if lat <= budget.max_latency_ms and cost <= budget.max_cost_units:
            notes.append(
                f"Plan fits within budget ({lat} ms <= {budget.max_latency_ms} ms, "
                f"{cost:.2f} <= {budget.max_cost_units:.2f} cost units)."
            )
            return current, BudgetStatus.WITHIN_BUDGET, notes

        # Shed heavy VLM first if present.
        if any(c.id == "vlm_contextual_reasoner" for c, _, _ in current):
            current = [item for item in current if item[0].id != "vlm_contextual_reasoner"]
            skipped.append("vlm_contextual_reasoner")
            notes.append(
                f"Budget constraint ({budget.max_latency_ms} ms / {budget.max_cost_units:.1f} cost) "
                "prevented VLM escalation; routed to lighter specialized perception."
            )

        lat, cost = totals(current)
        if lat <= budget.max_latency_ms and cost <= budget.max_cost_units:
            return current, BudgetStatus.CONSTRAINED_FALLBACK, notes

        if preserve_dual_perception and lat <= budget.max_latency_ms:
            notes.append(
                f"Preserved dual local perception (YOLOv8n + PP-OCRv4, {lat} ms <= {budget.max_latency_ms} ms) for live webcam stream."
            )
            return current, BudgetStatus.CONSTRAINED_FALLBACK, notes

        # If still over budget, shed secondary specialized module based on task category.
        drop_order = (
            ["yolov8n_detector", "paddleocr_reader"]
            if profile.task_category == TaskCategory.DOCUMENT_READING
            else ["paddleocr_reader", "yolov8n_detector"]
        )
        for drop_id in drop_order:
            if any(c.id == drop_id for c, _, _ in current):
                current = [item for item in current if item[0].id != drop_id]
                skipped.append(drop_id)
                notes.append(
                    f"Tight budget forced dropping '{drop_id}' to preserve real-time responsiveness."
                )
                lat, cost = totals(current)
                if lat <= budget.max_latency_ms and cost <= budget.max_cost_units:
                    return current, BudgetStatus.CONSTRAINED_FALLBACK, notes

        notes.append(
            f"Warning: minimum viable stages ({lat} ms, {cost:.2f} cost) still exceed "
            f"strict budget ({budget.max_latency_ms} ms, {budget.max_cost_units:.2f} cost)."
        )
        return current, BudgetStatus.OVER_BUDGET_WARNING, notes

    def _build_graph(
        self,
        selected: List[Tuple[ModelComponent, str, str]],
        profile: TaskProfile,
    ) -> Tuple[List[PlanNode], List[PlanEdge]]:
        nodes: List[PlanNode] = []
        edges: List[PlanEdge] = []
        ids = [comp.id for comp, _, _ in selected]

        has_yolo = "yolov8n_detector" in ids
        has_ocr = "paddleocr_reader" in ids
        has_vlm = "vlm_contextual_reasoner" in ids

        for idx, (comp, role, reason) in enumerate(selected):
            depends_on: List[str] = []
            if idx > 0:
                if comp.id in {"yolov8n_detector", "paddleocr_reader"}:
                    if comp.id == "paddleocr_reader" and has_yolo and profile.task_category == TaskCategory.MULTIMODAL_ASSIST:
                        depends_on = ["yolov8n_detector"]
                    else:
                        depends_on = ["fast_heuristic_triage"]
                elif comp.id == "vlm_contextual_reasoner":
                    upstream = [cid for cid in ["yolov8n_detector", "paddleocr_reader"] if cid in ids]
                    depends_on = upstream if upstream else ["fast_heuristic_triage"]
                elif comp.id == "safety_policy_verifier":
                    non_verifiers = [cid for cid in ids if cid != "safety_policy_verifier"]
                    if has_vlm:
                        depends_on = ["vlm_contextual_reasoner"]
                    elif has_yolo or has_ocr:
                        depends_on = [cid for cid in ["yolov8n_detector", "paddleocr_reader"] if cid in ids]
                    else:
                        depends_on = [non_verifiers[-1]]

            nodes.append(
                PlanNode(
                    step_index=idx + 1,
                    component_id=comp.id,
                    component_name=comp.name,
                    component_type=comp.component_type,
                    role_in_plan=role,
                    availability_status=comp.availability_status,
                    expected_latency_ms=comp.expected_latency_ms,
                    expected_cost_units=comp.expected_cost_units,
                    selection_reason=reason,
                    depends_on=depends_on,
                )
            )
            for dep in depends_on:
                condition = "on_completion"
                if comp.id == "vlm_contextual_reasoner" and dep == "yolov8n_detector":
                    condition = "escalate_with_detections"
                elif comp.id == "paddleocr_reader" and dep == "yolov8n_detector":
                    condition = "crop_detected_text_regions"
                edges.append(PlanEdge(source=dep, target=comp.id, condition=condition))

        return nodes, edges

    def _name_pathway(
        self, nodes: List[PlanNode], budget_status: BudgetStatus
    ) -> Tuple[str, str]:
        ids: Dict[str, bool] = {node.component_id: True for node in nodes}
        has_yolo = "yolov8n_detector" in ids
        has_ocr = "paddleocr_reader" in ids
        has_vlm = "vlm_contextual_reasoner" in ids

        if budget_status == BudgetStatus.CONSTRAINED_FALLBACK:
            if has_yolo or has_ocr:
                return "budget_constrained_lightweight", "Budget-Constrained Lightweight Pathway"
            return "triage_only_fallback", "Triage-Only Minimal Pathway"

        if has_yolo and has_ocr and has_vlm:
            return "full_multimodal_safety_cascade", "Full Multimodal Safety Cascade"
        if has_yolo and has_ocr:
            return "detect_then_read_cascade", "Detect-Then-Read Cascade"
        if has_yolo and has_vlm:
            return "spatial_reasoning_escalation", "Spatial Detection + VLM Escalation"
        if has_ocr and has_vlm:
            return "ocr_reasoning_cascade", "OCR + Contextual Reasoning Cascade"
        if has_yolo:
            return "fast_object_detection", "Fast Object Detection Pathway"
        if has_ocr:
            return "targeted_ocr_pipeline", "Targeted OCR Reading Pathway"
        if has_vlm:
            return "text_reasoning_pipeline", "Contextual Reasoning Pathway"
        return "triage_only_fallback", "Triage-Only Minimal Pathway"

    @staticmethod
    def _savings_pct(baseline: float, current: float) -> float:
        if baseline <= 0:
            return 0.0
        return round(((baseline - current) / baseline) * 100.0, 1)

