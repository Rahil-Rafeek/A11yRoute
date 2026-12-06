import React from "react";
import type {
  PlanNode,
  StageExecutionResult,
  TaskExecutionResponse,
} from "../types/a11yroute";

interface RoutingLedgerPanelProps {
  result: TaskExecutionResponse | null;
  isSubmitting: boolean;
}

interface DecisionNodeSpec {
  id: string;
  stepTitle: string;
  modelSubtitle: string;
  baselineMsLabel: string;
  defaultTone: "emerald" | "amber" | "coral";
}

const DECISION_NODES: DecisionNodeSpec[] = [
  {
    id: "yolov8n_detector",
    stepTitle: "Obstacle & Object Vision",
    modelSubtitle: "Detects vehicles, people, and nearby hazards",
    baselineMsLabel: "~45 ms",
    defaultTone: "emerald",
  },
  {
    id: "paddleocr_reader",
    stepTitle: "Text & Label Reader",
    modelSubtitle: "Reads signs, doors, and medicine labels",
    baselineMsLabel: "~40 ms",
    defaultTone: "amber",
  },
  {
    id: "vlm_contextual_reasoner",
    stepTitle: "Deep Scene Assistant",
    modelSubtitle: "Detailed safety check for complex scenes",
    baselineMsLabel: "~1,800 ms",
    defaultTone: "coral",
  },
];

function formatProviderName(mode?: string): string {
  if (!mode) return "Deep assistant";
  if (mode === "gemini_api" || mode === "openrouter_api") {
    return "Cloud scene assistant";
  }
  if (mode === "local_evidence_synthesizer") {
    return "On-device summary";
  }
  if (mode === "local_offline_fallback") {
    return "Offline backup";
  }
  return mode.replace(/_/g, " ");
}

function buildPlainEnglishDecision(result: TaskExecutionResponse): string {
  const latency = Math.round(result.actual_total_latency_ms);
  const costSaved =
    result.baseline_comparison?.cost_savings_pct ??
    result.plan.estimated_cost_savings_pct;
  const yoloRan = Boolean(result.vision_output);
  const ocrRan = Boolean(result.ocr_output);
  const vlmStage = result.execution_stages.find(
    (s) => s.component_id === "vlm_contextual_reasoner"
  );
  const vlmRan = Boolean(
    vlmStage && (vlmStage.status === "executed" || vlmStage.status === "escalated_executed")
  );

  const isOfflineFailover =
    vlmStage?.status === "skipped_offline" ||
    result.vlm_output?.provider_mode === "local_offline_fallback";

  if (isOfflineFailover) {
    return `Offline mode active: answered directly on the device in ${latency} ms without internet.`;
  }

  if (result.plan.escalation_blocked_by_budget) {
    return `Kept execution under the Battery Saver ${latency} ms limit and added a clear safety caution.`;
  }

  if (result.plan.escalated_at_runtime) {
    return `Local scan was uncertain, so A11yRoute automatically ran a deeper safety check (${latency} ms).`;
  }

  if (vlmRan && yoloRan) {
    return `Complex scene triggered both obstacle vision and deep safety verification in ${latency} ms.`;
  }

  if (yoloRan && ocrRan && !vlmRan) {
    return `Obstacle vision and text reading solved the scene locally in ${latency} ms, saving ${costSaved}% battery.`;
  }

  if (yoloRan && !vlmRan) {
    const detections = result.vision_output?.detections || [];
    const topLabels = detections
      .slice(0, 2)
      .map((d) => d.label)
      .join(" & ");
    const targetPhrase = topLabels
      ? `${topLabels} (${detections.length} found)`
      : "surroundings ahead";
    return `Checked ${targetPhrase} locally in ${latency} ms, skipping heavier steps to save ${costSaved}% battery.`;
  }

  if (ocrRan && !vlmRan) {
    const lineCount = result.ocr_output?.line_count ?? 0;
    return `Read ${lineCount} line${lineCount === 1 ? "" : "s"} of text locally in ${latency} ms, saving ${costSaved}% battery.`;
  }

  return `Completed smart routing in ${latency} ms, saving ${costSaved}% battery compared to always using the cloud.`;
}

export const RoutingLedgerPanel: React.FC<RoutingLedgerPanelProps> = ({
  result,
  isSubmitting,
}) => {
  const nodeMap = new Map<string, PlanNode>(
    (result?.plan.nodes || []).map((n) => [n.component_id, n])
  );
  const stageMap = new Map<string, StageExecutionResult>(
    (result?.execution_stages || []).map((s) => [s.component_id, s])
  );

  const verifierStage = stageMap.get("safety_policy_verifier");
  const isEscalatedOrBlocked =
    Boolean(result?.plan.escalated_at_runtime) ||
    Boolean(result?.plan.escalation_blocked_by_budget) ||
    result?.risk.risk_level === "high" ||
    result?.risk.risk_level === "critical";

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-4">
      <div className="min-w-0">
        <div className="mb-3 flex items-center justify-between">
          <span className="font-sans text-xs font-semibold text-slate-300">
            Active Assistants
          </span>
          {isSubmitting && (
            <span className="animate-pulse font-sans text-xs font-medium text-emerald-400">
              Checking...
            </span>
          )}
        </div>

        {/* Visual 3-Node Cards */}
        <div className="space-y-3">
          {DECISION_NODES.map((spec) => {
            const node = nodeMap.get(spec.id);
            const stage = stageMap.get(spec.id);
            const hasResult = Boolean(result);
            const isSkipped = hasResult && !node && !stage;
            const status = stage?.status;
            const isBlocked = status === "blocked_by_budget";
            const isOfflineNode = status === "skipped_offline";
            const isEscalated =
              !isOfflineNode &&
              (Boolean(node?.triggered_by_escalation) || status === "escalated_executed");
            const isActiveVlm =
              !isOfflineNode &&
              spec.id === "vlm_contextual_reasoner" &&
              hasResult &&
              !isSkipped;

            let cardClasses =
              "border-white/[0.08] bg-[#08090D] text-white";
            let pillClasses = "bg-white/5 text-slate-400";
            let pillText = `Standby · ${spec.baselineMsLabel}`;

            if (isSkipped) {
              cardClasses = "border-white/[0.05] bg-[#08090D]/60 opacity-55";
              pillClasses = "bg-white/5 text-slate-400";
              pillText = "Skipped";
            } else if (isOfflineNode) {
              cardClasses = "border-amber-500/40 bg-amber-500/10";
              pillClasses = "bg-amber-500 text-slate-950 font-medium";
              pillText = "Offline fallback";
            } else if (isBlocked) {
              cardClasses = "border-rose-500/40 bg-rose-500/10";
              pillClasses = "bg-rose-500/20 text-rose-300";
              pillText = "Budget capped";
            } else if (isEscalated || isActiveVlm) {
              cardClasses = "border-rose-500/40 bg-rose-500/10";
              pillClasses = "bg-rose-500 text-white font-medium";
              pillText = `Escalated · ${stage ? `${stage.measured_ms.toFixed(0)} ms` : spec.baselineMsLabel}`;
            } else if (hasResult) {
              if (spec.defaultTone === "amber") {
                cardClasses = "border-amber-500/40 bg-amber-500/10";
                pillClasses = "bg-amber-500 text-slate-950 font-medium";
                pillText = `Active · ${stage ? `${stage.measured_ms.toFixed(0)} ms` : spec.baselineMsLabel}`;
              } else {
                cardClasses = "border-emerald-500/40 bg-emerald-500/10";
                pillClasses = "bg-emerald-500 text-slate-950 font-medium";
                pillText = `Active · ${stage ? `${stage.measured_ms.toFixed(0)} ms` : spec.baselineMsLabel}`;
              }
            }

            let detailLine = spec.modelSubtitle;
            if (!isSkipped && hasResult) {
              if (spec.id === "yolov8n_detector" && result?.vision_output) {
                const count = result.vision_output.object_count;
                const top = result.vision_output.detections[0];
                detailLine = top
                  ? `Detected ${count} object${count === 1 ? "" : "s"} (${top.label} ${Math.round(top.confidence * 100)}%)`
                  : "Scanned frame (0 high-confidence objects found)";
              } else if (spec.id === "paddleocr_reader" && result?.ocr_output) {
                detailLine = `Extracted ${result.ocr_output.line_count} readable text line${result.ocr_output.line_count === 1 ? "" : "s"}`;
              } else if (spec.id === "vlm_contextual_reasoner") {
                if (isOfflineNode) {
                  detailLine =
                    "Offline backup active — answered locally without cloud connection";
                } else if (isBlocked) {
                  detailLine = "Paused to honor Battery Saver latency limit";
                } else if (result?.vlm_output) {
                  const verifierNote = verifierStage
                    ? " · Safety Check passed"
                    : "";
                  detailLine = `${formatProviderName(result.vlm_output.provider_mode)}${verifierNote}`;
                }
              }
            }

            return (
              <div
                key={spec.id}
                className={`min-w-0 break-words rounded-xl border p-3.5 transition-all duration-300 ${cardClasses}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 font-sans text-sm font-semibold text-white">
                    {spec.stepTitle}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 font-sans text-xs font-medium tabular-nums ${pillClasses}`}
                  >
                    {pillText}
                  </span>
                </div>
                <p className="mt-1 break-words font-sans text-xs leading-relaxed text-slate-300">
                  {detailLine}
                </p>
              </div>
            );
          })}
        </div>

        {/* Plain-English Summary Box */}
        <div
          className={`mt-4 min-w-0 break-words rounded-xl border p-4 ${
            isEscalatedOrBlocked
              ? "border-rose-500/30 bg-rose-500/10"
              : "border-emerald-500/30 bg-emerald-500/10"
          }`}
        >
          <div
            className={`mb-1 font-sans text-xs font-semibold ${
              isEscalatedOrBlocked ? "text-rose-400" : "text-emerald-400"
            }`}
          >
            Why A11yRoute Chose This Path
          </div>
          <p className="break-words font-sans text-sm leading-relaxed text-white">
            {result
              ? buildPlainEnglishDecision(result)
              : isSubmitting
                ? "Checking scene and selecting the fastest safe route..."
                : "Click a test scenario or run the router to inspect live node selection."}
          </p>
        </div>
      </div>

      {/* Compact Pathway Verification Summary Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 font-sans text-xs text-slate-400">
        <span className="truncate font-medium text-slate-300">
          {result ? result.plan.pathway_name : "Ready to route"}
        </span>
        <span className="shrink-0 font-medium tabular-nums text-emerald-400">
          {result
            ? `${result.plan.nodes.length} steps · ${result.actual_total_latency_ms.toFixed(0)} ms`
            : "Adaptive Mode"}
        </span>
      </div>
    </div>
  );
};
