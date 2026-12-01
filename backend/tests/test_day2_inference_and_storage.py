"""Day 2 tests: real YOLOv8n inference, real OCR, image validation, missing input, and SQLite persistence."""

import io
from pathlib import Path

import ultralytics
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.main import create_app


def _make_text_image_bytes(lines: list[str], fmt: str = "PNG") -> bytes:
    img = Image.new("RGB", (640, 280), "white")
    draw = ImageDraw.Draw(img)
    y = 40
    for line in lines:
        draw.text((32, y), line, fill="black")
        y += 64
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def test_real_yolov8n_inference_via_image_upload(tmp_path: Path) -> None:
    sample_bus = Path(ultralytics.__file__).parent / "assets" / "bus.jpg"
    assert sample_bus.exists()

    app = create_app(db_path=str(tmp_path / "yolo.db"))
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
                files={"image": ("bus.jpg", f, "image/jpeg")},
            )
    assert resp.status_code == 200
    data = resp.json()

    assert data["has_image"] is True
    assert data["image_filename"] == "bus.jpg"
    assert data["plan"]["pathway_id"] == "fast_object_detection"
    assert data["vision_output"] is not None
    assert data["vision_output"]["object_count"] >= 2
    labels = {d["label"] for d in data["vision_output"]["detections"]}
    assert "bus" in labels or "person" in labels
    assert data["vision_output"]["inference_ms"] > 0.0
    assert data["actual_total_latency_ms"] > 0.0

    yolo_stage = next(
        s for s in data["execution_stages"] if s["component_id"] == "yolov8n_detector"
    )
    assert yolo_stage["status"] == "executed"
    assert yolo_stage["measured_ms"] == data["vision_output"]["inference_ms"]


def test_real_ocr_inference_on_generated_text_image(tmp_path: Path) -> None:
    img_bytes = _make_text_image_bytes(
        ["AMOXICILLIN 500MG", "TAKE 2 TABLETS DAILY", "EXP 12/2027"]
    )
    app = create_app(db_path=str(tmp_path / "ocr.db"))
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/tasks/route-with-image",
            data={
                "task_description": "Read the medicine bottle dosage instructions and expiry date",
                "modality": "image",
                "environment": "document",
                "safety_critical": "true",
                "budget_tier": "balanced",
            },
            files={"image": ("medicine_label.png", img_bytes, "image/png")},
        )
    assert resp.status_code == 200
    data = resp.json()

    assert data["has_image"] is True
    assert data["plan"]["pathway_id"] == "targeted_ocr_pipeline"
    assert data["ocr_output"] is not None
    assert data["ocr_output"]["line_count"] >= 2
    joined = data["ocr_output"]["full_text"].upper()
    assert "AMOXICILLIN" in joined or "TABLETS" in joined or "EXP" in joined
    assert data["ocr_output"]["inference_ms"] > 0.0

    ocr_stage = next(
        s for s in data["execution_stages"] if s["component_id"] == "paddleocr_reader"
    )
    assert ocr_stage["status"] == "executed"
    assert ocr_stage["output"]["line_count"] == data["ocr_output"]["line_count"]


def test_missing_image_graceful_handling_with_executable_vlm_fallback(tmp_path: Path) -> None:
    app = create_app(db_path=str(tmp_path / "missing.db"))
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/tasks/route-with-image",
            data={
                "task_description": "Explain if the crosswalk is safe and read the street sign",
                "modality": "image_text",
                "environment": "street_crossing",
                "safety_critical": "true",
                "budget_tier": "high",
            },
        )
    assert resp.status_code == 200
    data = resp.json()

    assert data["has_image"] is False
    assert data["vision_output"] is None
    assert data["ocr_output"] is None

    stages_by_id = {s["component_id"]: s for s in data["execution_stages"]}
    assert stages_by_id["yolov8n_detector"]["status"] == "missing_input"
    assert stages_by_id["paddleocr_reader"]["status"] == "missing_input"
    assert stages_by_id["vlm_contextual_reasoner"]["status"] == "executed"
    assert data["vlm_output"] is not None
    assert data["vlm_output"]["provider_mode"] == "local_evidence_synthesizer"
    assert data["vlm_output"]["confidence"] < 0.50


def test_invalid_image_upload_returns_422(tmp_path: Path) -> None:
    app = create_app(db_path=str(tmp_path / "invalid.db"))
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/tasks/route-with-image",
            data={"task_description": "Read text on this file"},
            files={"image": ("notes.txt", b"not an image", "text/plain")},
        )
    assert resp.status_code == 422


def test_sqlite_persistence_across_backend_restarts(tmp_path: Path) -> None:
    db_file = tmp_path / "persistent_a11yroute.db"
    img_bytes = _make_text_image_bytes(["EXIT DOOR AHEAD"])

    app_one = create_app(db_path=str(db_file))
    with TestClient(app_one) as client_one:
        post_resp = client_one.post(
            "/api/v1/tasks/route-with-image",
            data={
                "task_description": "Read the exit sign on the wall",
                "modality": "image",
                "environment": "document",
                "budget_tier": "balanced",
            },
            files={"image": ("exit.png", img_bytes, "image/png")},
        )
        assert post_resp.status_code == 200
        created_id = post_resp.json()["task_id"]

    # Simulate fresh FastAPI restart pointing to the exact same SQLite file
    app_two = create_app(db_path=str(db_file))
    with TestClient(app_two) as client_two:
        hist_resp = client_two.get("/api/v1/history")
        assert hist_resp.status_code == 200
        hist = hist_resp.json()
        assert len(hist) == 1
        assert hist[0]["task_id"] == created_id
        assert hist[0]["ocr_output"] is not None
        assert hist[0]["actual_total_latency_ms"] > 0.0

        metrics_resp = client_two.get("/api/v1/metrics")
        assert metrics_resp.status_code == 200
        metrics = metrics_resp.json()
        assert metrics["total_tasks_routed"] == 1
        assert metrics["total_images_processed"] == 1
        assert metrics["avg_actual_latency_ms"] > 0.0

