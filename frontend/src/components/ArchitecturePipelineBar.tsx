import React, { useEffect, useRef, useState } from "react";
import type { TaskExecutionResponse } from "../types/a11yroute";

interface ArchitecturePipelineBarProps {
  result: TaskExecutionResponse | null;
  isSubmitting: boolean;
  transitionKey?: number;
}

export function hasResultDetection(result: TaskExecutionResponse | null): boolean {
  if (!result) return false;
  const verifiedObjects = (result.vision_output?.detections || []).filter(
    (d) => d.verified_local !== false
  ).length;
  const uncertainObjects = result.vision_output?.uncertain_count ?? 0;
  const detectedLines = result.ocr_output?.line_count ?? 0;
  const providerMode = result.vlm_output?.provider_mode;
  const hasRemoteVlm = Boolean(
    providerMode &&
      providerMode !== "local_evidence_synthesizer" &&
      providerMode !== "local_offline_fallback"
  );
  const hasOfflineFinding =
    providerMode === "local_offline_fallback" &&
    (verifiedObjects > 0 || detectedLines > 0 || uncertainObjects > 0);
  return (
    verifiedObjects > 0 ||
    detectedLines > 0 ||
    hasRemoteVlm ||
    hasOfflineFinding
  );
}

type StageId =
  | "input"
  | "complexity"
  | "graph"
  | "execution"
  | "confidence"
  | "termination";

function formatHumanLabel(raw: string): string {
  return raw
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const STAGE_FRIENDLY_NAMES: Record<string, string> = {
  fast_heuristic_triage: "Quick Check",
  yolov8n_detector: "Obstacle Vision",
  paddleocr_reader: "Text Reader",
  vlm_contextual_reasoner: "Deep Assistant",
  safety_policy_verifier: "Safety Check",
};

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
  transitionKey,
}) => {
  const [selectedStageId, setSelectedStageId] = useState<StageId | null>(null);
  const [litCount, setLitCount] = useState<number>(result ? 6 : 0);
  const [isTransitionPlaying, setIsTransitionPlaying] = useState<boolean>(false);
  const lastAnimatedIdRef = useRef<string | null>(null);
  const lastAnimatedKeyRef = useRef<number>(0);

  // Play the 3D step 1 -> step 6 transition ONLY when an object/text/VLM detection
  // occurs (or transitionKey increments on a new non-stationary detection).
  // Empty scans or stationary scenes remain calm without replaying 1 -> 6.
  useEffect(() => {
    const taskId = result?.task_id ?? null;
    if (!taskId) {
      setIsTransitionPlaying(false);
      setLitCount(0);
      return;
    }

    if (transitionKey !== undefined) {
      if (transitionKey <= 0 || transitionKey === lastAnimatedKeyRef.current) {
        setIsTransitionPlaying(false);
        setLitCount(6);
        return;
      }
      lastAnimatedKeyRef.current = transitionKey;
    } else {
      if (lastAnimatedIdRef.current === taskId) {
        setIsTransitionPlaying(false);
        setLitCount(6);
        return;
      }
      lastAnimatedIdRef.current = taskId;
      if (!hasResultDetection(result)) {
        setIsTransitionPlaying(false);
        setLitCount(6);
        return;
      }
    }

    setIsTransitionPlaying(true);
    setLitCount(1);
    const timers = [1, 2, 3, 4, 5].map((step) =>
      window.setTimeout(() => {
        setLitCount(step + 1);
        if (step === 5) {
          setIsTransitionPlaying(false);
        }
      }, step * 180)
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [result, transitionKey]);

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
      state: isTransitionPlaying && isSubmitting ? "active" : result ? "emerald" : "idle",
      inputsSummary: result
        ? `${formatHumanLabel(result.environment)} scene · ${
            result.has_image ? "Camera frame attached" : "Text request"
          }`
        : "Live camera view, user question, and surroundings.",
      decisionRule:
        "Checks image clarity and lighting before choosing the right assistant.",
      confidenceLabel: result?.has_image ? "Frame Ready" : "Request Ready",
      latencyLabel: "0.5 ms",
    },
    {
      id: "complexity",
      index: 2,
      label: "Scene Check",
      detail: result
        ? `${Math.round(result.profile.complexity_score * 100)}% (${formatHumanLabel(result.profile.complexity_level)})`
        : "Difficulty & Safety",
      state: isTransitionPlaying && isSubmitting ? "active" : result ? "emerald" : "idle",
      inputsSummary: result
        ? `Goal: ${formatHumanLabel(result.profile.task_category)} · Needs: ${result.profile.required_capabilities
            .map(formatHumanLabel)
            .join(", ")}`
        : "Checks what the user needs and whether the scene is dark or urgent.",
      decisionRule: result
        ? result.profile.factors[0]?.reason ||
          `Difficulty ${Math.round(result.profile.complexity_score * 100)}%, Safety priority: ${formatHumanLabel(result.risk.risk_level)}`
        : "Scores scene difficulty and safety priority to avoid slow cloud calls.",
      confidenceLabel: result
        ? `Safety Risk ${Math.round(result.risk.risk_score * 100)}%`
        : "Safety Check Ready",
      latencyLabel: triageStage ? `${triageStage.measured_ms.toFixed(1)} ms` : "~2.0 ms",
    },
    {
      id: "graph",
      index: 3,
      label: "Smart Route",
      detail: result ? `${result.plan.nodes.length} Active Steps` : "Route Selection",
      state: isTransitionPlaying && isSubmitting ? "active" : result ? "emerald" : "idle",
      inputsSummary: result
        ? `Power mode: ${formatHumanLabel(result.budget.tier)} (${result.budget.max_latency_ms} ms limit) · ${result.plan.pathway_name}`
        : "Matches scene needs to your current speed and battery setting.",
      decisionRule: result
        ? `Skipped ${result.plan.skipped_components.length} unnecessary step${
            result.plan.skipped_components.length === 1 ? "" : "s"
          } to keep guidance fast.`
        : "Selects only the steps needed to answer quickly and save battery.",
      confidenceLabel: result?.verification.plan_valid
        ? "Route Verified"
        : "Route Matched",
      latencyLabel: result ? `${result.orchestration_latency_ms.toFixed(1)} ms` : "~1.0 ms",
    },
    {
      id: "execution",
      index: 4,
      label: "Visual Scan",
      detail: result
        ? `${result.actual_total_latency_ms.toFixed(0)} ms`
        : "Vision / Text",
      state:
        isTransitionPlaying && isSubmitting
          ? "active"
          : result?.ocr_output && !result?.vision_output
            ? "amber"
            : result
              ? "emerald"
              : "idle",
      inputsSummary: result
        ? `Ran: ${
            result.execution_stages
              .filter((s) => s.status.includes("executed"))
              .map((s) => STAGE_FRIENDLY_NAMES[s.component_id] || s.component_name)
              .join(" → ") || "quick check"
          }`
        : "Runs fast on-device obstacle vision or label text reading.",
      decisionRule:
        "Answers directly on the device whenever possible without waiting on the cloud.",
      confidenceLabel: visionConfPct
        ? `Object Match ${visionConfPct}`
        : ocrConfPct
          ? `Text Clarity ${ocrConfPct}`
          : result?.vlm_output
            ? `Assistant ${Math.round(result.vlm_output.confidence * 100)}%`
            : "Ready on Device",
      latencyLabel: result ? `${modelExecMs.toFixed(1)} ms` : "~45 ms",
    },
    {
      id: "confidence",
      index: 5,
      label: "Quality Check",
      detail: result
        ? escalated || blocked
          ? "Needs Double-Check"
          : "Clear Result"
        : "Clarity Check",
      state:
        isTransitionPlaying && isSubmitting
          ? "active"
          : escalated || blocked
            ? "coral"
            : result
              ? "amber"
              : "idle",
      inputsSummary: result
        ? visionConfPct
          ? `Best Object Match: ${visionConfPct}`
          : ocrConfPct
            ? `Average Text Clarity: ${ocrConfPct}`
            : "Checked scene clarity and safety flags"
        : "Verifies that local vision and text results are clear enough to trust.",
      decisionRule: result
        ? escalated
          ? "Local scan was uncertain, so the deep assistant double-checked the scene."
          : blocked
            ? "Battery Saver kept the answer local and added a safety caution."
            : "Local vision passed the clarity check cleanly."
        : "Only asks the deep assistant for help when local clarity is low.",
      confidenceLabel: escalated
        ? "Escalated for Clarity"
        : blocked
          ? "Capped by Battery Mode"
          : "Clarity Passed",
      latencyLabel: "< 0.5 ms",
    },
    {
      id: "termination",
      index: 6,
      label: "Final Guidance",
      detail: result
        ? blocked
          ? "Battery Capped"
          : escalated || vlmPlanned
            ? "Deep Verified"
            : "Fast Local Exit"
        : "Voice Ready",
      state:
        isTransitionPlaying && isSubmitting
          ? "active"
          : escalated || blocked
            ? "coral"
            : result
              ? "emerald"
              : "idle",
      inputsSummary: result
        ? `Saved ${result.plan.estimated_cost_savings_pct}% battery vs. standard cloud (${result.plan.skipped_components.length} skipped)`
        : "Delivers spoken guidance directly or completes a safety double-check.",
      decisionRule: blocked
        ? "Kept execution under the Battery Saver limit and spoke a clear caution."
        : escalated || vlmPlanned
          ? "Completed deep scene check and verified safety guidance."
          : "Finished locally with clear spoken guidance and zero cloud delay.",
      confidenceLabel: result?.verification.safety_gate_satisfied
        ? "Safety Verified"
        : "Caution Added",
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

    if (isTransitionPlaying && idx >= litCount) {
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
    if (isTransitionPlaying && idx + 1 >= litCount) return "#334155";
    if (!result && !isTransitionPlaying) return "#334155";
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
          <span className="font-sans text-xs font-semibold text-slate-300">
            Decision Flow
          </span>
          <span className="hidden rounded-full bg-white/5 px-2.5 py-0.5 font-sans text-xs text-slate-400 sm:inline-block">
            Tap any step for details
          </span>
        </div>
        <span className="font-sans text-xs font-medium text-emerald-400">
          {isTransitionPlaying && litCount > 0 && litCount <= 6
            ? `Checking step ${litCount} of 6...`
            : result
              ? `Route: ${result.plan.pathway_name}`
              : "Ready · Tap a step or run a scenario"}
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
                <span className="font-sans text-xs font-medium tabular-nums text-slate-400">
                  0{step.index}
                </span>
                <span className="font-sans text-xs tabular-nums opacity-85">
                  {selectedStageId === step.id ? "Open" : step.latencyLabel}
                </span>
              </div>
              <div className="mt-0.5 truncate font-sans text-sm font-semibold text-white">
                {step.label}
              </div>
              <div className="mt-0.5 truncate font-sans text-xs opacity-90">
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
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-sans text-xs font-medium tabular-nums text-emerald-400">
                Step 0{activeStage.index}
              </span>
              <h4 className="font-sans text-sm font-semibold text-white">
                {activeStage.label}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setSelectedStageId(null)}
              className="rounded-lg bg-white/5 px-2.5 py-1 font-sans text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white active:scale-[0.98]"
            >
              Close ×
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0 break-words">
              <div className="font-sans text-xs font-medium text-slate-400">
                What Was Checked
              </div>
              <p className="mt-1 break-words font-sans text-xs leading-relaxed text-slate-200">
                {activeStage.inputsSummary}
              </p>
            </div>

            <div className="min-w-0 break-words">
              <div className="font-sans text-xs font-medium text-slate-400">
                Why This Happened
              </div>
              <p className="mt-1 break-words font-sans text-xs leading-relaxed text-slate-200">
                {activeStage.decisionRule}
              </p>
            </div>

            <div className="min-w-0 break-words">
              <div className="font-sans text-xs font-medium text-slate-400">
                Result Status
              </div>
              <p className="mt-1 break-words font-sans text-sm font-semibold text-emerald-400">
                {activeStage.confidenceLabel}
              </p>
            </div>

            <div className="min-w-0 break-words">
              <div className="font-sans text-xs font-medium text-slate-400">
                Step Time
              </div>
              <p className="mt-1 font-sans text-base font-semibold tabular-nums text-white">
                {activeStage.latencyLabel}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
