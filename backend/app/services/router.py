"""Universal salience & uncertainty gate for adaptive routing (Fast Local Exit vs Cloud VLM)."""

import asyncio
import concurrent.futures
import threading
from typing import List, Optional, Tuple

import app.execution.engine as _exec_module
from app.adapters.vision import describe_spatial_direction, detection_priority_score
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
from app.services.detector import (
    ASSISTIVE_VOCABULARY,
    FOREGROUND_CLASSES,
    NAVIGATION_CLASSES,
    STRICT_LOCAL_CONFIDENCE,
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
    # Live webcam & full-budget scans evaluate every >=0.25 candidate strictly;
    # legacy compact balanced API calls (source!="webcam", budget<1500ms) only ignore <0.35 non-vocabulary COCO noise when verified navigation obstacles already exist.
    is_live_or_high_budget = (
        request.source == "webcam"
        or (budget is not None and budget.max_latency_ms >= 1500)
    )
    vocab_set = set(ASSISTIVE_VOCABULARY)
    verified_nav = [
        d
        for d in detections
        if d.label in NAVIGATION_CLASSES
        and d.confidence >= STRICT_LOCAL_CONFIDENCE
        and getattr(d, "verified_local", False)
    ]
    if is_live_or_high_budget or not verified_nav:
        unverified = [
            d for d in detections if not getattr(d, "verified_local", False)
        ]
    else:
        unverified = [
            d
            for d in detections
            if not getattr(d, "verified_local", False)
            and (
                d.label in FOREGROUND_CLASSES
                or (d.label in vocab_set and d.confidence >= 0.35)
                or d.confidence >= 0.38
            )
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
    if is_live_or_high_budget:
        if has_person and len(detections) > 1:
            codes.append("person_with_object_salience")
            reasons.append(
                "person_object_interaction: person detected alongside another object — escalating to VLM for held/nearby item identification"
            )
    else:
        non_person_non_vehicle = [
            d
            for d in detections
            if d.label != "person"
            and d.label not in {"car", "bus", "truck", "motorcycle", "bicycle", "traffic light", "stop sign"}
            and (d.label in vocab_set or d.confidence >= 0.38)
        ]
        if has_person and non_person_non_vehicle:
            codes.append("person_with_object_salience")
            reasons.append(
                "person_object_interaction: person detected alongside foreground item — escalating to VLM"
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


OFFLINE_NAV_CONFIDENCE_FLOOR = 0.38
OFFLINE_OBJECT_CONFIDENCE_FLOOR = 0.42
_PROXIMITY_CLOSE_AREA_RATIO = 0.24
_PROXIMITY_CLOSE_HEIGHT_RATIO = 0.62
_PROXIMITY_NEARBY_AREA_RATIO = 0.08
_PROXIMITY_NEARBY_HEIGHT_RATIO = 0.34


def _estimate_proximity_phrase(bbox: List[float], img_w: int, img_h: int) -> str:
    """Estimate coarse proximity from normalized bounding-box coverage."""
    if len(bbox) < 4 or img_w <= 0 or img_h <= 0:
        return ""
    bw = max(0.0, float(bbox[2]) - float(bbox[0]))
    bh = max(0.0, float(bbox[3]) - float(bbox[1]))
    area_ratio = (bw * bh) / float(img_w * img_h)
    height_ratio = bh / float(img_h)
    if area_ratio >= _PROXIMITY_CLOSE_AREA_RATIO or height_ratio >= _PROXIMITY_CLOSE_HEIGHT_RATIO:
        return "at close range"
    if area_ratio >= _PROXIMITY_NEARBY_AREA_RATIO or height_ratio >= _PROXIMITY_NEARBY_HEIGHT_RATIO:
        return "nearby"
    return ""


def _calibrate_offline_vision_output(
    vision_output: Optional[VisionOutput],
) -> Optional[VisionOutput]:
    """Calibrate local COCO detections for reliable offline obstacle guidance.

    In offline mode, Cloud VLM verification is unavailable, so high-signal local
    COCO obstacles (>= 0.38 for navigation classes, >= 0.42 for general objects)
    are promoted to verified_local=True and prioritized by hazard + proximity,
    while sub-threshold background noise (< 0.38) is suppressed.
    """
    if vision_output is None or not vision_output.detections:
        return vision_output

    img_w = vision_output.image_width or 640
    img_h = vision_output.image_height or 480

    reliable = [
        d
        for d in vision_output.detections
        if (d.label in NAVIGATION_CLASSES and d.confidence >= OFFLINE_NAV_CONFIDENCE_FLOOR)
        or d.confidence >= OFFLINE_OBJECT_CONFIDENCE_FLOOR
    ]
    reliable.sort(
        key=detection_priority_score,
        reverse=True,
    )
    calibrated = [
        d.model_copy(
            update={
                "verified_local": True,
                "uncertain": False,
                "needs_vlm_escalation": False,
            }
        )
        for d in reliable
    ]
    return vision_output.model_copy(
        update={
            "detections": calibrated,
            "object_count": len(calibrated),
            "verified_count": len(calibrated),
            "uncertain_count": 0,
            "needs_vlm_escalation": False,
        }
    )


def _format_offline_obstacle(d, img_w: int, img_h: int) -> str:
    """Format an offline detection with proximity and directional bearing."""
    bearing = describe_spatial_direction(d.bbox, img_w)
    prox = _estimate_proximity_phrase(d.bbox, img_w, img_h)
    if prox:
        return f"{d.label} {prox} {bearing}"
    return f"{d.label} {bearing}"


def _build_offline_failover_message(
    vision_output: Optional[VisionOutput],
    ocr_output: Optional[OcrOutput],
) -> str:
    """Build clear, natural offline-only spoken guidance from calibrated local vision & OCR."""
    parts: List[str] = []
    if vision_output is not None and vision_output.detections:
        img_w = vision_output.image_width or 640
        img_h = vision_output.image_height or 480
        verified = [d for d in vision_output.detections if d.verified_local]
        if verified:
            obstacle_phrases: List[str] = []
            seen_keys: set[Tuple[str, str]] = set()
            for det in verified:
                bearing = describe_spatial_direction(det.bbox, img_w)
                key = (det.label.lower(), bearing)
                if key in seen_keys:
                    continue
                seen_keys.add(key)
                phrase = _format_offline_obstacle(det, img_w, img_h)
                if not obstacle_phrases:
                    phrase = phrase[0].upper() + phrase[1:]
                obstacle_phrases.append(phrase)
                if len(obstacle_phrases) >= 2:
                    break
            joined = "; ".join(obstacle_phrases)
            if verified[0].label in NAVIGATION_CLASSES and _estimate_proximity_phrase(verified[0].bbox, img_w, img_h) == "at close range":
                parts.append(f"Caution: {joined}")
            else:
                parts.append(joined)
        elif vision_output.uncertain_count > 0:
            parts.append("Possible obstacle ahead, proceed slowly")

    if ocr_output is not None and ocr_output.line_count > 0:
        snippets = [line.text.strip() for line in ocr_output.lines[:3] if line.text.strip()]
        if snippets:
            parts.append(f"text reads {' '.join(snippets)}")

    if parts:
        return f"Offline vision: {'. '.join(parts)}."
    return "Offline vision: Path clear ahead. No obstacles detected."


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
    """Thread-local budget injection plus concurrent OCR+VLM escalation, offline failover, and spatial fusion."""
    effective_plan = plan
    deferred_ocr_node: Optional[PlanNode] = None
    is_offline = bool(getattr(request, "offline_mode", False))
    has_upfront_vlm = any(
        n.component_id == "vlm_contextual_reasoner" for n in plan.nodes
    )
    if is_offline and has_upfront_vlm:
        effective_plan = effective_plan.model_copy(
            update={
                "nodes": [
                    n for n in effective_plan.nodes if n.component_id != "vlm_contextual_reasoner"
                ],
                "skipped_components": list(
                    dict.fromkeys([*effective_plan.skipped_components, "vlm_contextual_reasoner"])
                ),
            }
        )
        has_upfront_vlm = False

    if request.source == "webcam" and not has_upfront_vlm and image is not None:
        ocr_nodes = [n for n in effective_plan.nodes if n.component_id == "paddleocr_reader"]
        has_yolo = any(n.component_id == "yolov8n_detector" for n in effective_plan.nodes)
        if ocr_nodes and has_yolo:
            deferred_ocr_node = ocr_nodes[0]
            effective_plan = effective_plan.model_copy(
                update={
                    "nodes": [
                        n for n in effective_plan.nodes if n.component_id != "paddleocr_reader"
                    ],
                }
            )

    prev_budget = getattr(_exec_tls, "current_budget", None)
    _exec_tls.current_budget = budget
    try:
        bundle = _orig_execute_plan(
            self,
            request=request,
            profile=profile,
            plan=effective_plan,
            risk=risk,
            budget=budget,
            registry=registry,
            image=image,
        )
    finally:
        _exec_tls.current_budget = prev_budget

    # If Fast Local Exit skipped escalation cleanly, execute deferred webcam OCR so readable signs still surface
    if (
        deferred_ocr_node is not None
        and bundle.ocr_output is None
        and image is not None
    ):
        ocr_res, _, o_out, _ = self._execute_single_node(
            node=deferred_ocr_node,
            request=request,
            profile=profile,
            risk=risk,
            image=image,
            vision_output=bundle.vision_output,
            ocr_output=None,
            escalation_reasons=[],
            triggered_by_escalation=False,
        )
        bundle.ocr_output = o_out
        bundle.stages.insert(-1 if bundle.stages else 0, ocr_res)
        bundle.plan.nodes.insert(-1 if bundle.plan.nodes else 0, deferred_ocr_node)

    # Guarantee calibrated local obstacles + offline failover guidance when offline_mode is active
    if is_offline:
        bundle.vision_output = _calibrate_offline_vision_output(bundle.vision_output)
        offline_msg = _build_offline_failover_message(bundle.vision_output, bundle.ocr_output)
        offline_objects = (
            [d.label for d in bundle.vision_output.detections[:3]]
            if bundle.vision_output is not None
            else []
        )
        if bundle.vlm_output is None or bundle.vlm_output.provider_mode == "local_offline_fallback":
            bundle.vlm_output = VlmOutput(
                assistive_response=offline_msg,
                reasoning_summary="Node 3: OFFLINE FALLBACK — calibrated local obstacle vision + PP-OCRv4.",
                confidence=0.82 if offline_objects else 0.75,
                primary_objects=offline_objects,
                safety_warnings=(
                    [f"Offline obstacle: {offline_objects[0]}"]
                    if offline_objects
                    else []
                ),
                evidence_sources=["yolov8n_detector", "paddleocr_reader", "local_offline_fallback"],
                provider_mode="local_offline_fallback",
                inference_latency_ms=0.0,
            )
        if not any(s.component_id == "vlm_contextual_reasoner" for s in bundle.stages):
            bundle.stages.insert(
                -1 if bundle.stages else 0,
                StageExecutionResult(
                    component_id="vlm_contextual_reasoner",
                    component_name="Node 3: OFFLINE FALLBACK",
                    status="skipped_offline",
                    detail="Node 3: OFFLINE FALLBACK — Cloud VLM skipped; calibrated local vision + PP-OCRv4 active.",
                    measured_ms=0.0,
                    triggered_by_escalation=False,
                ),
            )

    # Fuse Cloud VLM semantic identity with YOLO's spatial bbox/bearing when unverified candidates existed
    if (
        bundle.vlm_output is not None
        and bundle.vlm_output.provider_mode != "local_evidence_synthesizer"
        and bundle.vision_output is not None
        and bundle.vlm_output.primary_objects
    ):
        unverified = [d for d in bundle.vision_output.detections if not d.verified_local]
        anchor = unverified[0] if unverified else (
            bundle.vision_output.detections[0] if bundle.vision_output.detections else None
        )
        if anchor is not None:
            bearing = describe_spatial_direction(
                anchor.bbox, bundle.vision_output.image_width
            )
            primary_name = bundle.vlm_output.primary_objects[0]
            bundle.vlm_output.reasoning_summary = (
                f"{bundle.vlm_output.reasoning_summary} "
                f"[Spatial fusion: '{primary_name}' located {bearing}]"
            ).strip()
            # Replace uncertain foreground/misclassified label with verified VLM object identity
            updated_dets = []
            replaced = False
            for det in bundle.vision_output.detections:
                if not det.verified_local and not replaced:
                    replaced = True
                    updated_dets.append(
                        det.model_copy(
                            update={
                                "label": primary_name,
                                "confidence": round(
                                    max(det.confidence, bundle.vlm_output.confidence), 4
                                ),
                                "verified_local": True,
                                "uncertain": False,
                                "needs_vlm_escalation": False,
                            }
                        )
                    )
                elif det.verified_local:
                    updated_dets.append(det)
            if updated_dets:
                bundle.vision_output = bundle.vision_output.model_copy(
                    update={
                        "detections": updated_dets,
                        "object_count": len(updated_dets),
                        "verified_count": len(updated_dets),
                        "uncertain_count": 0,
                        "needs_vlm_escalation": False,
                    }
                )

    return bundle


async def _gather_ocr_and_vlm(ocr_fn, vlm_fn):
    """Execute synchronous PP-OCRv4 and Cloud VLM concurrently via asyncio.to_thread."""
    return await asyncio.gather(
        asyncio.to_thread(ocr_fn),
        asyncio.to_thread(vlm_fn),
    )


def _run_ocr_and_vlm_concurrently(ocr_fn, vlm_fn):
    """Bridge asyncio.gather into synchronous ExecutionEngine cleanly across any caller context."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(_gather_ocr_and_vlm(ocr_fn, vlm_fn))

    # Inside an active event loop thread, isolate asyncio.run in a worker thread cleanly
    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(lambda: asyncio.run(_gather_ocr_and_vlm(ocr_fn, vlm_fn))).result()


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
    """Never block Node 3 VLM when max_latency_ms >= 800, and run OCR + VLM concurrently."""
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

    vlm_comp = registry.get("vlm_contextual_reasoner")
    ocr_comp = registry.get("paddleocr_reader")

    # Offline Failover Simulator: skip Cloud VLM completely and resolve via local YOLOWorld + PP-OCRv4
    if getattr(request, "offline_mode", False):
        reason_summary = "; ".join(escalation_reasons)
        new_nodes = list(pre_verifier_nodes)
        extra_ocr_stage: Optional[StageExecutionResult] = None
        updated_ocr_output = ocr_output
        if updated_ocr_output is None and image is not None and ocr_comp is not None:
            ocr_node = PlanNode(
                step_index=len(new_nodes) + 1,
                component_id=ocr_comp.id,
                component_name=ocr_comp.name,
                component_type=ocr_comp.component_type,
                role_in_plan="Offline failover local text extraction",
                availability_status=ocr_comp.availability_status,
                expected_latency_ms=ocr_comp.expected_latency_ms,
                expected_cost_units=ocr_comp.expected_cost_units,
                selection_reason="Offline failover executed PP-OCRv4 locally without Cloud VLM.",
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

        calibrated_offline_vision = _calibrate_offline_vision_output(vision_output)
        offline_text = _build_offline_failover_message(
            calibrated_offline_vision, updated_ocr_output
        )
        offline_objects = (
            [d.label for d in calibrated_offline_vision.detections[:3]]
            if calibrated_offline_vision is not None
            else []
        )
        offline_vlm = VlmOutput(
            assistive_response=offline_text,
            reasoning_summary="Node 3: OFFLINE FALLBACK — Cloud VLM bypassed; calibrated local vision + PP-OCRv4 active.",
            confidence=0.82 if offline_objects else 0.72,
            primary_objects=offline_objects,
            safety_warnings=(
                [f"Offline obstacle: {offline_objects[0]}"]
                if offline_objects
                else []
            ),
            evidence_sources=["yolov8n_detector", "paddleocr_reader", "local_offline_fallback"],
            provider_mode="local_offline_fallback",
            inference_latency_ms=0.0,
        )
        offline_stage = StageExecutionResult(
            component_id=vlm_comp.id if vlm_comp else "vlm_contextual_reasoner",
            component_name="Node 3: OFFLINE FALLBACK",
            status="skipped_offline",
            detail="Node 3: OFFLINE FALLBACK — Cloud offline; local YOLOWorld + PP-OCRv4 resolved scene.",
            measured_ms=0.0,
            triggered_by_escalation=True,
            escalation_reason=reason_summary,
        )
        for v_node in verifier_nodes:
            new_nodes.append(v_node)
        for idx, n in enumerate(new_nodes, start=1):
            n.step_index = idx
        plan.nodes = new_nodes
        plan.escalation_reasons = escalation_reasons
        plan.decision_rationale.append(
            "Connectivity set to Offline: Cloud VLM skipped (Node 3: OFFLINE FALLBACK); local vision + PP-OCRv4 active."
        )
        return offline_stage, extra_ocr_stage, updated_ocr_output, offline_vlm, plan, []

    used_cost = sum(n.expected_cost_units for n in pre_verifier_nodes)
    elapsed_ms = sum(r.measured_ms for r in executed_results)

    strict_low_budget = (
        effective_budget.tier == BudgetTier.LOW or effective_budget.max_latency_ms < 800
    )
    explicit_cap_exhausted = (
        effective_budget.overridden_by_user
        and not request.safety_critical
        and vlm_comp is not None
        and (
            used_cost + vlm_comp.expected_cost_units > effective_budget.max_cost_units
            or elapsed_ms + vlm_comp.expected_latency_ms > effective_budget.max_latency_ms
        )
    )

    # Parallelize PP-OCRv4 and Cloud VLM whenever both need to execute during runtime escalation
    if (
        not strict_low_budget
        and not explicit_cap_exhausted
        and ocr_output is None
        and image is not None
        and ocr_comp is not None
        and vlm_comp is not None
    ):
        reason_summary = "; ".join(escalation_reasons)
        new_nodes = list(pre_verifier_nodes)
        ocr_node = PlanNode(
            step_index=len(new_nodes) + 1,
            component_id=ocr_comp.id,
            component_name=ocr_comp.name,
            component_type=ocr_comp.component_type,
            role_in_plan="Concurrent runtime-escalated text extraction",
            availability_status=ocr_comp.availability_status,
            expected_latency_ms=ocr_comp.expected_latency_ms,
            expected_cost_units=ocr_comp.expected_cost_units,
            selection_reason="Auto-triggered PP-OCRv4 in parallel with Cloud VLM during runtime escalation.",
            depends_on=[n.component_id for n in new_nodes[-1:]] or [],
            triggered_by_escalation=True,
            escalation_reason=reason_summary,
        )
        new_nodes.append(ocr_node)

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
            role_in_plan="Concurrent runtime-escalated contextual synthesis",
            availability_status=vlm_comp.availability_status,
            expected_latency_ms=vlm_comp.expected_latency_ms,
            expected_cost_units=vlm_comp.expected_cost_units,
            selection_reason=f"Dynamically escalated in parallel: {reason_summary}",
            depends_on=upstream_ids,
            triggered_by_escalation=True,
            escalation_reason=reason_summary,
        )

        def run_ocr_node():
            return self._execute_single_node(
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

        def run_vlm_node():
            return self._execute_single_node(
                node=escalated_node,
                request=request,
                profile=profile,
                risk=risk,
                image=image,
                vision_output=vision_output,
                ocr_output=None,
                escalation_reasons=escalation_reasons,
                triggered_by_escalation=True,
            )

        ocr_tuple, vlm_tuple = _run_ocr_and_vlm_concurrently(run_ocr_node, run_vlm_node)
        extra_ocr_stage, _, updated_ocr_output, _ = ocr_tuple
        stage_res, _, _, vlm_out = vlm_tuple

        # If keyless local fallback ran while OCR found readable lines, merge OCR lines instantaneously
        if (
            vlm_out is not None
            and vlm_out.provider_mode == "local_evidence_synthesizer"
            and updated_ocr_output is not None
            and updated_ocr_output.line_count > 0
        ):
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
            c
            for c in plan.skipped_components
            if c not in {"vlm_contextual_reasoner", "paddleocr_reader"}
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
            f"Runtime confidence gate escalated to PP-OCRv4 + {vlm_comp.name} concurrently: {reason_summary}."
        )
        return stage_res, extra_ocr_stage, updated_ocr_output, vlm_out, plan, []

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
