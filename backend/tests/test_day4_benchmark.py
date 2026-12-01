"""Day 4 tests: reproducible benchmark suite, Fixed vs Adaptive savings, SQLite persistence, and JSON/CSV export."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app


def test_benchmark_suite_runs_end_to_end_and_persists_in_sqlite(tmp_path: Path) -> None:
    db_file = tmp_path / "bench_test.db"

    app_one = create_app(db_path=str(db_file))
    with TestClient(app_one) as client_one:
        # Before running, latest returns 404
        empty_resp = client_one.get("/api/v1/benchmark/latest")
        assert empty_resp.status_code == 404

        run_resp = client_one.post("/api/v1/benchmark/run")
        assert run_resp.status_code == 200
        report = run_resp.json()

        agg = report["aggregate"]
        assert agg["total_scenarios"] == 8
        assert len(report["scenarios"]) == 8

        # Adaptive must reduce total compute cost and model invocations while keeping 100% safety gate compliance
        assert agg["adaptive_total_cost_units"] < agg["fixed_total_cost_units"]
        assert agg["total_cost_saved_units"] > 0
        assert agg["avg_cost_savings_pct"] > 30.0
        assert agg["adaptive_total_model_invocations"] < agg["fixed_total_model_invocations"]
        assert agg["safety_gate_compliance_rate_pct"] == 100.0
        assert agg["escalation_count"] >= 1
        assert agg["budget_blocked_count"] >= 1

        by_id = {s["scenario_id"]: s for s in report["scenarios"]}
        assert by_id["scn_01_indoor_obstacle"]["adaptive_pathway_id"] == "fast_object_detection"
        assert by_id["scn_02_medicine_label"]["adaptive_pathway_id"] == "targeted_ocr_pipeline"
        assert by_id["scn_03_exit_sign"]["adaptive_pathway_id"] == "detect_then_read_cascade"
        assert by_id["scn_04_low_light_blurry"]["escalated_at_runtime"] is True
        assert by_id["scn_05_urgent_low_budget"]["escalation_blocked_by_budget"] is True
        assert by_id["scn_06_night_crosswalk"]["adaptive_pathway_id"] == "full_multimodal_safety_cascade"
        assert by_id["scn_07_complex_scene"]["adaptive_pathway_id"] == "spatial_reasoning_escalation"
        assert "yolov8n_detector" not in by_id["scn_08_text_only"]["adaptive_stages_executed"]

    # Simulate backend restart pointing to same SQLite DB
    app_two = create_app(db_path=str(db_file))
    with TestClient(app_two) as client_two:
        latest_resp = client_two.get("/api/v1/benchmark/latest")
        assert latest_resp.status_code == 200
        assert latest_resp.json()["run_id"] == report["run_id"]

        export_json = client_two.get("/api/v1/benchmark/export?format=json")
        assert export_json.status_code == 200
        assert "attachment;" in export_json.headers.get("content-disposition", "")
        assert export_json.json()["run_id"] == report["run_id"]

        export_csv = client_two.get("/api/v1/benchmark/export?format=csv")
        assert export_csv.status_code == 200
        assert "text/csv" in export_csv.headers.get("content-type", "")
        assert "scn_01_indoor_obstacle" in export_csv.text
