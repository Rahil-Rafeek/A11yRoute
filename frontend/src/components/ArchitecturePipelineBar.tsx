import React, { useEffect, useRef, useState } from "react";
import type { TaskExecutionResponse } from "../types/a11yroute";

interface ArchitecturePipelineBarProps {
  result: TaskExecutionResponse | null;
  isSubmitting: boolean;
}

type StageId =
  | "input"
  | "complexity"
  | "graph"
  | "execution"
  | "confidence"
  | "termination";

interface StageDetailView {
  id: StageId;
  index: number;
  label: string;
  detail: string;
  state: "idle" | "active" | "emerald" | "amber" | "coral";
  inputsSummary: string;
  decisionRule: string;
  confidenceLabel: string;
  latencyLabel: string;
}

export const ArchitecturePipelineBar: React.FC<ArchitecturePipelineBarProps> = ({
  result,
  isSubmitting,
}) => {
  const [selectedStageId, setSelectedStageId] = useState<StageId | null>(null);
  const [litCount, setLitCount] = useState<number>(result ? 6 : 0);
  const lastAnimatedIdRef = useRef<string | null>(null);

  // Animate step 1 -> step 6 cleanly ONCE per newly completed result.task_id (~1.0s),
  // then lock nodes in their steady final state without looping or sparkling.
  useEffect(() => {
    const taskId = result?.task_id ?? null;
    if (!taskId) {
      if (isSubmitting) {
        setLitCount(1);
      } else {
        setLitCount(0);
      }
      return;
    }

    if (lastAnimatedIdRef.current === taskId) {
      setLitCount(6);
      return;
    }

    lastAnimatedIdRef.current = taskId;
    setLitCount(1);
    const timers = [1, 2, 3, 4, 5].map((step) =>
      window.setTimeout(() => setLitCount(step + 1), step * 180)
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [result?.task_id, isSubmitting]);

  const escalated = Boolean(result?.plan.escalated_at_runtime);
  const blocked = Boolean(result?.plan.escalation_blocked_by_budget);
  const vlmPlanned = Boolean(
    result?.plan.nodes.some((n) => n.component_id === "vlm_contextual_reasoner")
  );

  const visionConfPct =
    result?.vision_output && result.vision_output.detections.length > 0
      ? `${Math.round(
          Math.max(...result.vision_output.detections.map((d) => d.confidence)) * 100
        )}%`
      : null;
  const ocrConfPct =
    result?.ocr_output && result.ocr_output.avg_confidence != null
      ? `${Math.round(result.ocr_output.avg_confidence * 100)}%`
      : null;

  const modelExecMs = result
    ? result.execution_stages
        .filter((s) =>
          ["yolov8n_detector", "paddleocr_reader", "vlm_contextual_reasoner"].includes(
            s.component_id
          )
        )
        .reduce((sum, s) => sum + s.measured_ms, 0)
    : 0;

  const triageStage = result?.execution_stages.find(
    (s) => s.component_id === "fast_heuristic_triage"
  );
  const verifierStage = result?.execution_stages.find(
    (s) => s.component_id === "safety_policy_verifier"
  );

  const steps: StageDetailView[] = [
    {
      id: "input",
      index: 1,
      label: "Input",
      detail: result?.has_image ? "Visual Frame" : "Task Query",
      state: isSubmitting ? "active" : result ? "emerald" : "idle",
      inputsSummary: result
        ? `${result.modality} · ${result.environment} env · ${
            result.image_filename || "no image attached"
          }${
            result.image_width && result.image_height
              ? ` (${result.image_width}×${result.image_height})`
              : ""
          }`
        : "Camera frame, user query, environment metadata, and sensor flags.",
      decisionRule:
        "Validates frame encoding, resolution, and scene telemetry before profiling.",
      confidenceLabel: result?.has_image ? "Frame Validated (100%)" : "Text Payload Ready",
      latencyLabel: "0.5 ms",
    },
    {
      id: "complexity",
      index: 2,
      label: "Complexity Estimator",
      detail: result
        ? `${Math.round(result.profile.complexity_score * 100)}% (${result.profile.complexity_level})`
        : "Risk + Intent",
      state: isSubmitting ? "active" : result ? "emerald" : "idle",
      inputsSummary: result
        ? `Category: ${result.profile.task_category} · Required: ${result.profile.required_capabilities.join(
            ", "
          )}`
        : "Query intent, safety_critical flag, low_light, motion_blur, clutter.",
      decisionRule: result
        ? result.profile.factors[0]?.reason ||
          `Complexity=${Math.round(result.profile.complexity_score * 100)}%, Risk=${
            result.risk.risk_level
          }`
        : "Computes normalized complexity and risk score to prevent blind heavy calls.",
      confidenceLabel: result
        ? `Risk ${Math.round(result.risk.risk_score * 100)}% (${result.risk.risk_level})`
        : "Risk Scoring Active",
      latencyLabel: triageStage ? `${triageStage.measured_ms.toFixed(1)} ms` : "~2.0 ms",
    },
    {
      id: "graph",
      index: 3,
      label: "Dynamic Graph",
      detail: result ? `${result.plan.nodes.length} Active Nodes` : "Path Planner",
      state: isSubmitting ? "active" : result ? "emerald" : "idle",
      inputsSummary: result
        ? `Budget Tier: ${result.budget.tier} (cap ${result.budget.max_latency_ms} ms) · Pathway: ${result.plan.pathway_id}`
        : "Capability requirements paired against BudgetTier caps.",
      decisionRule: result
        ? result.plan.decision_rationale[0] ||
          `Pruned ${result.plan.skipped_components.length} redundant stages to meet budget.`
        : "Selects minimal DAG pathway covering needed capabilities within battery caps.",
      confidenceLabel: result?.verification.plan_valid
        ? "Plan Coverage 100%"
        : "Capability Matched",
      latencyLabel: result ? `${result.orchestration_latency_ms.toFixed(1)} ms` : "~1.0 ms",
    },
    {
      id: "execution",
      index: 4,
      label: "Model Execution",
      detail: result
        ? `${result.actual_total_latency_ms.toFixed(0)} ms`
        : "YOLOWorld / OCR",
      state: isSubmitting
        ? "active"
        : result?.ocr_output && !result?.vision_output
          ? "amber"
          : result
            ? "emerald"
            : "idle",
      inputsSummary: result
        ? `Executed: ${
            result.execution_stages
              .filter((s) => s.status.includes("executed"))
              .map((s) => s.component_name)
              .join(" → ") || "heuristic triage"
          }`
        : "Runs selected ONNX edge adapters (YOLOWorld vision / PP-OCRv4 text).",
      decisionRule:
        "Executes fast local perception lazily on CPU/ONNX, keeping heavy Cloud VLM unscheduled.",
      confidenceLabel: visionConfPct
        ? `Top Object ${visionConfPct}`
        : ocrConfPct
          ? `Avg OCR ${ocrConfPct}`
          : result?.vlm_output
            ? `VLM ${Math.round(result.vlm_output.confidence * 100)}%`
            : "Local Edge Ready",
      latencyLabel: result ? `${modelExecMs.toFixed(1)} ms` : "~45 ms",
    },
    {
      id: "confidence",
      index: 5,
      label: "Confidence Check",
      detail: result
        ? escalated || blocked
          ? "Uncertainty Flag"
          : "Threshold Passed"
        : "Gate Eval",
      state: isSubmitting
        ? "active"
        : escalated || blocked
          ? "coral"
          : result
            ? "amber"
            : "idle",
      inputsSummary: result
        ? visionConfPct
          ? `Max Vision Conf: ${visionConfPct} (Threshold >= 55%)`
          : ocrConfPct
            ? `Avg OCR Conf: ${ocrConfPct} (Threshold >= 78%)`
            : "Low detection / uncertainty flags inspected"
        : "Closed-loop runtime check against confidence thresholds (55% Vision / 78% OCR).",
      decisionRule: result
        ? result.plan.escalation_reasons?.length
          ? result.plan.escalation_reasons.join("; ")
          : "Local perception cleared confidence threshold cleanly."
        : "Triggers Cloud VLM only when local detections are missing or uncertain.",
      confidenceLabel: escalated
        ? "Below Gate → Escalate"
        : blocked
          ? "Below Gate → Blocked"
          : "Gate Passed",
      latencyLabel: "< 0.5 ms",
    },
    {
      id: "termination",
      index: 6,
      label: "Escalation / Termination",
      detail: result
        ? blocked
          ? "Budget Capped"
          : escalated || vlmPlanned
            ? "Cloud VLM"
            : "Early Exit Saved"
        : "Output Ready",
      state: isSubmitting
        ? "active"
        : escalated || blocked
          ? "coral"
          : result
            ? "emerald"
            : "idle",
      inputsSummary: result
        ? `Saved ${result.plan.estimated_cost_savings_pct}% cost vs fixed baseline (${result.plan.skipped_components.length} skipped)`
        : "Either exits early with local speech output or escalates via safety verifier.",
      decisionRule: blocked
        ? "Budget gate halted Cloud VLM call and emitted explicit uncertainty warning."
        : escalated || vlmPlanned
          ? "Invoked Cloud VLM contextual reasoner and verified final safety constraints."
          : "Early termination succeeded locally with zero cloud tokens spent.",
      confidenceLabel: result?.verification.safety_gate_satisfied
        ? "Safety Gate Verified"
        : "Safety Notice Emitted",
      latencyLabel: verifierStage ? `${verifierStage.measured_ms.toFixed(1)} ms` : "< 1.0 ms",
    },
  ];

  const activeStage = steps.find((s) => s.id === selectedStageId) || null;

  const nodeStyle = (step: StageDetailView, idx: number) => {
    const baseHover =
      "cursor-pointer transition-all duration-500 ease-out [transform-style:preserve-3d] hover:border-emerald-400/60 hover:[transform:translateY(-3px)_translateZ(10px)] active:scale-[0.98]";
    const selectedRing =
      selectedStageId === step.id
        ? "ring-2 ring-emerald-400/70 ring-offset-2 ring-offset-[#11131A] [transform:translateY(-2px)_translateZ(12px)]"
        : "";

    if (idx >= litCount && (isSubmitting || result)) {
      return `${baseHover} ${selectedRing} border-white/[0.06] bg-[#08090D] text-slate-500 opacity-55 [transform:translateZ(-4px)]`;
    }

    switch (step.state) {
      case "active":
        return `${baseHover} ${selectedRing} border-emerald-400/70 bg-emerald-500/20 text-emerald-300 shadow-[0_8px_22px_-8px_rgba(16,185,129,0.45)]`;
      case "emerald":
        return `${baseHover} ${selectedRing} border-emerald-500/45 bg-emerald-500/10 text-emerald-300 shadow-[0_6px_18px_-8px_rgba(16,185,129,0.35)]`;
      case "amber":
        return `${baseHover} ${selectedRing} border-amber-500/45 bg-amber-500/10 text-amber-300 shadow-[0_6px_18px_-8px_rgba(245,158,11,0.35)]`;
      case "coral":
        return `${baseHover} ${selectedRing} border-rose-500/45 bg-rose-500/15 text-rose-300 shadow-[0_6px_18px_-8px_rgba(244,63,94,0.35)]`;
      default:
        return `${baseHover} ${selectedRing} border-white/[0.08] bg-[#08090D] text-slate-400`;
    }
  };

  const connectorStroke = (step: StageDetailView, idx: number) => {
    if (idx + 1 >= litCount) return "#334155";
    if (step.state === "coral") return "#F43F5E";
    if (step.state === "amber") return "#F59E0B";
    return "#10B981";
  };

  return (
    <div
      aria-label="Interactive Adaptive Inference Flowchart"
      className="perspective-[1200px] spatial-card-3d mb-6 rounded-2xl border border-white/[0.08] bg-[#11131A] p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Interactive Decision Flowchart
          </span>
          <span className="hidden rounded-full bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-400 sm:inline-block">
            Click any stage to inspect
          </span>
        </div>
        <span className="font-mono text-[11px] text-emerald-400">
          {litCount > 0 && litCount < 6
            ? `Highlighting stage ${litCount}/6...`
            : result
              ? `Pathway: ${result.plan.pathway_name}`
              : "Ready · Tap a node or scenario"}
        </span>
      </div>

      {/* Horizontal 6-Node Flowchart with Steady Final SVG Connectors */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:flex lg:items-center lg:gap-1">
        {steps.map((step, idx) => (
          <React.Fragment key={step.id}>
            <button
              type="button"
              onClick={() =>
                setSelectedStageId((prev) => (prev === step.id ? null : step.id))
              }
              aria-expanded={selectedStageId === step.id}
              className={`min-w-0 flex-1 rounded-xl border px-3 py-2.5 text-left ${nodeStyle(
                step,
                idx
              )}`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[10px] text-slate-400">
                  0{step.index}
                </span>
                <span className="font-mono text-[10px] opacity-80">
                  {selectedStageId === step.id ? "OPEN" : step.latencyLabel}
                </span>
              </div>
              <div className="mt-0.5 truncate font-sans text-xs font-semibold text-white">
                {step.label}
              </div>
              <div className="mt-0.5 truncate font-mono text-[10px]">
                {step.detail}
              </div>
            </button>

            {idx < steps.length - 1 && (
              <div aria-hidden="true" className="hidden shrink-0 items-center lg:flex">
                <svg
                  width="26"
                  height="16"
                  viewBox="0 0 26 16"
                  fill="none"
                  className="overflow-visible"
                >
                  <line
                    x1="0"
                    y1="8"
                    x2="20"
                    y2="8"
                    stroke={connectorStroke(step, idx)}
                    strokeWidth="2"
                    className="transition-colors duration-300"
                  />
                  <path
                    d="M17 3.5L22 8L17 12.5"
                    stroke={connectorStroke(step, idx)}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            )}
          </React.Fragment>
        ))}
      </div>

      {/* Floating Explanation Card Directly Underneath Clicked Node */}
      {activeStage && (
        <div
          role="region"
          aria-label={`${activeStage.label} stage details`}
          className="animate-fade-slide-up mt-4 rounded-xl border border-emerald-500/30 bg-[#08090D] p-4 shadow-[0_14px_34px_-10px_rgba(0,0,0,0.75)] transition-all duration-500 ease-out"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
            <div className="flex items-center gap-2.5">
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
                STAGE 0{activeStage.index}
              </span>
              <h4 className="font-sans text-sm font-bold text-white">
                {activeStage.label}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setSelectedStageId(null)}
              className="rounded-lg bg-white/5 px-2.5 py-1 font-mono text-[10px] text-slate-300 transition hover:bg-white/10 hover:text-white active:scale-[0.98]"
            >
              Close ×
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0 break-words">
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Exact Inputs
              </div>
              <p className="mt-1 break-words leading-relaxed text-slate-200">
                {activeStage.inputsSummary}
              </p>
            </div>

            <div className="min-w-0 break-words">
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Decision Rule
              </div>
              <p className="mt-1 break-words leading-relaxed text-slate-200">
                {activeStage.decisionRule}
              </p>
            </div>

            <div className="min-w-0 break-words">
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Confidence / Gate
              </div>
              <p className="mt-1 break-words font-mono font-semibold text-emerald-400">
                {activeStage.confidenceLabel}
              </p>
            </div>

            <div className="min-w-0 break-words">
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Latency Contribution
              </div>
              <p className="mt-1 font-mono text-base font-bold text-white">
                {activeStage.latencyLabel}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
