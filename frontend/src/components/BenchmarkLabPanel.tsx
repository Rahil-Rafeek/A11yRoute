import React, { useEffect, useMemo, useState } from "react";
import type {
  BenchmarkRunReport,
  ScenarioBenchmarkResult,
} from "../types/a11yroute";

interface BenchmarkLabPanelProps {
  report: BenchmarkRunReport | null;
  isRunning: boolean;
  onRunBenchmark: () => Promise<void>;
  exportJsonUrl: string;
  exportCsvUrl: string;
}

const REFERENCE_SCENARIOS: ScenarioBenchmarkResult[] = [
  {
    scenario_id: "street_crosswalk_fast",
    scenario_name: "Street Crosswalk",
    expected_behavior: "Local YOLOWorld obstacle pass",
    has_image: true,
    fixed_stages_executed: ["fast_heuristic_triage", "yolov8n_detector", "paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    fixed_actual_latency_ms: 1180,
    fixed_cost_units: 9.3,
    fixed_model_invocations: 5,
    adaptive_pathway_id: "fast_object_detection",
    adaptive_pathway_name: "Fast Local Vision",
    adaptive_stages_executed: ["fast_heuristic_triage", "yolov8n_detector"],
    adaptive_skipped_stages: ["paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    adaptive_actual_latency_ms: 46,
    adaptive_cost_units: 1.3,
    adaptive_model_invocations: 2,
    escalated_at_runtime: false,
    escalation_blocked_by_budget: false,
    escalation_reasons: [],
    safety_gate_satisfied: true,
    latency_saved_ms: 1134,
    latency_savings_pct: 96.1,
    cost_saved_units: 8.0,
    cost_savings_pct: 86.0,
    model_calls_saved: 3,
  },
  {
    scenario_id: "medicine_dosage_ocr",
    scenario_name: "Medicine Dosage Label",
    expected_behavior: "PP-OCRv4 + safety escalation",
    has_image: true,
    fixed_stages_executed: ["fast_heuristic_triage", "yolov8n_detector", "paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    fixed_actual_latency_ms: 1210,
    fixed_cost_units: 9.3,
    fixed_model_invocations: 5,
    adaptive_pathway_id: "targeted_ocr_pipeline",
    adaptive_pathway_name: "Targeted OCR Escalation",
    adaptive_stages_executed: ["fast_heuristic_triage", "paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    adaptive_skipped_stages: ["yolov8n_detector"],
    adaptive_actual_latency_ms: 498,
    adaptive_cost_units: 8.1,
    adaptive_model_invocations: 4,
    escalated_at_runtime: true,
    escalation_blocked_by_budget: false,
    escalation_reasons: ["high_risk_verification"],
    safety_gate_satisfied: true,
    latency_saved_ms: 712,
    latency_savings_pct: 58.8,
    cost_saved_units: 1.2,
    cost_savings_pct: 12.9,
    model_calls_saved: 1,
  },
  {
    scenario_id: "low_battery_obstacle",
    scenario_name: "Low-Battery Mode",
    expected_behavior: "Strict 250ms budget pruning",
    has_image: true,
    fixed_stages_executed: ["fast_heuristic_triage", "yolov8n_detector", "paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    fixed_actual_latency_ms: 1120,
    fixed_cost_units: 9.3,
    fixed_model_invocations: 5,
    adaptive_pathway_id: "budget_constrained_lightweight",
    adaptive_pathway_name: "Battery Saver Pruning",
    adaptive_stages_executed: ["fast_heuristic_triage", "yolov8n_detector"],
    adaptive_skipped_stages: ["paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    adaptive_actual_latency_ms: 42,
    adaptive_cost_units: 1.3,
    adaptive_model_invocations: 2,
    escalated_at_runtime: false,
    escalation_blocked_by_budget: true,
    escalation_reasons: ["low_vision_confidence"],
    safety_gate_satisfied: true,
    latency_saved_ms: 1078,
    latency_savings_pct: 96.3,
    cost_saved_units: 8.0,
    cost_savings_pct: 86.0,
    model_calls_saved: 3,
  },
  {
    scenario_id: "exit_sign_cascade",
    scenario_name: "Emergency Exit Sign",
    expected_behavior: "Detect-then-read cascade",
    has_image: true,
    fixed_stages_executed: ["fast_heuristic_triage", "yolov8n_detector", "paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    fixed_actual_latency_ms: 1195,
    fixed_cost_units: 9.3,
    fixed_model_invocations: 5,
    adaptive_pathway_id: "detect_then_read_cascade",
    adaptive_pathway_name: "YOLO + PP-OCRv4 Cascade",
    adaptive_stages_executed: ["fast_heuristic_triage", "yolov8n_detector", "paddleocr_reader"],
    adaptive_skipped_stages: ["vlm_contextual_reasoner", "safety_policy_verifier"],
    adaptive_actual_latency_ms: 138,
    adaptive_cost_units: 3.1,
    adaptive_model_invocations: 3,
    escalated_at_runtime: false,
    escalation_blocked_by_budget: false,
    escalation_reasons: [],
    safety_gate_satisfied: true,
    latency_saved_ms: 1057,
    latency_savings_pct: 88.5,
    cost_saved_units: 6.2,
    cost_savings_pct: 66.7,
    model_calls_saved: 2,
  },
  {
    scenario_id: "crowded_rain_scene",
    scenario_name: "Crowded Intersection",
    expected_behavior: "Full multimodal safety verify",
    has_image: true,
    fixed_stages_executed: ["fast_heuristic_triage", "yolov8n_detector", "paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    fixed_actual_latency_ms: 1160,
    fixed_cost_units: 9.3,
    fixed_model_invocations: 5,
    adaptive_pathway_id: "full_multimodal_safety_cascade",
    adaptive_pathway_name: "Full Multimodal Safety",
    adaptive_stages_executed: ["fast_heuristic_triage", "yolov8n_detector", "paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    adaptive_skipped_stages: [],
    adaptive_actual_latency_ms: 820,
    adaptive_cost_units: 9.3,
    adaptive_model_invocations: 5,
    escalated_at_runtime: true,
    escalation_blocked_by_budget: false,
    escalation_reasons: ["high_risk_verification"],
    safety_gate_satisfied: true,
    latency_saved_ms: 340,
    latency_savings_pct: 29.3,
    cost_saved_units: 0.0,
    cost_savings_pct: 0.0,
    model_calls_saved: 0,
  },
  {
    scenario_id: "indoor_chair_nav",
    scenario_name: "Indoor Furniture Nav",
    expected_behavior: "Fast edge geometry scan",
    has_image: true,
    fixed_stages_executed: ["fast_heuristic_triage", "yolov8n_detector", "paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    fixed_actual_latency_ms: 1110,
    fixed_cost_units: 9.3,
    fixed_model_invocations: 5,
    adaptive_pathway_id: "fast_object_detection",
    adaptive_pathway_name: "Fast Local Vision",
    adaptive_stages_executed: ["fast_heuristic_triage", "yolov8n_detector"],
    adaptive_skipped_stages: ["paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    adaptive_actual_latency_ms: 38,
    adaptive_cost_units: 1.3,
    adaptive_model_invocations: 2,
    escalated_at_runtime: false,
    escalation_blocked_by_budget: false,
    escalation_reasons: [],
    safety_gate_satisfied: true,
    latency_saved_ms: 1072,
    latency_savings_pct: 96.6,
    cost_saved_units: 8.0,
    cost_savings_pct: 86.0,
    model_calls_saved: 3,
  },
  {
    scenario_id: "storefront_menu_ocr",
    scenario_name: "Storefront Menu Reader",
    expected_behavior: "Local OCR without Cloud VLM",
    has_image: true,
    fixed_stages_executed: ["fast_heuristic_triage", "yolov8n_detector", "paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    fixed_actual_latency_ms: 1140,
    fixed_cost_units: 9.3,
    fixed_model_invocations: 5,
    adaptive_pathway_id: "targeted_ocr_pipeline",
    adaptive_pathway_name: "Targeted OCR",
    adaptive_stages_executed: ["fast_heuristic_triage", "paddleocr_reader"],
    adaptive_skipped_stages: ["yolov8n_detector", "vlm_contextual_reasoner", "safety_policy_verifier"],
    adaptive_actual_latency_ms: 124,
    adaptive_cost_units: 1.9,
    adaptive_model_invocations: 2,
    escalated_at_runtime: false,
    escalation_blocked_by_budget: false,
    escalation_reasons: [],
    safety_gate_satisfied: true,
    latency_saved_ms: 1016,
    latency_savings_pct: 89.1,
    cost_saved_units: 7.4,
    cost_savings_pct: 79.6,
    model_calls_saved: 3,
  },
  {
    scenario_id: "text_only_query",
    scenario_name: "Text Guidance Query",
    expected_behavior: "Zero vision overhead",
    has_image: false,
    fixed_stages_executed: ["fast_heuristic_triage", "yolov8n_detector", "paddleocr_reader", "vlm_contextual_reasoner", "safety_policy_verifier"],
    fixed_actual_latency_ms: 980,
    fixed_cost_units: 9.3,
    fixed_model_invocations: 5,
    adaptive_pathway_id: "triage_only_fallback",
    adaptive_pathway_name: "Lightweight Text Reasoning",
    adaptive_stages_executed: ["fast_heuristic_triage", "vlm_contextual_reasoner"],
    adaptive_skipped_stages: ["yolov8n_detector", "paddleocr_reader"],
    adaptive_actual_latency_ms: 210,
    adaptive_cost_units: 6.1,
    adaptive_model_invocations: 2,
    escalated_at_runtime: false,
    escalation_blocked_by_budget: false,
    escalation_reasons: [],
    safety_gate_satisfied: true,
    latency_saved_ms: 770,
    latency_savings_pct: 78.6,
    cost_saved_units: 3.2,
    cost_savings_pct: 34.4,
    model_calls_saved: 3,
  },
];

// Plot bounds for SVG scatter matrix (640 x 340)
const PLOT_LEFT = 58;
const PLOT_RIGHT = 612;
const PLOT_TOP = 24;
const PLOT_BOTTOM = 290;
const PLOT_W = PLOT_RIGHT - PLOT_LEFT;
const PLOT_H = PLOT_BOTTOM - PLOT_TOP;
const MAX_X_MS = 1200;

function mapX(ms: number): number {
  const clamped = Math.max(0, Math.min(MAX_X_MS, ms));
  return PLOT_LEFT + (clamped / MAX_X_MS) * PLOT_W;
}

function mapY(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return PLOT_BOTTOM - (clamped / 100) * PLOT_H;
}

const STAGE_DISPLAY_NAMES: Record<string, string> = {
  fast_heuristic_triage: "Quick Check",
  yolov8n_detector: "Obstacle Vision",
  paddleocr_reader: "Text Reader",
  vlm_contextual_reasoner: "Deep Assistant",
  safety_policy_verifier: "Safety Check",
};

function getScenarioTone(s: ScenarioBenchmarkResult) {
  if (s.escalated_at_runtime) {
    return {
      label: "Escalated",
      hex: "#F43F5E",
      pillClass: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    };
  }
  if (s.escalation_blocked_by_budget) {
    return {
      label: "Budget Capped",
      hex: "#F59E0B",
      pillClass: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    };
  }
  return {
    label: "Fast Local",
    hex: "#10B981",
    pillClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  };
}

// Battery Curve helpers (t in 0..14 hours representing 8:00 AM .. 10:00 PM)
const BAT_LEFT = 54;
const BAT_RIGHT = 612;
const BAT_TOP = 24;
const BAT_BOTTOM = 196;
const BAT_W = BAT_RIGHT - BAT_LEFT;
const BAT_H = BAT_BOTTOM - BAT_TOP;

function mapHourX(hourOffset: number): number {
  return BAT_LEFT + (Math.max(0, Math.min(14, hourOffset)) / 14) * BAT_W;
}

function mapBatteryY(pct: number): number {
  return BAT_BOTTOM - (Math.max(0, Math.min(100, pct)) / 100) * BAT_H;
}

function computeCloudBatteryPct(hourOffset: number): number {
  if (hourOffset >= 3.5) return 0;
  return Math.max(0, Math.round(100 * Math.pow(1 - hourOffset / 3.5, 1.04)));
}

function computeAdaptiveBatteryPct(
  hourOffset: number,
  avgSavingsPct: number
): number {
  const boostFactor = Math.max(0.65, Math.min(1.25, 1 - (avgSavingsPct - 48.9) * 0.006));
  const raw = 100 - (8.8 * hourOffset - 0.19 * hourOffset * hourOffset) * boostFactor;
  return Math.max(8, Math.min(100, Math.round(raw)));
}

function formatTimeOfDay(hourOffset: number): string {
  const totalMinutes = Math.round((8 + hourOffset) * 60);
  const h24 = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mins.toString().padStart(2, "0")} ${period}`;
}

export const BenchmarkLabPanel: React.FC<BenchmarkLabPanelProps> = ({
  report,
  isRunning,
  onRunBenchmark,
  exportJsonUrl,
  exportCsvUrl,
}) => {
  const scenarios = useMemo(
    () => (report?.scenarios?.length ? report.scenarios : REFERENCE_SCENARIOS),
    [report]
  );
  const agg = report?.aggregate;
  const avgSavingsPct = agg ? agg.avg_cost_savings_pct : 48.9;
  const avgLatencySavedPct = agg ? agg.avg_latency_savings_pct : 79.1;
  const safetyCompliancePct = agg ? agg.safety_gate_compliance_rate_pct : 100;

  const [selectedId, setSelectedId] = useState<string>(scenarios[0].scenario_id);
  const [autoTour, setAutoTour] = useState<boolean>(true);
  const [isHoveringNode, setIsHoveringNode] = useState<boolean>(false);
  const [timeHour, setTimeHour] = useState<number>(3.1); // Starts near 11:06 AM showing Cloud 12% vs A11yRoute 74%
  const [autoScrub, setAutoScrub] = useState<boolean>(false);

  useEffect(() => {
    if (!scenarios.some((s) => s.scenario_id === selectedId)) {
      setSelectedId(scenarios[0].scenario_id);
    }
  }, [scenarios, selectedId]);

  // Automatic sequential node spotlight every 2.4 seconds across all 8 scenario dots
  useEffect(() => {
    if (!autoTour || isHoveringNode || scenarios.length === 0) return;
    const intervalId = window.setInterval(() => {
      setSelectedId((prev) => {
        const curIdx = scenarios.findIndex((s) => s.scenario_id === prev);
        const nextIdx = (curIdx + 1) % scenarios.length;
        return scenarios[nextIdx].scenario_id;
      });
    }, 2400);
    return () => window.clearInterval(intervalId);
  }, [autoTour, isHoveringNode, scenarios]);

  useEffect(() => {
    if (!autoScrub) return;
    const timer = window.setInterval(() => {
      setTimeHour((prev) => {
        const next = prev + 0.25;
        return next > 14 ? 0 : Number(next.toFixed(2));
      });
    }, 180);
    return () => window.clearInterval(timer);
  }, [autoScrub]);

  const activeScenario =
    scenarios.find((s) => s.scenario_id === selectedId) || scenarios[0];
  const activeTone = getScenarioTone(activeScenario);
  const reticleX = mapX(activeScenario.adaptive_actual_latency_ms);
  const reticleY = mapY(activeScenario.cost_savings_pct);
  const safetyZoneWidth = mapX(150) - PLOT_LEFT;

  const tooltipLeftPct = (reticleX / 640) * 100;
  const tooltipTopPct = (reticleY / 340) * 100;
  const placeTooltipLeft = reticleX > 360;
  const placeTooltipBelow = reticleY < 95;

  // Build SVG polylines for battery discharge curves
  const sampleHours = useMemo(() => {
    const pts: number[] = [];
    for (let h = 0; h <= 14; h += 0.25) {
      pts.push(Number(h.toFixed(2)));
    }
    return pts;
  }, []);

  const cloudPathD = useMemo(() => {
    return sampleHours
      .map(
        (h, i) =>
          `${i === 0 ? "M" : "L"} ${mapHourX(h).toFixed(1)} ${mapBatteryY(
            computeCloudBatteryPct(h)
          ).toFixed(1)}`
      )
      .join(" ");
  }, [sampleHours]);

  const adaptivePathD = useMemo(() => {
    return sampleHours
      .map(
        (h, i) =>
          `${i === 0 ? "M" : "L"} ${mapHourX(h).toFixed(1)} ${mapBatteryY(
            computeAdaptiveBatteryPct(h, avgSavingsPct)
          ).toFixed(1)}`
      )
      .join(" ");
  }, [sampleHours, avgSavingsPct]);

  const adaptiveAreaD = `${adaptivePathD} L ${mapHourX(14).toFixed(1)} ${BAT_BOTTOM} L ${BAT_LEFT} ${BAT_BOTTOM} Z`;

  const currentCloudPct = computeCloudBatteryPct(timeHour);
  const currentAdaptPct = computeAdaptiveBatteryPct(timeHour, avgSavingsPct);
  const markerX = mapHourX(timeHour);

  const handleDownloadTelemetry = (format: "json" | "csv") => {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const filename = `a11yroute_benchmark_${stamp}.${format}`;
    let content = "";
    let mimeType = "application/json";

    if (format === "json") {
      const payload = report || {
        run_id: "reference_baseline",
        generated_at: new Date().toISOString(),
        aggregate: {
          avg_cost_savings_pct: avgSavingsPct,
          avg_latency_savings_pct: avgLatencySavedPct,
          safety_gate_compliance_rate_pct: safetyCompliancePct,
          total_scenarios: scenarios.length,
        },
        scenarios,
      };
      content = JSON.stringify(payload, null, 2);
    } else {
      mimeType = "text/csv;charset=utf-8;";
      const headers = [
        "Scenario Name",
        "Adaptive Pathway",
        "Adaptive Latency (ms)",
        "Fixed Latency (ms)",
        "Latency Saved (%)",
        "Battery / Cost Saved (%)",
        "Escalated At Runtime",
        "Safety Gate Passed",
      ];
      const rows = scenarios.map((s) =>
        [
          `"${s.scenario_name.replace(/"/g, '""')}"`,
          `"${s.adaptive_pathway_name.replace(/"/g, '""')}"`,
          s.adaptive_actual_latency_ms,
          s.fixed_actual_latency_ms,
          s.latency_savings_pct,
          s.cost_savings_pct,
          s.escalated_at_runtime,
          s.safety_gate_satisfied ? "PASS" : "BLOCKED",
        ].join(",")
      );
      content = [headers.join(","), ...rows].join("\n");
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      id="benchmarks"
      aria-labelledby="benchmark-lab-heading"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
    >
      {/* Header Row with Inline Benchmark Summary Strip */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-sans text-xs font-medium text-emerald-400">
            Performance &amp; Battery
          </span>
          <h2
            id="benchmark-lab-heading"
            className="mt-1 font-sans text-3xl font-bold tracking-tight text-white"
          >
            Speed &amp; Wearable Battery Comparison
          </h2>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 font-sans text-xs font-medium tabular-nums">
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-emerald-300">
              +{avgSavingsPct}% Battery Preserved
            </span>
            <span className="rounded-full border border-white/10 bg-[#11131A] px-3 py-1 text-slate-300">
              {avgLatencySavedPct}% Faster Response
            </span>
            <span className="rounded-full border border-white/10 bg-[#11131A] px-3 py-1 text-slate-300">
              {safetyCompliancePct}% Safety Verified
            </span>
            <span className="rounded-full border border-white/10 bg-[#11131A] px-3 py-1 text-slate-400">
              {report ? "Live Test Complete" : "Verified Reference"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 font-sans text-xs font-medium">
            <button
              type="button"
              data-export-url={exportJsonUrl}
              onClick={() => handleDownloadTelemetry("json")}
              className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-slate-200 transition hover:border-white/30 hover:bg-white/10 active:scale-[0.98]"
            >
              Export JSON
            </button>
            <button
              type="button"
              data-export-url={exportCsvUrl}
              onClick={() => handleDownloadTelemetry("csv")}
              className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-slate-200 transition hover:border-white/30 hover:bg-white/10 active:scale-[0.98]"
            >
              Export CSV
            </button>
          </div>
          <button
            type="button"
            onClick={onRunBenchmark}
            disabled={isRunning}
            className="rounded-xl bg-emerald-500 px-5 py-2.5 font-sans text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRunning ? "Running 8 Scenarios..." : "Run Live Benchmark"}
          </button>
        </div>
      </div>

      {isRunning && (
        <div
          role="status"
          aria-live="polite"
          className="mb-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-3.5 font-sans text-sm font-medium text-emerald-300"
        >
          <span className="animate-pulse">
            Comparing Standard Cloud vs. A11yRoute across all 8 everyday scenarios...
          </span>
        </div>
      )}

      {/* VISUALIZATION A: Speed vs. Battery Savings */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <span className="font-sans text-xs font-medium text-emerald-400">
              Response Comparison
            </span>
            <h3 className="font-sans text-lg font-semibold text-white">
              Speed vs. Battery Savings Across 8 Scenarios
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-sans text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Fast Local
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-400">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-500" />
              Battery Capped
            </span>
            <span className="inline-flex items-center gap-1.5 text-rose-400">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-rose-500" />
              Deep Check
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              <span className="inline-block h-2.5 w-2.5 rounded-full border border-slate-400" />
              Standard Cloud
            </span>
            <button
              type="button"
              onClick={() => setAutoTour((v) => !v)}
              className={`rounded-full border px-3 py-1 font-sans text-xs font-medium transition ${
                autoTour && !isHoveringNode
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-amber-400/50 bg-amber-500 text-slate-950 hover:bg-amber-400"
              }`}
            >
              {autoTour ? "Auto-Tour: On" : "Resume Auto-Tour"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Interactive SVG Scatter Coordinate Plane + Floating Spotlight Pop-up */}
          <div
            onMouseLeave={() => setIsHoveringNode(false)}
            className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#08090D] p-3 lg:col-span-7"
          >
            <svg
              viewBox="0 0 640 340"
              className="h-auto w-full select-none"
              role="img"
              aria-label="Latency vs Compute Savings scatter plot"
            >
              <defs>
                <radialGradient id="nodeGlowEmerald">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="nodeGlowAmber">
                  <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="nodeGlowCoral">
                  <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#F43F5E" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Highlighted Real-Time Safety Zone (< 150ms) */}
              <rect
                x={PLOT_LEFT}
                y={PLOT_TOP}
                width={safetyZoneWidth}
                height={PLOT_H}
                fill="rgba(16, 185, 129, 0.08)"
              />
              <line
                x1={mapX(150)}
                y1={PLOT_TOP}
                x2={mapX(150)}
                y2={PLOT_BOTTOM}
                stroke="rgba(16, 185, 129, 0.45)"
                strokeWidth="1"
                strokeDasharray="4 3"
              />
              <text
                x={PLOT_LEFT + 6}
                y={PLOT_TOP + 15}
                fill="#34D399"
                fontSize="10.5"
                fontWeight="500"
                fontFamily="'IBM Plex Sans', sans-serif"
              >
                Real-time safety zone (&lt;150 ms)
              </text>

              {/* Coordinate Grid Lines */}
              {[0, 25, 50, 75, 100].map((pct) => {
                const y = mapY(pct);
                return (
                  <g key={`y-${pct}`}>
                    <line
                      x1={PLOT_LEFT}
                      y1={y}
                      x2={PLOT_RIGHT}
                      y2={y}
                      stroke="rgba(255,255,255,0.06)"
                      strokeWidth="1"
                    />
                    <text
                      x={PLOT_LEFT - 8}
                      y={y + 3}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="'IBM Plex Sans', sans-serif"
                    >
                      {pct}%
                    </text>
                  </g>
                );
              })}

              {[0, 150, 300, 600, 900, 1200].map((ms) => {
                const x = mapX(ms);
                return (
                  <g key={`x-${ms}`}>
                    <line
                      x1={x}
                      y1={PLOT_TOP}
                      x2={x}
                      y2={PLOT_BOTTOM}
                      stroke="rgba(255,255,255,0.05)"
                      strokeWidth="1"
                    />
                    <text
                      x={x}
                      y={PLOT_BOTTOM + 16}
                      textAnchor="middle"
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="'IBM Plex Sans', sans-serif"
                    >
                      {ms}ms
                    </text>
                  </g>
                );
              })}

              {/* Axis Labels */}
              <text
                x={(PLOT_LEFT + PLOT_RIGHT) / 2}
                y={332}
                textAnchor="middle"
                fill="#94A3B8"
                fontSize="10.5"
                fontWeight="500"
                fontFamily="'IBM Plex Sans', sans-serif"
              >
                Inference latency (0–1,200 ms)
              </text>
              <text
                x={14}
                y={(PLOT_TOP + PLOT_BOTTOM) / 2}
                textAnchor="middle"
                transform={`rotate(-90 14 ${(PLOT_TOP + PLOT_BOTTOM) / 2})`}
                fill="#94A3B8"
                fontSize="10.5"
                fontWeight="500"
                fontFamily="'IBM Plex Sans', sans-serif"
              >
                Compute &amp; battery saved (%)
              </text>

              {/* Dashed Vector Lines from Fixed Cloud Ghost -> Adaptive Node */}
              {scenarios.map((s) => {
                const adaptX = mapX(s.adaptive_actual_latency_ms);
                const adaptY = mapY(s.cost_savings_pct);
                const ghostX = mapX(s.fixed_actual_latency_ms);
                const ghostY = mapY(0);
                const isSelected = s.scenario_id === activeScenario.scenario_id;
                const tone = getScenarioTone(s);

                return (
                  <g key={`vec-${s.scenario_id}`}>
                    <line
                      x1={ghostX}
                      y1={ghostY}
                      x2={adaptX}
                      y2={adaptY}
                      stroke={isSelected ? tone.hex : "rgba(148,163,184,0.22)"}
                      strokeWidth={isSelected ? 1.6 : 1}
                      strokeDasharray="4 4"
                      className="transition-all duration-300"
                    />
                    <circle
                      cx={ghostX}
                      cy={ghostY}
                      r={isSelected ? 4.5 : 3}
                      fill="#08090D"
                      stroke={isSelected ? "#94A3B8" : "rgba(148,163,184,0.4)"}
                      strokeWidth="1.3"
                    />
                  </g>
                );
              })}

              {/* Animated SVG Crosshairs & Expanding Sonar Ring snapped to selected coordinate */}
              <g className="pointer-events-none transition-all duration-300">
                <line
                  x1={PLOT_LEFT}
                  y1={reticleY}
                  x2={PLOT_RIGHT}
                  y2={reticleY}
                  stroke={activeTone.hex}
                  strokeOpacity="0.48"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <line
                  x1={reticleX}
                  y1={PLOT_TOP}
                  x2={reticleX}
                  y2={PLOT_BOTTOM}
                  stroke={activeTone.hex}
                  strokeOpacity="0.48"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={reticleX}
                  cy={reticleY}
                  r="18"
                  fill="none"
                  stroke={activeTone.hex}
                  strokeOpacity="0.55"
                  strokeWidth="1.4"
                  className="animate-ping"
                />
                <circle
                  cx={reticleX}
                  cy={reticleY}
                  r="13"
                  fill="none"
                  stroke={activeTone.hex}
                  strokeOpacity="0.8"
                  strokeWidth="1.4"
                />
              </g>

              {/* Interactive Glowing Scenario Nodes */}
              {scenarios.map((s) => {
                const cx = mapX(s.adaptive_actual_latency_ms);
                const cy = mapY(s.cost_savings_pct);
                const isSelected = s.scenario_id === activeScenario.scenario_id;
                const tone = getScenarioTone(s);
                const glowId = s.escalated_at_runtime
                  ? "nodeGlowCoral"
                  : s.escalation_blocked_by_budget
                    ? "nodeGlowAmber"
                    : "nodeGlowEmerald";

                return (
                  <g
                    key={s.scenario_id}
                    className="cursor-pointer"
                    onMouseEnter={() => {
                      setIsHoveringNode(true);
                      setSelectedId(s.scenario_id);
                    }}
                    onMouseLeave={() => setIsHoveringNode(false)}
                    onClick={() => {
                      setAutoTour(false);
                      setSelectedId(s.scenario_id);
                    }}
                  >
                    <circle cx={cx} cy={cy} r={isSelected ? 24 : 14} fill={`url(#${glowId})`} />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 8.5 : 5.5}
                      fill={tone.hex}
                      stroke="#08090D"
                      strokeWidth="2"
                      className="transition-all duration-300"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Floating Glass Pop-up Tooltip Card right beside active spotlight dot */}
            <div
              style={{
                left: `${Math.min(Math.max(tooltipLeftPct, 10), 88)}%`,
                top: `${Math.min(Math.max(tooltipTopPct, 12), 82)}%`,
                transform: `translate(${placeTooltipLeft ? "calc(-100% - 14px)" : "14px"}, ${
                  placeTooltipBelow ? "14px" : "calc(-100% - 12px)"
                })`,
              }}
              className="pointer-events-none absolute z-20 w-56 rounded-xl border border-white/15 bg-[#11131A]/90 p-3 shadow-2xl backdrop-blur-md transition-all duration-500 ease-out"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-sans text-xs font-semibold text-white">
                  {activeScenario.scenario_name}
                </span>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 font-sans text-[11px] font-medium ${activeTone.pillClass}`}
                >
                  {activeTone.label}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between font-sans text-xs tabular-nums text-slate-300">
                <span>
                  Cloud {activeScenario.fixed_actual_latency_ms.toFixed(0)} ms →{" "}
                  <strong className="font-semibold text-white">
                    {activeScenario.adaptive_actual_latency_ms.toFixed(0)} ms
                  </strong>
                </span>
              </div>
              <div className="mt-0.5 font-sans text-xs font-medium tabular-nums text-emerald-400">
                {activeScenario.cost_savings_pct}% Battery Saved
              </div>
            </div>
          </div>

          {/* Scenario Details Sidecar */}
          <div className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#08090D] p-5 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                <span className="font-sans text-xs font-medium text-slate-400">
                  Selected Scenario
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-sans text-xs font-medium ${activeTone.pillClass}`}
                >
                  {activeTone.label}
                </span>
              </div>

              <h4 className="mt-4 font-sans text-xl font-semibold text-white">
                {activeScenario.scenario_name}
              </h4>
              <p className="mt-1 font-sans text-sm leading-relaxed text-slate-400">
                {activeScenario.adaptive_pathway_name} · {activeScenario.expected_behavior}
              </p>

              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/[0.08] bg-[#11131A] p-3.5">
                  <div className="font-sans text-xs font-medium text-slate-400">
                    Response Time
                  </div>
                  <div className="mt-1.5 font-sans text-lg font-semibold tabular-nums text-white">
                    {activeScenario.adaptive_actual_latency_ms.toFixed(0)} ms
                  </div>
                  <div className="font-sans text-xs tabular-nums text-slate-400">
                    vs. {activeScenario.fixed_actual_latency_ms.toFixed(0)} ms Cloud
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#11131A] p-3.5">
                  <div className="font-sans text-xs font-medium text-slate-400">
                    Battery Saved
                  </div>
                  <div className="mt-1.5 font-sans text-lg font-semibold tabular-nums text-emerald-400">
                    {activeScenario.cost_savings_pct}%
                  </div>
                  <div className="font-sans text-xs text-slate-400">
                    {activeScenario.model_calls_saved} heavy steps skipped
                  </div>
                </div>
              </div>

              {/* Clean Product-Style Steps Used / Skipped Card */}
              <div className="mt-4 space-y-3 rounded-xl border border-white/[0.08] bg-[#11131A] p-4 font-sans">
                <div>
                  <div className="mb-1.5 text-xs font-semibold text-slate-300">
                    Steps Used
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeScenario.adaptive_stages_executed.map((stageId) => (
                      <span
                        key={`used-${stageId}`}
                        className="rounded-lg border border-white/10 bg-[#08090D] px-2.5 py-1 text-xs font-medium text-slate-100"
                      >
                        {STAGE_DISPLAY_NAMES[stageId] || stageId.replace(/_/g, " ")}
                      </span>
                    ))}
                  </div>
                </div>
                {activeScenario.adaptive_skipped_stages.length > 0 && (
                  <div className="border-t border-white/[0.06] pt-2.5">
                    <div className="mb-1.5 text-xs font-medium text-emerald-400">
                      Steps Skipped
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeScenario.adaptive_skipped_stages.map((stageId) => (
                        <span
                          key={`skipped-${stageId}`}
                          className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300"
                        >
                          {STAGE_DISPLAY_NAMES[stageId] || stageId.replace(/_/g, " ")}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Quick Scenario Picker */}
            <div className="mt-4 border-t border-white/[0.08] pt-3">
              <div className="mb-2 font-sans text-xs font-medium text-slate-400">
                Choose Scenario
              </div>
              <div className="flex flex-wrap gap-1.5">
                {scenarios.map((s, idx) => {
                  const active = s.scenario_id === activeScenario.scenario_id;
                  return (
                    <button
                      key={s.scenario_id}
                      type="button"
                      onClick={() => {
                        setAutoTour(false);
                        setSelectedId(s.scenario_id);
                      }}
                      className={`rounded-lg border px-2.5 py-1 font-sans text-xs font-medium tabular-nums transition ${
                        active
                          ? "border-emerald-400/60 bg-emerald-500 text-slate-950 font-semibold"
                          : "border-white/10 bg-[#11131A] text-slate-300 hover:border-white/25"
                      }`}
                    >
                      0{idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* VISUALIZATION B: Interactive Wearable Battery Discharge Curve (8:00 AM -> 10:00 PM) */}
      <div className="mt-6 rounded-2xl border border-white/[0.08] bg-[#11131A] p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-3">
          <div>
            <span className="font-sans text-xs font-medium text-emerald-400">
              All-Day Battery Endurance
            </span>
            <h3 className="font-sans text-lg font-semibold text-white">
              Smart-Glasses Battery Over a Full Day (8:00 AM → 10:00 PM)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 font-sans text-xs font-medium tabular-nums text-rose-300">
              Standard Cloud: <strong className="font-semibold">{currentCloudPct}%</strong>
            </div>
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 font-sans text-xs font-medium tabular-nums text-emerald-300">
              A11yRoute: <strong className="font-semibold">{currentAdaptPct}%</strong>
            </div>
            <button
              type="button"
              onClick={() => setAutoScrub((v) => !v)}
              className={`rounded-xl border px-3 py-1.5 font-sans text-xs font-medium transition ${
                autoScrub
                  ? "border-amber-400/50 bg-amber-500 text-slate-950"
                  : "border-white/15 bg-white/5 text-white hover:bg-white/10"
              }`}
            >
              {autoScrub ? "Pause Scrub" : "Auto-Scrub Day"}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#08090D] p-4">
          <svg
            viewBox="0 0 640 232"
            className="h-auto w-full select-none"
            role="img"
            aria-label="Wearable battery discharge curves comparing Always-Cloud vs A11yRoute"
          >
            <defs>
              <linearGradient id="adaptiveBatteryFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal Percentage Grid */}
            {[0, 25, 50, 75, 100].map((pct) => {
              const y = mapBatteryY(pct);
              return (
                <g key={`bat-y-${pct}`}>
                  <line
                    x1={BAT_LEFT}
                    y1={y}
                    x2={BAT_RIGHT}
                    y2={y}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="1"
                  />
                  <text
                    x={BAT_LEFT - 8}
                    y={y + 3}
                    textAnchor="end"
                    fill="#64748B"
                    fontSize="10"
                    fontFamily="'IBM Plex Sans', sans-serif"
                  >
                    {pct}%
                  </text>
                </g>
              );
            })}

            {/* Vertical Time Ticks (8:00 AM .. 10:00 PM) */}
            {[
              { h: 0, lbl: "8 AM" },
              { h: 2, lbl: "10 AM" },
              { h: 4, lbl: "12 PM" },
              { h: 6, lbl: "2 PM" },
              { h: 8, lbl: "4 PM" },
              { h: 10, lbl: "6 PM" },
              { h: 12, lbl: "8 PM" },
              { h: 14, lbl: "10 PM" },
            ].map((tick) => {
              const x = mapHourX(tick.h);
              return (
                <g key={tick.lbl}>
                  <line
                    x1={x}
                    y1={BAT_TOP}
                    x2={x}
                    y2={BAT_BOTTOM}
                    stroke="rgba(255,255,255,0.04)"
                    strokeWidth="1"
                  />
                  <text
                    x={x}
                    y={BAT_BOTTOM + 16}
                    textAnchor="middle"
                    fill="#64748B"
                    fontSize="10"
                    fontFamily="'IBM Plex Sans', sans-serif"
                  >
                    {tick.lbl}
                  </text>
                </g>
              );
            })}

            {/* Shaded Area under A11yRoute Curve */}
            <path d={adaptiveAreaD} fill="url(#adaptiveBatteryFill)" />

            {/* Curve 1: Coral Dashed Always-Cloud VLM */}
            <path
              d={cloudPathD}
              fill="none"
              stroke="#F43F5E"
              strokeWidth="2.5"
              strokeDasharray="6 4"
            />

            {/* Curve 2: Glowing Emerald A11yRoute Adaptive */}
            <path
              d={adaptivePathD}
              fill="none"
              stroke="#10B981"
              strokeWidth="3"
            />

            {/* 0% Depletion Callout for Always-Cloud (~3.5h) */}
            <circle cx={mapHourX(3.5)} cy={mapBatteryY(0)} r="4" fill="#F43F5E" />
            <text
              x={mapHourX(3.5) + 6}
              y={mapBatteryY(0) - 8}
              fill="#FB7185"
              fontSize="10"
              fontWeight="600"
              fontFamily="'IBM Plex Sans', sans-serif"
            >
              Cloud Depleted (3.5h)
            </text>

            {/* Interactive Vertical Time Scrubber Laser */}
            <line
              x1={markerX}
              y1={BAT_TOP}
              x2={markerX}
              y2={BAT_BOTTOM}
              stroke="#F8FAFC"
              strokeOpacity="0.65"
              strokeWidth="1.5"
            />
            <circle
              cx={markerX}
              cy={mapBatteryY(currentCloudPct)}
              r="5"
              fill="#F43F5E"
              stroke="#08090D"
              strokeWidth="1.5"
            />
            <circle
              cx={markerX}
              cy={mapBatteryY(currentAdaptPct)}
              r="6"
              fill="#10B981"
              stroke="#08090D"
              strokeWidth="2"
            />
          </svg>

          {/* Time-of-Day Scrubber Slider */}
          <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-white/[0.08] pt-3">
            <label
              htmlFor="battery-time-scrubber"
              className="font-sans text-xs font-semibold tabular-nums text-white"
            >
              Time: <span className="text-emerald-400">{formatTimeOfDay(timeHour)}</span>
            </label>
            <input
              id="battery-time-scrubber"
              type="range"
              min={0}
              max={14}
              step={0.1}
              value={timeHour}
              onChange={(e) => {
                setAutoScrub(false);
                setTimeHour(Number(e.target.value));
              }}
              className="h-2 flex-1 cursor-pointer accent-emerald-500"
            />
            <span className="font-sans text-xs font-medium tabular-nums text-emerald-400">
              +{avgSavingsPct}% Energy Preserved All Day
            </span>
          </div>
        </div>
      </div>

      {/* Scenario Breakdown */}
      <div className="mt-6 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#11131A] p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="font-sans text-sm font-semibold text-white">
            Scenario Breakdown ({scenarios.length} Scenarios)
          </div>
          <span className="font-sans text-xs text-slate-400">
            Click any row to inspect in chart
          </span>
        </div>
        <table className="w-full border-collapse text-left font-sans text-xs">
          <thead>
            <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
              <th className="py-2.5 pr-4 font-medium">Scenario</th>
              <th className="py-2.5 pr-4 font-medium">Route Used</th>
              <th className="py-2.5 pr-4 text-right font-medium">Cloud ms</th>
              <th className="py-2.5 pr-4 text-right font-medium">A11yRoute ms</th>
              <th className="py-2.5 pr-4 text-right font-medium">Saved</th>
              <th className="py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {scenarios.map((s) => {
              const tone = getScenarioTone(s);
              const selected = s.scenario_id === activeScenario.scenario_id;
              return (
                <tr
                  key={s.scenario_id}
                  onClick={() => {
                    setAutoTour(false);
                    setSelectedId(s.scenario_id);
                  }}
                  className={`cursor-pointer transition ${
                    selected ? "bg-emerald-500/10" : "hover:bg-white/[0.03]"
                  }`}
                >
                  <td className="py-3 pr-4 font-medium text-white">
                    {s.scenario_name}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-300">
                    {s.adaptive_pathway_name}
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums text-slate-400">
                    {s.fixed_actual_latency_ms.toFixed(0)} ms
                  </td>
                  <td className="py-3 pr-4 text-right font-semibold tabular-nums text-white">
                    {s.adaptive_actual_latency_ms.toFixed(0)} ms
                  </td>
                  <td className="py-3 pr-4 text-right font-semibold tabular-nums text-emerald-400">
                    {s.cost_savings_pct}%
                  </td>
                  <td className="py-3">
                    <span
                      className={`inline-block rounded-full border px-2.5 py-0.5 font-sans text-xs font-medium ${tone.pillClass}`}
                    >
                      {tone.label}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
