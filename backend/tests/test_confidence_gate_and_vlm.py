"""Tests for the strict >=0.68 confidence gate and multimodal VLM escalation."""

from types import SimpleNamespace

import numpy as np
from PIL import Image

from app.adapters.vision import STRICT_LOCAL_CONFIDENCE, YoloDetectorAdapter
from app.adapters.vlm import VlmReasonerAdapter
from app.execution.engine import ExecutionEngine
from app.profiler.complexity import TaskProfiler
from app.registry.models import ModelRegistry
from app.risk.assessment import RiskAssessor
from app.routing.planner import AdaptiveRoutingPlanner
from app.schemas.task import (
    BudgetConstraints,
    BudgetTier,
    DetectedObject,
    EnvironmentType,
    ImageMetadata,
    Modality,
    TaskRequest,
    VisionOutput,
    VlmOutput,
)


def test_strict_confidence_gate_tags_verified_vs_uncertain() -> None:
    """Detections in 0.55..0.67 are flagged uncertain/needs_vlm_escalation; >=0.68 verified."""
    adapter = YoloDetectorAdapter(conf_threshold=0.55)

    class FakeTensor:
        def __init__(self, vals):
            self._vals = vals

        def __getitem__(self, idx):
            return (
                FakeTensor(self._vals[idx])
                if isinstance(self._vals[idx], (list, tuple))
                else self._vals[idx]
            )

        def __float__(self):
            return float(
                self._vals[0] if isinstance(self._vals, (list, tuple)) else self._vals
            )

        def __int__(self):
            return int(
                self._vals[0] if isinstance(self._vals, (list, tuple)) else self._vals
            )

        def tolist(self):
            return list(self._vals)

    fake_boxes = [
        SimpleNamespace(
            cls=FakeTensor([0]),
            conf=FakeTensor([0.58]),
            xyxy=FakeTensor([[20.0, 30.0, 220.0, 300.0]]),
        ),
        SimpleNamespace(
            cls=FakeTensor([1]),
            conf=FakeTensor([0.81]),
            xyxy=FakeTensor([[10.0, 10.0, 60.0, 60.0]]),
        ),
    ]
    fake_result = SimpleNamespace(
        names={0: "scissors", 1: "chair"},
        boxes=fake_boxes,
    )
    fake_model = SimpleNamespace(
        names={0: "scissors", 1: "chair"}, predict=lambda **_: [fake_result]
    )
    adapter._model = fake_model

    img = Image.fromarray(np.full((320, 320, 3), 180, dtype=np.uint8))
    out = adapter.detect(img)

    assert STRICT_LOCAL_CONFIDENCE == 0.78
    assert out.object_count == 2
    assert out.verified_count == 1
    assert out.uncertain_count == 1
    assert out.needs_vlm_escalation is True

    by_label = {d.label: d for d in out.detections}
    assert by_label["scissors"].uncertain is True
    assert by_label["scissors"].verified_local is False
    assert by_label["scissors"].needs_vlm_escalation is True
    assert by_label["chair"].verified_local is True
    assert by_label["chair"].uncertain is False


def test_offline_keyless_fallback_suppresses_uncertain_guess() -> None:
    """When offline/keyless and local objects are <0.68, never emit the uncertain guess."""
    vlm = VlmReasonerAdapter(gemini_api_key="", openrouter_api_key="")
    req = TaskRequest(
        task_description="Identify object held in front of camera",
        modality=Modality.IMAGE,
        environment=EnvironmentType.INDOOR,
        safety_critical=False,
    )
    profile = TaskProfiler().profile(req)
    risk = RiskAssessor().assess(req, profile)
    uncertain_vision = VisionOutput(
        detections=[
            DetectedObject(
                label="scissors",
                confidence=0.58,
                bbox=[10.0, 20.0, 200.0, 240.0],
                verified_local=False,
                uncertain=True,
                needs_vlm_escalation=True,
            )
        ],
        object_count=1,
        verified_count=0,
        uncertain_count=1,
        needs_vlm_escalation=True,
        inference_ms=22.0,
    )
    out = vlm.reason(
        request=req,
        profile=profile,
        risk=risk,
        image=Image.new("RGB", (240, 240), (190, 190, 190)),
        vision_output=uncertain_vision,
        ocr_output=None,
        escalation_reasons=["low_vision_confidence"],
    )
    assert out.provider_mode == "local_evidence_synthesizer"
    assert "scissors" not in out.assistive_response.lower()
    assert "object unclear at close range" in out.assistive_response.lower()
    assert "gemini_api_key" in out.assistive_response.lower()


def test_uncertain_detection_escalates_and_upgrades_label_with_remote_vlm(
    monkeypatch,
) -> None:
    """Uncertain 0.58 detection escalates to VLM when >=800ms budget and replaces false guess."""

    def fake_detect(self, image):
        return VisionOutput(
            detections=[
                DetectedObject(
                    label="scissors",
                    confidence=0.58,
                    bbox=[40.0, 40.0, 220.0, 260.0],
                    verified_local=False,
                    uncertain=True,
                    needs_vlm_escalation=True,
                )
            ],
            object_count=1,
            verified_count=0,
            uncertain_count=1,
            needs_vlm_escalation=True,
            inference_ms=25.0,
            image_width=image.width,
            image_height=image.height,
        )

    def fake_reason(
        self,
        request,
        profile,
        risk,
        image=None,
        vision_output=None,
        ocr_output=None,
        escalation_reasons=None,
    ):
        return VlmOutput(
            assistive_response="A black click pen is held directly ahead with clear path around it.",
            reasoning_summary="Gemini 2.5 Flash inspected frame and corrected uncertain YOLO candidate.",
            confidence=0.91,
            primary_objects=["black pen"],
            safety_warnings=[],
            evidence_sources=["raw_image_frame", "gemini_api"],
            provider_mode="gemini_api",
            inference_latency_ms=340.0,
        )

    monkeypatch.setattr(YoloDetectorAdapter, "detect", fake_detect)
    monkeypatch.setattr(VlmReasonerAdapter, "reason", fake_reason)

    req = TaskRequest(
        task_description="Identify handheld object",
        modality=Modality.VIDEO_FRAME,
        environment=EnvironmentType.INDOOR,
        safety_critical=False,
        budget_tier=BudgetTier.BALANCED,
        source="webcam",
        image_metadata=ImageMetadata(),
    )
    profile = TaskProfiler().profile(req)
    risk = RiskAssessor().assess(req, profile)
    registry = ModelRegistry()
    budget = BudgetConstraints(
        tier=BudgetTier.BALANCED,
        max_latency_ms=800,
        max_cost_units=5.0,
        overridden_by_user=False,
    )
    plan = AdaptiveRoutingPlanner(registry).plan(
        profile=profile,
        risk=risk,
        budget=budget,
        source="webcam",
    )

    bundle = ExecutionEngine().execute_plan(
        plan=plan,
        request=req,
        image=Image.new("RGB", (320, 240), (200, 200, 200)),
        profile=profile,
        risk=risk,
        budget=budget,
        registry=registry,
    )

    assert bundle.plan.escalated_at_runtime is True
    assert bundle.ocr_output is not None
    assert bundle.vlm_output is not None
    assert bundle.vlm_output.provider_mode == "gemini_api"
    assert bundle.vision_output is not None
    assert bundle.vision_output.detections[0].label == "black pen"
    assert bundle.vision_output.detections[0].verified_local is True
    assert bundle.vision_output.verified_count == 1
