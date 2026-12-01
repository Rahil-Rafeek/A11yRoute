import React, { useState } from "react";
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
    stepTitle: "Node 1: YOLOv8n Vision",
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

  if (result.plan.escalation_blocked_by_budget) {
    return `Local perception flagged uncertainty, and Battery Saver capped execution at ${latency} ms instead of calling Cloud VLM. An explicit safety caution was surfaced.`;
  }

  if (result.plan.escalated_at_runtime) {
    return `Local perception detected low confidence on this frame, so A11yRoute automatically escalated to Cloud VLM (${latency} ms) and verified safety guidance.`;
  }

  if (vlmRan && yoloRan) {
    return `High complexity triggered YOLOv8n Vision + Cloud VLM in ${latency} ms while pruning unnecessary OCR.`;
  }

  if (yoloRan && ocrRan && !vlmRan) {
    return `YOLOv8n Vision and PP-OCRv4 Reader resolved the scene locally in ${latency} ms. Cloud VLM was skipped, saving ${costSaved}% compute cost.`;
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
    return `Local YOLOv8n resolved ${targetPhrase} in ${latency} ms. Skipped PP-OCRv4 and Cloud VLM to protect safety and save ${costSaved}% battery.`;
  }

  if (ocrRan && !vlmRan) {
    const lineCount = result.ocr_output?.line_count ?? 0;
    return `PP-OCRv4 extracted ${lineCount} line${lineCount === 1 ? "" : "s"} locally in ${latency} ms. Skipped YOLOv8n and Cloud VLM, saving ${costSaved}% battery.`;
  }

  return `Completed adaptive routing in ${latency} ms, saving ${costSaved}% battery compared to always calling Cloud VLM.`;
}

export const RoutingLedgerPanel: React.FC<RoutingLedgerPanelProps> = ({
  result,
  isSubmitting,
}) => {
  const [showDeveloperTrace, setShowDeveloperTrace] = useState(false);
  const [expandedStageId, setExpandedStageId] = useState<string | null>(null);
  const [copiedOcr, setCopiedOcr] = useState(false);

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

  const handleCopyOcr = async () => {
    if (!result?.ocr_output?.full_text) return;
    try {
      await navigator.clipboard.writeText(result.ocr_output.full_text);
      setCopiedOcr(true);
      setTimeout(() => setCopiedOcr(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="flex h-full flex-col justify-between">
      <div>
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
            const isEscalated =
              Boolean(node?.triggered_by_escalation) || status === "escalated_executed";
            const isActiveVlm =
              spec.id === "vlm_contextual_reasoner" && hasResult && !isSkipped;

            let cardClasses =
              "border-white/[0.08] bg-[#08090D] text-white";
            let pillClasses = "bg-white/5 text-slate-400";
            let pillText = `STANDBY · ${spec.baselineMsLabel}`;

            if (isSkipped) {
              cardClasses = "border-white/[0.05] bg-[#08090D]/60 opacity-55";
              pillClasses = "bg-white/5 text-slate-400";
              pillText = "SKIPPED";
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
                if (isBlocked) {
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
                className={`rounded-xl border p-3.5 transition-all duration-300 ${cardClasses}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-sans text-sm font-semibold text-white">
                    {spec.stepTitle}
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${pillClasses}`}
                  >
                    {pillText}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">{detailLine}</p>
              </div>
            );
          })}
        </div>

        {/* Plain-English Summary Box */}
        <div
          className={`mt-4 rounded-xl border p-4 ${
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
          <p className="font-sans text-sm leading-relaxed text-white">
            {isSubmitting
              ? "Profiling complexity and evaluating confidence gates..."
              : result
                ? buildPlainEnglishDecision(result)
                : "Click a test scenario or run the router to inspect live node selection."}
          </p>
        </div>
      </div>

      {/* Prominent Touchable Pill Button -> Slide-Down Telemetry Drawer */}
      <div className="mt-5 border-t border-white/[0.08] pt-4">
        <button
          type="button"
          onClick={() => setShowDeveloperTrace((v) => !v)}
          aria-expanded={showDeveloperTrace}
          className="flex w-full items-center justify-between rounded-full border border-white/15 bg-white/5 px-4 py-2 font-mono text-xs font-medium text-white transition-all duration-150 hover:border-white/25 hover:bg-white/10 active:scale-[0.98]"
        >
          <span>Inspect Execution Trace &amp; JSON</span>
          <span className="text-emerald-400">
            {showDeveloperTrace ? "Close ▲" : "Open ▼"}
          </span>
        </button>

        {showDeveloperTrace && (
          <div className="animate-fade-slide-up mt-3 space-y-3 rounded-xl border border-white/[0.08] bg-[#08090D] p-3.5 text-xs">
            {!result ? (
              <p className="font-mono text-[11px] text-slate-400">
                No execution trace recorded yet. Run a scenario first.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2 font-mono text-[11px] text-slate-400">
                  <span>PATHWAY: {result.plan.pathway_id}</span>
                  <span className="text-emerald-400">
                    {result.actual_total_latency_ms.toFixed(1)} ms total
                  </span>
                </div>

                {/* Routing Graph Edges */}
                {result.plan.edges.length > 0 && (
                  <div className="border-b border-white/[0.08] pb-2.5">
                    <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      Graph Edges
                    </div>
                    <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                      {result.plan.edges.map((edge, idx) => (
                        <span
                          key={idx}
                          className="rounded-lg border border-white/10 bg-[#11131A] px-2 py-0.5 text-slate-300"
                        >
                          {edge.source} → {edge.target}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="divide-y divide-white/[0.06]">
                  {result.execution_stages.map((stage) => {
                    const isOpen = expandedStageId === stage.component_id;
                    return (
                      <div key={stage.component_id} className="py-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedStageId((prev) =>
                              prev === stage.component_id ? null : stage.component_id
                            )
                          }
                          className="flex w-full items-center justify-between gap-2 text-left font-mono text-[11px] transition active:scale-[0.99]"
                        >
                          <span className="font-medium text-white">
                            {stage.component_id}
                          </span>
                          <span className="text-slate-400">
                            {stage.status} · {stage.measured_ms.toFixed(1)}ms{" "}
                            <span className="text-emerald-400">
                              {isOpen ? "[−]" : "[+]"}
                            </span>
                          </span>
                        </button>
                        {isOpen && (
                          <div className="mt-2 space-y-2">
                            <p className="text-xs text-slate-400">{stage.detail}</p>
                            {stage.output && (
                              <pre className="max-h-44 overflow-auto rounded-lg border border-white/[0.08] bg-[#11131A] p-2.5 font-mono text-[10px] text-slate-200">
                                {JSON.stringify(stage.output, null, 2)}
                              </pre>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {result.ocr_output && (
                  <div className="border-t border-white/[0.08] pt-2">
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase text-amber-400">
                      <span>OCR Lines ({result.ocr_output.line_count})</span>
                      {result.ocr_output.full_text && (
                        <button
                          type="button"
                          onClick={handleCopyOcr}
                          className="underline hover:text-white"
                        >
                          {copiedOcr ? "Copied" : "Copy Text"}
                        </button>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-slate-300">
                      {result.ocr_output.full_text || "No readable lines."}
                    </p>
                  </div>
                )}

                <details className="border-t border-white/[0.08] pt-2">
                  <summary className="cursor-pointer font-mono text-[10px] uppercase text-emerald-400">
                    Raw Response JSON
                  </summary>
                  <pre className="mt-2 max-h-52 overflow-auto rounded-lg border border-white/[0.08] bg-[#11131A] p-2.5 font-mono text-[10px] text-slate-200">
                    {JSON.stringify(result, null, 2)}
                  </pre>
                </details>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
