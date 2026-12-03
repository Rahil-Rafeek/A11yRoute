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
    stepTitle: "Node 1: YOLOWorld Vision",
    modelSubtitle: "Spatial object & obstacle scan",
    baselineMsLabel: "~45 ms",
    defaultTone: "emerald",
  },
  {
    id: "paddleocr_reader",
    stepTitle: "Node 2: PP-OCRv4 Reader",
    modelSubtitle: "Signage & dosage extraction",
    baselineMsLabel: "~40 ms",
    defaultTone: "amber",
  },
  {
    id: "vlm_contextual_reasoner",
    stepTitle: "Node 3: Cloud VLM + Verifier",
    modelSubtitle: "Deep contextual safety reasoning",
    baselineMsLabel: "~1,800 ms",
    defaultTone: "coral",
  },
];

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
    return `Offline failover mode active: Cloud VLM skipped cleanly (Node 3: OFFLINE FALLBACK), resolving locally via YOLOWorld + PP-OCRv4 in ${latency} ms.`;
  }

  if (result.plan.escalation_blocked_by_budget) {
    return `Local perception flagged uncertainty, and Battery Saver capped execution at ${latency} ms instead of calling Cloud VLM. An explicit safety caution was surfaced.`;
  }

  if (result.plan.escalated_at_runtime) {
    return `Local perception detected low confidence on this frame, so A11yRoute automatically escalated to Cloud VLM (${latency} ms) and verified safety guidance.`;
  }

  if (vlmRan && yoloRan) {
    return `High complexity triggered YOLOWorld Vision + Cloud VLM in ${latency} ms while pruning unnecessary OCR.`;
  }

  if (yoloRan && ocrRan && !vlmRan) {
    return `YOLOWorld Vision and PP-OCRv4 Reader resolved the scene locally in ${latency} ms. Cloud VLM was skipped, saving ${costSaved}% compute cost.`;
  }

  if (yoloRan && !vlmRan) {
    const detections = result.vision_output?.detections || [];
    const topLabels = detections
      .slice(0, 2)
      .map((d) => d.label)
      .join(" & ");
    const targetPhrase = topLabels
      ? `${topLabels} (${detections.length} detection${detections.length === 1 ? "" : "s"})`
      : "objects ahead";
    return `Local YOLOWorld resolved ${targetPhrase} in ${latency} ms. Skipped PP-OCRv4 and Cloud VLM to protect safety and save ${costSaved}% battery.`;
  }

  if (ocrRan && !vlmRan) {
    const lineCount = result.ocr_output?.line_count ?? 0;
    return `PP-OCRv4 extracted ${lineCount} line${lineCount === 1 ? "" : "s"} locally in ${latency} ms. Skipped YOLOWorld and Cloud VLM, saving ${costSaved}% battery.`;
  }

  return `Completed adaptive routing in ${latency} ms, saving ${costSaved}% battery compared to always calling Cloud VLM.`;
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
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Execution Nodes
          </span>
          {isSubmitting && (
            <span className="animate-pulse font-mono text-[11px] text-emerald-400">
              Routing...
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
            let pillText = `STANDBY · ${spec.baselineMsLabel}`;

            if (isSkipped) {
              cardClasses = "border-white/[0.05] bg-[#08090D]/60 opacity-55";
              pillClasses = "bg-white/5 text-slate-400";
              pillText = "SKIPPED";
            } else if (isOfflineNode) {
              cardClasses = "border-amber-500/40 bg-amber-500/10";
              pillClasses = "bg-amber-500 text-slate-950 font-semibold";
              pillText = "OFFLINE FALLBACK";
            } else if (isBlocked) {
              cardClasses = "border-rose-500/40 bg-rose-500/10";
              pillClasses = "bg-rose-500/20 text-rose-300";
              pillText = "BUDGET CAPPED";
            } else if (isEscalated || isActiveVlm) {
              cardClasses = "border-rose-500/40 bg-rose-500/10";
              pillClasses = "bg-rose-500 text-white font-semibold";
              pillText = `ESCALATED · ${stage ? `${stage.measured_ms.toFixed(0)} ms` : spec.baselineMsLabel}`;
            } else if (hasResult) {
              if (spec.defaultTone === "amber") {
                cardClasses = "border-amber-500/40 bg-amber-500/10";
                pillClasses = "bg-amber-500 text-slate-950 font-semibold";
                pillText = `ACTIVE · ${stage ? `${stage.measured_ms.toFixed(0)} ms` : spec.baselineMsLabel}`;
              } else {
                cardClasses = "border-emerald-500/40 bg-emerald-500/10";
                pillClasses = "bg-emerald-500 text-slate-950 font-semibold";
                pillText = `ACTIVE · ${stage ? `${stage.measured_ms.toFixed(0)} ms` : spec.baselineMsLabel}`;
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
                    "Node 3: OFFLINE FALLBACK — Cloud VLM skipped; local YOLOWorld + PP-OCRv4 active";
                } else if (isBlocked) {
                  detailLine = "Paused to honor Battery Saver latency limit";
                } else if (result?.vlm_output) {
                  const verifierNote = verifierStage
                    ? " · Safety Verifier passed"
                    : "";
                  detailLine = `${result.vlm_output.provider_mode}${verifierNote}`;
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
                    className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${pillClasses}`}
                  >
                    {pillText}
                  </span>
                </div>
                <p className="mt-1 break-words text-xs text-slate-400">{detailLine}</p>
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
            className={`mb-1 font-mono text-[11px] font-semibold uppercase tracking-wider ${
              isEscalatedOrBlocked ? "text-rose-400" : "text-emerald-400"
            }`}
          >
            Why A11yRoute Chose This Path
          </div>
          <p className="break-words font-sans text-sm leading-relaxed text-white">
            {isSubmitting
              ? "Profiling complexity and evaluating confidence gates..."
              : result
                ? buildPlainEnglishDecision(result)
                : "Click a test scenario or run the router to inspect live node selection."}
          </p>
        </div>
      </div>

      {/* Compact Pathway Verification Summary Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 font-mono text-[11px] text-slate-400">
        <span className="truncate">
          {result ? `Path: ${result.plan.pathway_id}` : "Path: awaiting execution"}
        </span>
        <span className="shrink-0 text-emerald-400">
          {result
            ? `${result.plan.nodes.length} nodes · ${result.actual_total_latency_ms.toFixed(0)} ms`
            : "5-Model Registry"}
        </span>
      </div>
    </div>
  );
};
