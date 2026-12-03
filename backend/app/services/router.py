"""Universal salience & uncertainty gate for adaptive routing (Fast Local Exit vs Cloud VLM)."""

import threading
from typing import List, Optional, Tuple

import app.execution.engine as _exec_module
from app.adapters.vision import describe_spatial_direction
from app.execution.engine import (
    HIGH_RISK_ESCALATION_THRESHOLD,
    OCR_CONFIDENCE_THRESHOLD,
    ExecutionBundle,
    ExecutionEngine,
)
from app.orchestrator.engine import OrchestrationEngine
from app.routing.planner import AdaptiveRoutingPlanner
from app.schemas.task import (
    BudgetConstraints,
    BudgetTier,
    ExecutionPlan,
    OcrOutput,
    RiskAssessment,
    TaskCategory,
    TaskProfile,
    TaskRequest,
    VisionOutput,
    VlmOutput,
)
from app.services.detector import (
    NAVIGATION_CLASSES,
    STRICT_LOCAL_CONFIDENCE,
    sanitize_unverified_display_label,
)

_exec_tls = threading.local()
_orig_execute_plan = ExecutionEngine.execute_plan
_orig_handle_runtime_escalation = ExecutionEngine._handle_runtime_escalation


def _can_take_fast_local_exit(
    request: TaskRequest,
    vision_output: Optional[VisionOutput],
    ocr_output: Optional[OcrOutput],
    budget: Optional[BudgetConstraints],
) -> Tuple[bool, List[str], List[str]]:
    """Evaluate all 4 mandatory Fast Local Exit invariants cleanly.

    Fast Local Exit is permitted IF AND ONLY IF all hold:
    1. At least one Tier-A NAVIGATION_CLASSES obstacle has conf >= 0.78 (verified_local).
    2. ZERO unverified candidates (verified_local == False) anywhere in the frame.
    3. If 'person' is detected, 'person' is the ONLY object in the frame.
    4. Request is not high-detail / Snap Frame Now / System Image Upload (budget_ms >= 1500).
    """
    reasons: List[str] = []
    codes: List[str] = []

    if budget is not None:
        is_manual_snap_or_upload = (
            budget.max_latency_ms >= 3000
            or (request.source == "static" and budget.max_latency_ms >= 1500)
        )
        if is_manual_snap_or_upload:
            codes.append("full_verification_budget")
            reasons.append(
                f"full_verification_budget: max_latency_ms={budget.max_latency_ms} triggers full Cloud VLM verification"
            )
            return False, reasons, codes

    if vision_output is None:
        return True, reasons, codes

    detections = vision_output.detections
    verified_nav = [
        d
        for d in detections
        if d.label in NAVIGATION_CLASSES
        and d.confidence >= STRICT_LOCAL_CONFIDENCE
        and getattr(d, "verified_local", False)
    ]
    unverified = [
        d for d in detections if not getattr(d, "verified_local", False)
    ]

    if not verified_nav:
        codes.append("no_verified_navigation_obstacle")
        reasons.append(
            f"low_vision_confidence: 0 Tier-A navigation obstacles >= {STRICT_LOCAL_CONFIDENCE:.2f}"
        )

    if unverified:
        labels_preview = ", ".join(f"{d.label}({d.confidence:.2f})" for d in unverified[:3])
        codes.append("unverified_foreground_candidate")
        reasons.append(
            f"foreground_uncertainty: {len(unverified)} unverified candidate(s) [{labels_preview}] require Cloud VLM"
        )

    has_person = any(d.label == "person" for d in detections)
    if has_person and len(detections) > 1:
        codes.append("person_with_object_salience")
        reasons.append(
            "person_object_interaction: person detected alongside another object — escalating to VLM for held/nearby item identification"
        )

    return len(codes) == 0, reasons, codes


def _salience_evaluate_escalation_rules(
    self: ExecutionEngine,
    request: TaskRequest,
    profile: TaskProfile,
    risk: RiskAssessment,
    vision_output: Optional[VisionOutput],
    ocr_output: Optional[OcrOutput],
) -> Tuple[List[str], List[str]]:
    """Universal uncertainty & foreground salience gate replacing narrow fast-exit checks."""
    reasons: List[str] = []
    codes: List[str] = []
    budget: Optional[BudgetConstraints] = getattr(_exec_tls, "current_budget", None)

    wants_vision = (
        "object_detection" in profile.required_capabilities
        or profile.task_category
        in {
            TaskCategory.OBJECT_NAVIGATION,
            TaskCategory.SCENE_REASONING,
            TaskCategory.MULTIMODAL_ASSIST,
        }
    )

    if wants_vision or (budget is not None and budget.max_latency_ms >= 1500 and vision_output is not None):
        is_webcam = request.source == "webcam"
        has_webcam_text = (
            ocr_output is not None
            and ocr_output.line_count > 0
            and (ocr_output.avg_confidence or 0.0) >= 0.72
        )
        fast_exit_ok, exit_reasons, exit_codes = _can_take_fast_local_exit(
            request=request,
            vision_output=vision_output,
            ocr_output=ocr_output,
            budget=budget,
        )
        if not fast_exit_ok:
            if not (
                is_webcam
                and has_webcam_text
                and exit_codes == ["no_verified_navigation_obstacle"]
            ):
                codes.extend(exit_codes)
                reasons.extend(exit_reasons)

    # Readable or uncertain OCR text triggers VLM contextual reading when allowed
    wants_ocr = (
        "text_extraction" in profile.required_capabilities
        or profile.task_category
        in {TaskCategory.DOCUMENT_READING, TaskCategory.MULTIMODAL_ASSIST}
    )
    if ocr_output is not None:
        if wants_ocr and ocr_output.line_count == 0:
            has_verified_nav = (
                vision_output is not None
                and vision_output.verified_count > 0
                and vision_output.uncertain_count == 0
            )
            if not (request.source == "webcam" and has_verified_nav):
                codes.append("low_ocr_confidence")
                reasons.append("low_ocr_confidence: PP-OCR extracted 0 readable text lines")
        elif ocr_output.line_count > 0:
            avg_c = ocr_output.avg_confidence or 0.0
            if wants_ocr and avg_c < OCR_CONFIDENCE_THRESHOLD:
                codes.append("low_ocr_confidence")
                reasons.append(
                    f"low_ocr_confidence: avg OCR confidence {avg_c:.2f} < {OCR_CONFIDENCE_THRESHOLD:.2f}"
                )
            elif len(ocr_output.full_text.strip()) >= 3 and "full_verification_budget" not in codes:
                codes.append("ocr_vlm_interpretation")
                reasons.append(
                    f"ocr_vlm_interpretation: PP-OCR extracted {ocr_output.line_count} readable line(s)"
                )

    if request.image_metadata and (
        request.image_metadata.low_light or request.image_metadata.motion_blur
    ):
        codes.append("unclear_scene_conditions")
        reasons.append(
            "unclear_scene_conditions: low_light/motion_blur requires multimodal VLM verification"
        )

    if risk.risk_score >= HIGH_RISK_ESCALATION_THRESHOLD:
        codes.append("high_risk_verification")
        reasons.append(
            f"high_risk_verification: risk_score {risk.risk_score:.2f} >= {HIGH_RISK_ESCALATION_THRESHOLD:.2f}"
        )

    return reasons, codes


def _salience_execute_plan(
    self: ExecutionEngine,
    request: TaskRequest,
    profile: TaskProfile,
    plan: ExecutionPlan,
    risk: Optional[RiskAssessment] = None,
    budget: Optional[BudgetConstraints] = None,
    registry=None,
    image=None,
) -> ExecutionBundle:
    """Thread-local budget injection plus VLM/3D-bearing spatial fusion."""
    prev_budget = getattr(_exec_tls, "current_budget", None)
    _exec_tls.current_budget = budget
    try:
        bundle = _orig_execute_plan(
            self,
            request=request,
            profile=profile,
            plan=plan,
            risk=risk,
            budget=budget,
            registry=registry,
            image=image,
        )
    finally:
        _exec_tls.current_budget = prev_budget

    # Fuse Cloud VLM semantic identity with YOLO boxes, keeping ALL conf>=0.25 detections visible
    if bundle.vision_output is not None and bundle.vision_output.detections:
        vlm_is_remote = (
            bundle.vlm_output is not None
            and bundle.vlm_output.provider_mode != "local_evidence_synthesizer"
        )
        vlm_objects = (
            list(bundle.vlm_output.primary_objects)
            if (bundle.vlm_output is not None and vlm_is_remote)
            else []
        )
        if vlm_is_remote and vlm_objects:
            unverified = [d for d in bundle.vision_output.detections if not d.verified_local]
            anchor = unverified[0] if unverified else bundle.vision_output.detections[0]
            bearing = describe_spatial_direction(
                anchor.bbox, bundle.vision_output.image_width
            )
            bundle.vlm_output.reasoning_summary = (
                f"{bundle.vlm_output.reasoning_summary} "
                f"[Spatial fusion: '{vlm_objects[0]}' located {bearing}]"
            ).strip()

        updated_dets = []
        vlm_idx = 0
        for det in bundle.vision_output.detections:
            if det.verified_local:
                updated_dets.append(det)
            elif vlm_is_remote and vlm_idx < len(vlm_objects):
                vlm_label = vlm_objects[vlm_idx]
                vlm_idx += 1
                updated_dets.append(
                    det.model_copy(
                        update={
                            "label": vlm_label,
                            "confidence": round(
                                max(det.confidence, bundle.vlm_output.confidence), 4
                            ),
                            "verified_local": True,
                            "uncertain": False,
                            "needs_vlm_escalation": False,
                        }
                    )
                )
            else:
                updated_dets.append(
                    det.model_copy(
                        update={
                            "label": sanitize_unverified_display_label(
                                det.label, verified_local=False
                            )
                        }
                    )
                )

        verified_count = sum(1 for d in updated_dets if d.verified_local)
        uncertain_count = sum(1 for d in updated_dets if not d.verified_local)
        bundle.vision_output = bundle.vision_output.model_copy(
            update={
                "detections": updated_dets,
                "object_count": len(updated_dets),
                "verified_count": verified_count,
                "uncertain_count": uncertain_count,
                "needs_vlm_escalation": uncertain_count > 0 or verified_count == 0,
            }
        )

    return bundle


def _non_blocking_runtime_escalation(
    self: ExecutionEngine,
    plan: ExecutionPlan,
    executed_results,
    pre_verifier_nodes,
    verifier_nodes,
    request: TaskRequest,
    profile: TaskProfile,
    risk: RiskAssessment,
    budget: BudgetConstraints,
    registry,
    image,
    vision_output: Optional[VisionOutput],
    ocr_output: Optional[OcrOutput],
    escalation_reasons: List[str],
    trigger_codes: List[str],
):
    """Never block Node 3 VLM with Battery Saver cap whenever max_latency_ms >= 800."""
    effective_budget = budget
    if budget.max_latency_ms >= 800:
        effective_budget = budget.model_copy(
            update={
                "tier": BudgetTier.HIGH if budget.tier == BudgetTier.LOW else budget.tier,
                "overridden_by_user": False,
                "max_latency_ms": max(budget.max_latency_ms, 2500),
                "max_cost_units": max(budget.max_cost_units, 12.0),
            }
        )
    elif budget.max_latency_ms > 300 and budget.tier != BudgetTier.LOW:
        effective_budget = budget.model_copy(
            update={
                "overridden_by_user": False,
                "max_latency_ms": max(budget.max_latency_ms, 2500),
                "max_cost_units": max(budget.max_cost_units, 12.0),
            }
        )

    return _orig_handle_runtime_escalation(
        self,
        plan=plan,
        executed_results=executed_results,
        pre_verifier_nodes=pre_verifier_nodes,
        verifier_nodes=verifier_nodes,
        request=request,
        profile=profile,
        risk=risk,
        budget=effective_budget,
        registry=registry,
        image=image,
        vision_output=vision_output,
        ocr_output=ocr_output,
        escalation_reasons=escalation_reasons,
        trigger_codes=trigger_codes,
    )


_exec_module.VISION_CONFIDENCE_THRESHOLD = STRICT_LOCAL_CONFIDENCE
ExecutionEngine._evaluate_escalation_rules = _salience_evaluate_escalation_rules  # type: ignore[method-assign]
ExecutionEngine._handle_runtime_escalation = _non_blocking_runtime_escalation  # type: ignore[method-assign]
ExecutionEngine.execute_plan = _salience_execute_plan  # type: ignore[method-assign]

__all__ = [
    "AdaptiveRoutingPlanner",
    "ExecutionEngine",
    "OrchestrationEngine",
    "_can_take_fast_local_exit",
]
