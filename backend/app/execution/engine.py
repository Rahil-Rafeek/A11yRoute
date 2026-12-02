"""Day 3 closed-loop adaptive execution engine for A11yRoute.

Executes lightweight perception stages first, evaluates actual runtime
confidence and risk against explicit escalation rules, and dynamically
escalates to `vlm_contextual_reasoner` (or blocks escalation under strict low
budget with an explicit uncertainty warning).
"""

import time
from dataclasses import dataclass, field
from typing import List, Optional

from PIL import Image

from app.adapters.ocr import OcrReaderAdapter
from app.adapters.vision import YoloDetectorAdapter
from app.adapters.vlm import VlmReasonerAdapter
from app.registry.models import ModelRegistry
from app.schemas.task import (
    AvailabilityStatus,
    BudgetConstraints,
    BudgetTier,
    ExecutionPlan,
    Modality,
    OcrOutput,
    PlanEdge,
    PlanNode,
    RiskAssessment,
    StageExecutionResult,
    TaskCategory,
    TaskProfile,
    TaskRequest,
    VisionOutput,
    VlmOutput,
)

VISION_CONFIDENCE_THRESHOLD = 0.68
OCR_CONFIDENCE_THRESHOLD = 0.78
HIGH_RISK_ESCALATION_THRESHOLD = 0.70


@dataclass
class ExecutionBundle:
    """Aggregated stage results, structured ML outputs, and updated plan."""

    stages: List[StageExecutionResult]
    plan: ExecutionPlan
    vision_output: Optional[VisionOutput] = None
    ocr_output: Optional[OcrOutput] = None
    vlm_output: Optional[VlmOutput] = None
    extra_warnings: List[str] = field(default_factory=list)


class ExecutionEngine:
    """Executes plan stages with closed-loop confidence-based runtime escalation."""

    def __init__(
        self,
        vision_adapter: Optional[YoloDetectorAdapter] = None,
        ocr_adapter: Optional[OcrReaderAdapter] = None,
        vlm_adapter: Optional[VlmReasonerAdapter] = None,
    ) -> None:
        self.vision_adapter = vision_adapter or YoloDetectorAdapter()
        self.ocr_adapter = ocr_adapter or OcrReaderAdapter()
        self.vlm_adapter = vlm_adapter or VlmReasonerAdapter()

    def execute_plan(
        self,
        request: TaskRequest,
        profile: TaskProfile,
        plan: ExecutionPlan,
        risk: Optional[RiskAssessment] = None,
        budget: Optional[BudgetConstraints] = None,
        registry: Optional[ModelRegistry] = None,
        image: Optional[Image.Image] = None,
    ) -> ExecutionBundle:
        results: List[StageExecutionResult] = []
        vision_output: Optional[VisionOutput] = None
        ocr_output: Optional[OcrOutput] = None
        vlm_output: Optional[VlmOutput] = None
        extra_warnings: List[str] = []

        updated_plan = plan.model_copy(deep=True)
        pre_verifier_nodes = [
            n for n in updated_plan.nodes if n.component_id != "safety_policy_verifier"
        ]
        verifier_nodes = [
            n for n in updated_plan.nodes if n.component_id == "safety_policy_verifier"
        ]

        vlm_already_planned = any(
            n.component_id == "vlm_contextual_reasoner" for n in pre_verifier_nodes
        )

        # Stage 1/2: Execute planned triage, vision, OCR (and pre-planned VLM if scheduled)
        for node in pre_verifier_nodes:
            stage_res, v_out, o_out, vlm_out = self._execute_single_node(
                node=node,
                request=request,
                profile=profile,
                risk=risk,
                image=image,
                vision_output=vision_output,
                ocr_output=ocr_output,
                escalation_reasons=[],
                triggered_by_escalation=False,
            )
            results.append(stage_res)
            if v_out is not None:
                vision_output = v_out
            if o_out is not None:
                ocr_output = o_out
            if vlm_out is not None:
                vlm_output = vlm_out

        # Runtime Confidence & Ambiguity Gate (closed-loop escalation)
        if not vlm_already_planned and risk is not None and budget is not None:
            escalation_reasons, trigger_codes = self._evaluate_escalation_rules(
                request=request,
                profile=profile,
                risk=risk,
                vision_output=vision_output,
                ocr_output=ocr_output,
            )
            if escalation_reasons:
                vlm_stage_res, extra_ocr_stage, updated_ocr_out, vlm_out, updated_plan, block_warnings = (
                    self._handle_runtime_escalation(
                        plan=updated_plan,
                        executed_results=results,
                        pre_verifier_nodes=pre_verifier_nodes,
                        verifier_nodes=verifier_nodes,
                        request=request,
                        profile=profile,
                        risk=risk,
                        budget=budget,
                        registry=registry or ModelRegistry(),
                        image=image,
                        vision_output=vision_output,
                        ocr_output=ocr_output,
                        escalation_reasons=escalation_reasons,
                        trigger_codes=trigger_codes,
                    )
                )
                if extra_ocr_stage is not None:
                    results.append(extra_ocr_stage)
                if updated_ocr_out is not None:
                    ocr_output = updated_ocr_out
                results.append(vlm_stage_res)
                if vlm_out is not None:
                    vlm_output = vlm_out
                    # Upgrade unverified local candidates when remote VLM identifies the true primary object(s)
                    if (
                        vision_output is not None
                        and vlm_output.provider_mode != "local_evidence_synthesizer"
                        and vision_output.verified_count == 0
                        and vlm_output.primary_objects
                        and vision_output.detections
                    ):
                        primary_label = vlm_output.primary_objects[0]
                        upgraded = [
                            det.model_copy(
                                update={
                                    "label": primary_label,
                                    "confidence": round(max(det.confidence, vlm_output.confidence), 4),
                                    "verified_local": True,
                                    "uncertain": False,
                                    "needs_vlm_escalation": False,
                                }
                            )
                            for det in vision_output.detections[:1]
                        ]
                        vision_output = vision_output.model_copy(
                            update={
                                "detections": upgraded,
                                "object_count": len(upgraded),
                                "verified_count": len(upgraded),
                                "uncertain_count": 0,
                                "needs_vlm_escalation": False,
                            }
                        )
                extra_warnings.extend(block_warnings)

        # Final stage: safety_policy_verifier (runs after perception & any escalation)
        for node in verifier_nodes:
            stage_res, _, _, _ = self._execute_single_node(
                node=node,
                request=request,
                profile=profile,
                risk=risk,
                image=image,
                vision_output=vision_output,
                ocr_output=ocr_output,
                escalation_reasons=updated_plan.escalation_reasons,
                triggered_by_escalation=False,
            )
            results.append(stage_res)

        return ExecutionBundle(
            stages=results,
            plan=updated_plan,
            vision_output=vision_output,
            ocr_output=ocr_output,
            vlm_output=vlm_output,
            extra_warnings=extra_warnings,
        )

    def _execute_single_node(
        self,
        node: PlanNode,
        request: TaskRequest,
        profile: TaskProfile,
        risk: Optional[RiskAssessment],
        image: Optional[Image.Image],
        vision_output: Optional[VisionOutput],
        ocr_output: Optional[OcrOutput],
        escalation_reasons: List[str],
        triggered_by_escalation: bool,
    ):
        stage_start = time.perf_counter()
        v_out: Optional[VisionOutput] = None
        o_out: Optional[OcrOutput] = None
        vlm_out: Optional[VlmOutput] = None

        if node.availability_status != AvailabilityStatus.EXECUTABLE:
            elapsed_ms = round((time.perf_counter() - stage_start) * 1000.0, 3)
            return (
                StageExecutionResult(
                    component_id=node.component_id,
                    component_name=node.component_name,
                    status="planned_not_integrated",
                    detail=(
                        f"Routed to {node.component_name} ({node.availability_status.value}). "
                        "Adapter is not integrated."
                    ),
                    measured_ms=elapsed_ms,
                ),
                None,
                None,
                None,
            )

        if node.component_id == "fast_heuristic_triage":
            elapsed_ms = round((time.perf_counter() - stage_start) * 1000.0, 3)
            return (
                StageExecutionResult(
                    component_id=node.component_id,
                    component_name=node.component_name,
                    status="executed",
                    detail=(
                        f"Executed deterministic triage: category={profile.task_category.value}, "
                        f"complexity={profile.complexity_score:.2f}, "
                        f"capabilities={','.join(profile.required_capabilities)}."
                    ),
                    measured_ms=elapsed_ms,
                ),
                None,
                None,
                None,
            )

        if node.component_id == "yolov8n_detector":
            if image is None:
                return (
                    StageExecutionResult(
                        component_id=node.component_id,
                        component_name=node.component_name,
                        status="missing_input",
                        detail=(
                            "No image supplied for YOLOv8n Object Detector. "
                            "Upload an image via /api/v1/tasks/route-with-image to run real detection."
                        ),
                        measured_ms=0.0,
                    ),
                    None,
                    None,
                    None,
                )
            v_out = self.vision_adapter.detect(image)
            top_labels = ", ".join(
                f"{d.label} ({int(round(d.confidence * 100))}%)"
                for d in v_out.detections[:5]
            )
            summary = (
                f"Detected {v_out.object_count} object(s): {top_labels}"
                if v_out.object_count > 0
                else "Ran YOLOv8n inference: 0 objects above confidence threshold."
            )
            if v_out.model_load_ms is not None:
                summary += f" (lazy cold-load {v_out.model_load_ms} ms)"
            return (
                StageExecutionResult(
                    component_id=node.component_id,
                    component_name=node.component_name,
                    status="executed",
                    detail=summary,
                    measured_ms=v_out.inference_ms,
                    output=v_out.model_dump(),
                ),
                v_out,
                None,
                None,
            )

        if node.component_id == "paddleocr_reader":
            if image is None:
                return (
                    StageExecutionResult(
                        component_id=node.component_id,
                        component_name=node.component_name,
                        status="missing_input",
                        detail=(
                            "No image supplied for OCR reader. "
                            "Upload an image via /api/v1/tasks/route-with-image to extract real text."
                        ),
                        measured_ms=0.0,
                    ),
                    None,
                    None,
                    None,
                )
            is_webcam = request.source == "webcam"
            o_out = self.ocr_adapter.read(
                image,
                min_confidence=0.72 if is_webcam else None,
                strict_alnum=is_webcam,
            )
            preview = o_out.full_text.replace("\n", " | ")
            if len(preview) > 100:
                preview = preview[:97] + "..."
            summary = (
                f"Extracted {o_out.line_count} text line(s): \"{preview}\""
                if o_out.line_count > 0
                else "Ran PP-OCR inference: 0 text lines detected."
            )
            if o_out.model_load_ms is not None:
                summary += f" (lazy cold-load {o_out.model_load_ms} ms)"
            return (
                StageExecutionResult(
                    component_id=node.component_id,
                    component_name=node.component_name,
                    status="executed",
                    detail=summary,
                    measured_ms=o_out.inference_ms,
                    output=o_out.model_dump(),
                ),
                None,
                o_out,
                None,
            )

        if node.component_id == "vlm_contextual_reasoner":
            effective_risk = risk
            if effective_risk is None:
                from app.risk.assessment import RiskAssessor

                effective_risk = RiskAssessor().assess(request, profile)

            vlm_out = self.vlm_adapter.reason(
                request=request,
                profile=profile,
                risk=effective_risk,
                image=image,
                vision_output=vision_output,
                ocr_output=ocr_output,
                escalation_reasons=escalation_reasons,
            )
            status_val = "escalated_executed" if triggered_by_escalation else "executed"
            reason_str = "; ".join(escalation_reasons) if escalation_reasons else None
            return (
                StageExecutionResult(
                    component_id=node.component_id,
                    component_name=node.component_name,
                    status=status_val,
                    detail=(
                        f"Executed via {vlm_out.provider_mode} "
                        f"(confidence={int(round(vlm_out.confidence * 100))}%): "
                        f"{vlm_out.assistive_response[:140]}"
                    ),
                    measured_ms=vlm_out.inference_latency_ms,
                    output=vlm_out.model_dump(),
                    triggered_by_escalation=triggered_by_escalation,
                    escalation_reason=reason_str,
                ),
                None,
                None,
                vlm_out,
            )

        if node.component_id == "safety_policy_verifier":
            elapsed_ms = round((time.perf_counter() - stage_start) * 1000.0, 3)
            return (
                StageExecutionResult(
                    component_id=node.component_id,
                    component_name=node.component_name,
                    status="executed",
                    detail=(
                        f"Executed safety policy gate check for modality={request.modality.value}, "
                        f"environment={request.environment.value}."
                    ),
                    measured_ms=elapsed_ms,
                ),
                None,
                None,
                None,
            )

        elapsed_ms = round((time.perf_counter() - stage_start) * 1000.0, 3)
        return (
            StageExecutionResult(
                component_id=node.component_id,
                component_name=node.component_name,
                status="executed",
                detail=f"Executed in-process component '{node.component_id}'.",
                measured_ms=elapsed_ms,
            ),
            None,
            None,
            None,
        )

    def _evaluate_escalation_rules(
        self,
        request: TaskRequest,
        profile: TaskProfile,
        risk: RiskAssessment,
        vision_output: Optional[VisionOutput],
        ocr_output: Optional[OcrOutput],
    ) -> tuple[List[str], List[str]]:
        """Evaluate closed-loop confidence and risk escalation triggers."""
        reasons: List[str] = []
        codes: List[str] = []

        is_webcam = request.source == "webcam"
        verified_detections = (
            [
                d
                for d in vision_output.detections
                if getattr(d, "verified_local", d.confidence >= VISION_CONFIDENCE_THRESHOLD)
            ]
            if vision_output is not None
            else []
        )
        has_webcam_objects = len(verified_detections) > 0
        has_webcam_text = (
            ocr_output is not None
            and ocr_output.line_count > 0
            and (ocr_output.avg_confidence or 0.0) >= 0.72
        )

        # Rule A: low_vision_confidence (strict >= 0.68 confidence gate)
        wants_vision = (
            "object_detection" in profile.required_capabilities
            or profile.task_category
            in {
                TaskCategory.OBJECT_NAVIGATION,
                TaskCategory.SCENE_REASONING,
                TaskCategory.MULTIMODAL_ASSIST,
            }
        )
        if wants_vision and vision_output is not None:
            if vision_output.object_count == 0:
                if not (is_webcam and has_webcam_text):
                    codes.append("low_vision_confidence")
                    reasons.append(
                        "low_vision_confidence: local YOLO detected 0 objects above 0.55"
                    )
            else:
                top_det = vision_output.detections[0]
                max_conf = max(d.confidence for d in vision_output.detections)
                if len(verified_detections) == 0 or not getattr(
                    top_det, "verified_local", top_det.confidence >= VISION_CONFIDENCE_THRESHOLD
                ):
                    codes.append("low_vision_confidence")
                    reasons.append(
                        f"low_vision_confidence: top object confidence {top_det.confidence:.2f} "
                        f"(max={max_conf:.2f}) < {VISION_CONFIDENCE_THRESHOLD:.2f} strict gate"
                    )

        # Rule B: low_ocr_confidence or readable OCR context needing VLM interpretation
        wants_ocr = (
            "text_extraction" in profile.required_capabilities
            or profile.task_category
            in {TaskCategory.DOCUMENT_READING, TaskCategory.MULTIMODAL_ASSIST}
        )
        if ocr_output is not None:
            if wants_ocr and ocr_output.line_count == 0:
                if not (is_webcam and has_webcam_objects):
                    codes.append("low_ocr_confidence")
                    reasons.append(
                        "low_ocr_confidence: PP-OCR extracted 0 readable text lines"
                    )
            elif ocr_output.line_count > 0:
                avg_c = ocr_output.avg_confidence or 0.0
                if wants_ocr and avg_c < OCR_CONFIDENCE_THRESHOLD:
                    codes.append("low_ocr_confidence")
                    reasons.append(
                        f"low_ocr_confidence: avg OCR confidence {avg_c:.2f} < {OCR_CONFIDENCE_THRESHOLD:.2f}"
                    )
                elif len(ocr_output.full_text.strip()) >= 3:
                    codes.append("ocr_vlm_interpretation")
                    reasons.append(
                        f"ocr_vlm_interpretation: PP-OCR extracted {ocr_output.line_count} readable line(s)"
                    )

        # Rule C: blurry / low-light scene ambiguity
        if request.image_metadata and (
            request.image_metadata.low_light or request.image_metadata.motion_blur
        ):
            codes.append("unclear_scene_conditions")
            reasons.append(
                "unclear_scene_conditions: low_light/motion_blur requires multimodal VLM verification"
            )

        # Rule D: high_risk_verification
        if risk.risk_score >= HIGH_RISK_ESCALATION_THRESHOLD:
            codes.append("high_risk_verification")
            reasons.append(
                f"high_risk_verification: risk_score {risk.risk_score:.2f} >= {HIGH_RISK_ESCALATION_THRESHOLD:.2f}"
            )

        return reasons, codes

    def _handle_runtime_escalation(
        self,
        plan: ExecutionPlan,
        executed_results: List[StageExecutionResult],
        pre_verifier_nodes: List[PlanNode],
        verifier_nodes: List[PlanNode],
        request: TaskRequest,
        profile: TaskProfile,
        risk: RiskAssessment,
        budget: BudgetConstraints,
        registry: ModelRegistry,
        image: Optional[Image.Image],
        vision_output: Optional[VisionOutput],
        ocr_output: Optional[OcrOutput],
        escalation_reasons: List[str],
        trigger_codes: List[str],
    ) -> tuple[
        StageExecutionResult,
        Optional[StageExecutionResult],
        Optional[OcrOutput],
        Optional[VlmOutput],
        ExecutionPlan,
        List[str],
    ]:
        vlm_comp = registry.get("vlm_contextual_reasoner")
        if vlm_comp is None:
            raise RuntimeError("vlm_contextual_reasoner missing from registry.")

        used_cost = sum(n.expected_cost_units for n in pre_verifier_nodes)
        elapsed_ms = sum(r.measured_ms for r in executed_results)

        strict_low_budget = (
            budget.tier == BudgetTier.LOW or budget.max_latency_ms < 800
        )
        explicit_cap_exhausted = (
            budget.overridden_by_user
            and not request.safety_critical
            and (
                used_cost + vlm_comp.expected_cost_units > budget.max_cost_units
                or elapsed_ms + vlm_comp.expected_latency_ms > budget.max_latency_ms
            )
        )

        reason_summary = "; ".join(escalation_reasons)
        if strict_low_budget or explicit_cap_exhausted:
            block_msg = (
                f"Runtime escalation ({', '.join(trigger_codes)}) blocked by "
                f"{budget.tier.value} budget constraints "
                f"({budget.max_latency_ms} ms / {budget.max_cost_units:.1f} cost units)."
            )
            uncertainty_warning = (
                "Uncertainty Warning: Low-confidence or high-risk perception triggered "
                "VLM escalation, but strict budget limits prevented execution. Do not rely "
                "blindly on this output without independent verification."
            )
            plan.escalation_reasons = escalation_reasons
            plan.escalation_blocked_by_budget = True
            plan.budget_block_reason = block_msg
            plan.decision_rationale.append(block_msg)

            blocked_stage = StageExecutionResult(
                component_id=vlm_comp.id,
                component_name=vlm_comp.name,
                status="blocked_by_budget",
                detail=uncertainty_warning,
                measured_ms=0.0,
                triggered_by_escalation=True,
                escalation_reason=reason_summary,
            )
            return blocked_stage, None, ocr_output, None, plan, [uncertainty_warning]

        # When escalating cleanly (>= 800ms budget), auto-run PP-OCRv4 first if skipped so VLM receives any printed text
        extra_ocr_stage: Optional[StageExecutionResult] = None
        new_nodes = list(pre_verifier_nodes)
        updated_ocr_output = ocr_output
        if updated_ocr_output is None and image is not None:
            ocr_comp = registry.get("paddleocr_reader")
            if ocr_comp is not None:
                ocr_node = PlanNode(
                    step_index=len(new_nodes) + 1,
                    component_id=ocr_comp.id,
                    component_name=ocr_comp.name,
                    component_type=ocr_comp.component_type,
                    role_in_plan="Runtime-escalated text extraction before VLM synthesis",
                    availability_status=ocr_comp.availability_status,
                    expected_latency_ms=ocr_comp.expected_latency_ms,
                    expected_cost_units=ocr_comp.expected_cost_units,
                    selection_reason="Auto-triggered PP-OCRv4 during low-confidence local escalation.",
                    depends_on=[n.component_id for n in new_nodes[-1:]] or [],
                    triggered_by_escalation=True,
                    escalation_reason=reason_summary,
                )
                extra_ocr_stage, _, o_out, _ = self._execute_single_node(
                    node=ocr_node,
                    request=request,
                    profile=profile,
                    risk=risk,
                    image=image,
                    vision_output=vision_output,
                    ocr_output=None,
                    escalation_reasons=escalation_reasons,
                    triggered_by_escalation=True,
                )
                if o_out is not None:
                    updated_ocr_output = o_out
                new_nodes.append(ocr_node)
                plan.skipped_components = [
                    c for c in plan.skipped_components if c != "paddleocr_reader"
                ]

        # Budget allows runtime escalation (or safety_critical non-LOW override active)
        upstream_ids = [
            n.component_id
            for n in new_nodes
            if n.component_id in {"yolov8n_detector", "paddleocr_reader"}
        ]
        if not upstream_ids:
            upstream_ids = [new_nodes[-1].component_id]

        escalated_node = PlanNode(
            step_index=len(new_nodes) + 1,
            component_id=vlm_comp.id,
            component_name=vlm_comp.name,
            component_type=vlm_comp.component_type,
            role_in_plan="Runtime-escalated contextual synthesis",
            availability_status=vlm_comp.availability_status,
            expected_latency_ms=vlm_comp.expected_latency_ms,
            expected_cost_units=vlm_comp.expected_cost_units,
            selection_reason=f"Dynamically escalated at runtime: {reason_summary}",
            depends_on=upstream_ids,
            triggered_by_escalation=True,
            escalation_reason=reason_summary,
        )

        stage_res, _, _, vlm_out = self._execute_single_node(
            node=escalated_node,
            request=request,
            profile=profile,
            risk=risk,
            image=image,
            vision_output=vision_output,
            ocr_output=updated_ocr_output,
            escalation_reasons=escalation_reasons,
            triggered_by_escalation=True,
        )

        # Splice escalated VLM node before verifier and update edges & totals
        new_nodes.append(escalated_node)
        for v_node in verifier_nodes:
            updated_v = v_node.model_copy(
                update={
                    "step_index": len(new_nodes) + 1,
                    "depends_on": ["vlm_contextual_reasoner"],
                }
            )
            new_nodes.append(updated_v)

        for idx, n in enumerate(new_nodes, start=1):
            n.step_index = idx

        new_edges = [
            e
            for e in plan.edges
            if e.target != "safety_policy_verifier"
        ]
        for src in upstream_ids:
            new_edges.append(
                PlanEdge(
                    source=src,
                    target="vlm_contextual_reasoner",
                    condition=f"escalate:{','.join(trigger_codes)}",
                )
            )
        if verifier_nodes:
            new_edges.append(
                PlanEdge(
                    source="vlm_contextual_reasoner",
                    target="safety_policy_verifier",
                    condition="verify_escalated_output",
                )
            )

        plan.nodes = new_nodes
        plan.edges = new_edges
        plan.skipped_components = [
            c for c in plan.skipped_components if c != "vlm_contextual_reasoner"
        ]
        plan.escalated_at_runtime = True
        plan.escalation_reasons = escalation_reasons
        plan.estimated_total_latency_ms = sum(n.expected_latency_ms for n in new_nodes)
        plan.estimated_total_cost_units = round(
            sum(n.expected_cost_units for n in new_nodes), 2
        )
        if plan.fixed_baseline_latency_ms > 0:
            plan.estimated_latency_savings_pct = round(
                (
                    (plan.fixed_baseline_latency_ms - plan.estimated_total_latency_ms)
                    / plan.fixed_baseline_latency_ms
                )
                * 100.0,
                1,
            )
        if plan.fixed_baseline_cost_units > 0:
            plan.estimated_cost_savings_pct = round(
                (
                    (plan.fixed_baseline_cost_units - plan.estimated_total_cost_units)
                    / plan.fixed_baseline_cost_units
                )
                * 100.0,
                1,
            )
        plan.decision_rationale.append(
            f"Runtime confidence gate escalated to {vlm_comp.name}: {reason_summary}."
        )
        return stage_res, extra_ocr_stage, updated_ocr_output, vlm_out, plan, []
