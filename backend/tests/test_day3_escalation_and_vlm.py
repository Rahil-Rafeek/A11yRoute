"""Day 3 tests: VLM contextual reasoner, confidence-driven runtime escalation, budget blocking, and baseline comparison."""

import io
from pathlib import Path

import ultralytics
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFilter

from app.adapters.vlm import VlmReasonerAdapter
from app.main import create_app
from app.schemas.task import (
    BudgetTier,
    DetectedObject,
    EnvironmentType,
    Modality,
    RiskAssessment,
    RiskLevel,
    TaskCategory,
    TaskProfile,
    TaskRequest,
    VisionOutput,
)


def _blank_image_bytes(color: str = "#111827") -> bytes:
    img = Image.new("RGB", (640, 480), color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _low_contrast_text_bytes() -> bytes:
    img = Image.new("RGB", (420, 180), "#9ca3af")
    draw = ImageDraw.Draw(img)
    draw.text((25, 60), "blurry faint sign", fill="#7c828d")
    img = img.filter(ImageFilter.GaussianBlur(radius=3.5))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_high_confidence_fast_path_skips_vlm_and_saves_cost(tmp_path: Path) -> None:
    sample_bus = Path(ultralytics.__file__).parent / "assets" / "bus.jpg"
    app = create_app(db_path=str(tmp_path / "fast_path.db"))

    with TestClient(app) as client:
        with sample_bus.open("rb") as f:
            resp = client.post(
                "/api/v1/tasks/route-with-image",
                data={
                    "task_description": "Detect any bus or person obstacles ahead",
                    "modality": "image",
                    "environment": "outdoor",
                    "safety_critical": "false",
                    "budget_tier": "balanced",
                },
                files={"image": ("street_bus.jpg", f, "image/jpeg")},
            )

    assert resp.status_code == 200
    data = resp.json()

    assert data["plan"]["pathway_id"] == "fast_object_detection"
    assert data["plan"]["escalated_at_runtime"] is False
    assert data["plan"]["escalation_blocked_by_budget"] is False
    assert "vlm_contextual_reasoner" in data["plan"]["skipped_components"]
    assert data["vlm_output"] is None
    assert data["assistive_response"]

    stage_ids = [s["component_id"] for s in data["execution_stages"]]
    assert "yolov8n_detector" in stage_ids
    assert "vlm_contextual_reasoner" not in stage_ids

    comp = data["baseline_comparison"]
    assert comp is not None
    assert "vlm_contextual_reasoner" in comp["unnecessary_stages_avoided"]
    assert comp["cost_units_saved"] > 0
    assert comp["cost_savings_pct"] > 50.0


def test_low_vision_confidence_triggers_runtime_escalation(tmp_path: Path) -> None:
    blank_bytes = _blank_image_bytes()
    app = create_app(db_path=str(tmp_path / "escalate_vision.db"))

    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/tasks/route-with-image",
            data={
                "task_description": "Locate any chair or obstacle ahead",
                "modality": "image",
                "environment": "indoor",
                "safety_critical": "false",
                "budget_tier": "balanced",
            },
            files={"image": ("dark_frame.png", blank_bytes, "image/png")},
        )

    assert resp.status_code == 200
    data = resp.json()

    assert data["vision_output"] is not None
    assert data["vision_output"]["object_count"] == 0
    assert data["plan"]["escalated_at_runtime"] is True
    assert any("low_vision_confidence" in r for r in data["plan"]["escalation_reasons"])
    assert "vlm_contextual_reasoner" not in data["plan"]["skipped_components"]

    vlm_node = next(
        n for n in data["plan"]["nodes"] if n["component_id"] == "vlm_contextual_reasoner"
    )
    assert vlm_node["triggered_by_escalation"] is True
    assert vlm_node["escalation_reason"] is not None

    vlm_stage = next(
        s
        for s in data["execution_stages"]
        if s["component_id"] == "vlm_contextual_reasoner"
    )
    assert vlm_stage["status"] == "escalated_executed"
    assert vlm_stage["triggered_by_escalation"] is True
    assert data["vlm_output"] is not None
    assert data["vlm_output"]["provider_mode"] == "local_evidence_synthesizer"
    assert 0.0 < data["vlm_output"]["confidence"] < 0.99

    comp = data["baseline_comparison"]
    assert "vlm_contextual_reasoner" in comp["adaptive_escalated_stages"]


def test_low_ocr_confidence_triggers_runtime_escalation(tmp_path: Path) -> None:
    faint_bytes = _low_contrast_text_bytes()
    app = create_app(db_path=str(tmp_path / "escalate_ocr.db"))

    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/tasks/route-with-image",
            data={
                "task_description": "Read the label on this bottle",
                "modality": "image",
                "environment": "document",
                "safety_critical": "false",
                "budget_tier": "balanced",
            },
            files={"image": ("faint.png", faint_bytes, "image/png")},
        )

    assert resp.status_code == 200
    data = resp.json()

    assert data["ocr_output"] is not None
    assert data["plan"]["escalated_at_runtime"] is True
    assert any("low_ocr_confidence" in r for r in data["plan"]["escalation_reasons"])
    assert data["vlm_output"] is not None


def test_strict_low_budget_blocks_runtime_escalation_with_warning(tmp_path: Path) -> None:
    blank_bytes = _blank_image_bytes()
    app = create_app(db_path=str(tmp_path / "blocked.db"))

    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/tasks/route-with-image",
            data={
                "task_description": "Detect any obstacle or curb ahead",
                "modality": "image",
                "environment": "indoor",
                "safety_critical": "false",
                "budget_tier": "low",
            },
            files={"image": ("empty_low.png", blank_bytes, "image/png")},
        )

    assert resp.status_code == 200
    data = resp.json()

    assert data["plan"]["escalated_at_runtime"] is False
    assert data["plan"]["escalation_blocked_by_budget"] is True
    assert data["plan"]["budget_block_reason"] is not None
    assert data["vlm_output"] is None

    vlm_stage = next(
        s
        for s in data["execution_stages"]
        if s["component_id"] == "vlm_contextual_reasoner"
    )
    assert vlm_stage["status"] == "blocked_by_budget"
    assert any("do not rely blindly" in w.lower() for w in data["safety_warnings"])


def test_vlm_adapter_keyless_local_evidence_synthesizer() -> None:
    adapter = VlmReasonerAdapter(gemini_api_key="", openrouter_api_key="")
    req = TaskRequest(
        task_description="Locate obstacles ahead",
        modality=Modality.IMAGE,
        environment=EnvironmentType.INDOOR,
    )
    profile = TaskProfile(
        task_category=TaskCategory.OBJECT_NAVIGATION,
        complexity_score=0.25,
        complexity_level="low",
        required_capabilities=["task_triage", "object_detection"],
        routing_requirements=["spatial_object_detection"],
        factors=[],
    )
    risk = RiskAssessment(
        risk_score=0.15,
        risk_level=RiskLevel.LOW,
        requires_verification=False,
        uncertainty_flags=[],
        factors=[],
    )
    vision = VisionOutput(
        detections=[DetectedObject(label="chair", confidence=0.82, bbox=[10.0, 20.0, 120.0, 220.0])],
        object_count=1,
        inference_ms=42.0,
        device="cpu",
    )
    out = adapter.reason(request=req, profile=profile, risk=risk, vision_output=vision)
    assert out.provider_mode == "local_evidence_synthesizer"
    assert "chair" in out.assistive_response.lower()
    assert 0.5 < out.confidence < 0.95


def test_sqlite_persists_escalation_and_baseline_comparison(tmp_path: Path) -> None:
    db_file = tmp_path / "day3_persist.db"
    blank_bytes = _blank_image_bytes()

    app_one = create_app(db_path=str(db_file))
    with TestClient(app_one) as client_one:
        r = client_one.post(
            "/api/v1/tasks/route-with-image",
            data={
                "task_description": "Locate any obstacle ahead",
                "modality": "image",
                "environment": "indoor",
                "budget_tier": "balanced",
            },
            files={"image": ("blank.png", blank_bytes, "image/png")},
        )
        assert r.status_code == 200
        task_id = r.json()["task_id"]

    app_two = create_app(db_path=str(db_file))
    with TestClient(app_two) as client_two:
        hist = client_two.get("/api/v1/history").json()
        assert len(hist) == 1
        assert hist[0]["task_id"] == task_id
        assert hist[0]["plan"]["escalated_at_runtime"] is True
        assert hist[0]["vlm_output"] is not None
        assert hist[0]["baseline_comparison"] is not None

        metrics = client_two.get("/api/v1/metrics").json()
        assert metrics["total_escalations"] == 1
        assert metrics["total_budget_blocked_escalations"] == 0
