"""FastAPI integration tests for health, routing, registry, history, metrics, and errors."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app


def test_health_and_registry_endpoints(tmp_path: Path) -> None:
    app = create_app(db_path=str(tmp_path / "test.db"))
    with TestClient(app) as client:
        health_resp = client.get("/health")
        assert health_resp.status_code == 200
        health_data = health_resp.json()
        assert health_data["status"] == "healthy"
        assert health_data["app_name"] == "A11yRoute"
        assert health_data["executable_components"] == 4
        assert health_data["configured_components"] == 1

        models_resp = client.get("/api/v1/models")
        assert models_resp.status_code == 200
        models = models_resp.json()
        assert len(models) == 5

        missing_resp = client.get("/api/v1/models/nonexistent_model")
        assert missing_resp.status_code == 404


def test_task_routing_updates_history_and_metrics(tmp_path: Path) -> None:
    app = create_app(db_path=str(tmp_path / "test.db"))
    with TestClient(app) as client:
        payload = {
            "task_description": "Find the door ahead and read the room sign",
            "modality": "image",
            "environment": "indoor",
            "safety_critical": False,
            "budget_tier": "balanced",
        }
        route_resp = client.post("/api/v1/tasks/route", json=payload)
        assert route_resp.status_code == 200
        data = route_resp.json()

        assert data["plan"]["pathway_id"] == "detect_then_read_cascade"
        assert data["verification"]["plan_valid"] is True
        assert data["orchestration_latency_ms"] >= 0.0
        assert any(s["status"] == "executed" for s in data["execution_stages"])
        assert any(s["status"] == "missing_input" for s in data["execution_stages"])

        history_resp = client.get("/api/v1/history")
        assert history_resp.status_code == 200
        assert len(history_resp.json()) == 1

        metrics_resp = client.get("/api/v1/metrics")
        assert metrics_resp.status_code == 200
        metrics = metrics_resp.json()
        assert metrics["total_tasks_routed"] == 1
        assert "detect_then_read_cascade" in metrics["pathway_distribution"]


def test_invalid_task_payload_returns_structured_422(tmp_path: Path) -> None:
    app = create_app(db_path=str(tmp_path / "test.db"))
    with TestClient(app) as client:
        bad_resp = client.post(
            "/api/v1/tasks/route",
            json={"task_description": "hi", "modality": "image"},
        )
        assert bad_resp.status_code == 422
        body = bad_resp.json()
        assert body["error"] == "validation_error"
