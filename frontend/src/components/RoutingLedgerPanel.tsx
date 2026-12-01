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
}

const DECISION_NODES: DecisionNodeSpec[] = [
  {
    id: "yolov8n_detector",
    stepTitle: "Node 1: Fast Object Check",
    modelSubtitle: "Local YOLOv8",
    baselineMsLabel: "45ms",
  },
  {
    id: "paddleocr_reader",
    stepTitle: "Node 2: Text Reader",
    modelSubtitle: "Local OCR",
    baselineMsLabel: "40ms",
  },
  {
    id: "vlm_contextual_reasoner",
    stepTitle: "Node 3: Deep Cloud AI",
    modelSubtitle: "Cloud VLM",
    baselineMsLabel: "1,800ms",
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
    return `Local checks had low confidence on this unclear view, and Battery Saver blocked Deep Cloud AI to keep total latency at ${latency} ms. A safety caution was added automatically.`;
  }

  if (result.plan.escalated_at_runtime) {
    return `Local vision detected uncertainty in this scene, so A11yRoute automatically escalated to Deep Cloud AI (${latency} ms) to keep the wearer safe.`;
  }

  if (vlmRan && yoloRan) {
    return `High scene complexity triggered Object Check + Deep Cloud AI together in ${latency} ms while skipping unnecessary OCR.`;
  }

  if (yoloRan && ocrRan && !vlmRan) {
    return `Detected objects and read visible sign text locally in ${latency} ms. Skipped Cloud AI to save ${costSaved}% battery and compute cost.`;
  }

  if (yoloRan && !vlmRan) {
    const detections = result.vision_output?.detections || [];
    const topLabels = detections
      .slice(0, 2)
      .map((d) => d.label)
      .join(" & ");
    const targetPhrase = topLabels
      ? `${topLabels} (${detections.length} item${detections.length === 1 ? "" : "s"})`
      : "the scene";
    return `Detected ${targetPhrase} locally in ${latency} ms. Skipped Text Reader and Cloud AI to protect safety and save ${costSaved}% battery.`;
  }

  if (ocrRan && !vlmRan) {
    const lineCount = result.ocr_output?.line_count ?? 0;
    return `Extracted ${lineCount} line${lineCount === 1 ? "" : "s"} of text locally in ${latency} ms. Skipped Object Check and Cloud AI to save ${costSaved}% battery.`;
  }

  return `Completed adaptive routing in ${latency} ms, saving ${costSaved}% battery compared to always calling Cloud AI.`;
}

export const RoutingLedgerPanel: React.FC<RoutingLedgerPanelProps> = ({
  result,
  isSubmitting,
}) => {
  const [showTechnicalTrace, setShowTechnicalTrace] = useState(false);
  const [expandedStageId, setExpandedStageId] = useState<string | null>(null);
  const [copiedOcr, setCopiedOcr] = useState(false);

  const nodeMap = new Map<string, PlanNode>(
    (result?.plan.nodes || []).map((n) => [n.component_id, n])
  );
  const stageMap = new Map<string, StageExecutionResult>(
    (result?.execution_stages || []).map((s) => [s.component_id, s])
  );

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
    <div className="flex h-full flex-col justify-between p-5">
      <div>
        <div className="mb-3 flex items-center justify-between">
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
            Adaptive Decision Flow
          </span>
          {isSubmitting && (
            <span className="animate-pulse-line font-mono text-[11px] uppercase text-[#FACC15]">
              Routing...
            </span>
          )}
        </div>

        <div className="flex flex-col">
          {DECISION_NODES.map((spec, idx) => {
            const node = nodeMap.get(spec.id);
            const stage = stageMap.get(spec.id);
            const hasResult = Boolean(result);
            const isSkipped = hasResult && !node && !stage;
            const status = stage?.status;
            const isBlocked = status === "blocked_by_budget";
            const isEscalated =
              Boolean(node?.triggered_by_escalation) || status === "escalated_executed";
            const isActiveVlmHighRisk =
              spec.id === "vlm_contextual_reasoner" &&
              hasResult &&
              !isSkipped &&
              (isEscalated || isBlocked || isEscalatedOrBlocked);
            const isActiveLocal =
              hasResult && !isSkipped && !isBlocked && !isActiveVlmHighRisk;

            let cardClasses = "border-[#FACC15] bg-[#121215] text-[#FAFAFA]";
            let badgeText = `STANDBY · ${spec.baselineMsLabel}`;
            let badgeClasses = "bg-zinc-900 text-zinc-300";

            if (isSkipped) {
              cardClasses = "border-[#FACC15]/35 bg-[#09090B] opacity-55";
              badgeText = "SKIPPED · SAVED BATTERY";
              badgeClasses = "bg-zinc-900 text-zinc-400";
            } else if (isBlocked) {
              cardClasses = "border-2 border-[#EF4444] bg-[#EF4444]/15";
              badgeText = "BLOCKED · BATTERY SAVER";
              badgeClasses = "bg-[#EF4444] text-white font-semibold";
            } else if (isEscalated || isActiveVlmHighRisk) {
              cardClasses = "border-2 border-[#EF4444] bg-[#EF4444]/15";
              badgeText = `ESCALATED · ${stage ? `${stage.measured_ms.toFixed(0)} ms` : spec.baselineMsLabel}`;
              badgeClasses = "bg-[#EF4444] text-white font-semibold";
            } else if (isActiveLocal) {
              cardClasses = "border-2 border-[#FACC15] bg-[#121215]";
              badgeText = `ACTIVE · ${stage ? `${stage.measured_ms.toFixed(0)} ms` : spec.baselineMsLabel}`;
              badgeClasses = "bg-[#FACC15] text-black font-semibold";
            }

            let detailLine = `${spec.modelSubtitle} — ${spec.baselineMsLabel}`;
            if (isActiveLocal && spec.id === "yolov8n_detector" && result?.vision_output) {
              const count = result.vision_output.object_count;
              const top = result.vision_output.detections[0];
              detailLine = top
                ? `Found ${count} object${count === 1 ? "" : "s"} (${top.label} ${Math.round(top.confidence * 100)}%) in ${stage?.measured_ms.toFixed(0) ?? result.vision_output.inference_ms}ms`
                : `Checked image in ${stage?.measured_ms.toFixed(0) ?? result.vision_output.inference_ms}ms (0 clear objects)`;
            } else if (
              isActiveLocal &&
              spec.id === "paddleocr_reader" &&
              result?.ocr_output
            ) {
              detailLine = `Extracted ${result.ocr_output.line_count} text line${result.ocr_output.line_count === 1 ? "" : "s"} in ${stage?.measured_ms.toFixed(0) ?? result.ocr_output.inference_ms}ms`;
            } else if (
              (isEscalated || isActiveLocal) &&
              spec.id === "vlm_contextual_reasoner" &&
              result?.vlm_output
            ) {
              detailLine = `Deep reasoning complete (${result.vlm_output.provider_mode})`;
            } else if (isBlocked) {
              detailLine = "Needs Cloud AI, paused to stay under Battery Saver cap";
            }

            return (
              <React.Fragment key={spec.id}>
                <div className={`border p-3.5 transition ${cardClasses}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-sans text-sm font-bold text-[#FAFAFA]">
                        {spec.stepTitle}
                      </div>
                      <div className="font-mono text-[11px] text-[#A1A1AA]">
                        ({spec.modelSubtitle} — {spec.baselineMsLabel})
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${badgeClasses}`}
                    >
                      {badgeText}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#FAFAFA]/90">{detailLine}</p>
                </div>

                {idx < DECISION_NODES.length - 1 && (
                  <div
                    className="flex items-center justify-center py-1"
                    aria-hidden="true"
                  >
                    <div className="flex flex-col items-center leading-none text-[#FACC15]">
                      <span className="h-3 w-[2px] bg-[#FACC15]" />
                      <span className="font-mono text-xs font-bold">↓</span>
                    </div>
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Plain-English Decision Box */}
        <div
          className={`mt-5 border-2 p-4 ${
            isEscalatedOrBlocked
              ? "border-[#EF4444] bg-[#EF4444]/15"
              : "border-[#FACC15] bg-[#121215]"
          }`}
        >
          <div
            className={`mb-1 font-mono text-[11px] font-semibold uppercase tracking-wider ${
              isEscalatedOrBlocked ? "text-[#EF4444]" : "text-[#FACC15]"
            }`}
          >
            {isEscalatedOrBlocked
              ? "Why A11yRoute Escalated / Warned"
              : "Plain-English Decision"}
          </div>
          <p className="font-sans text-sm leading-relaxed text-[#FAFAFA]">
            {isSubmitting
              ? "Checking fast local models first to decide whether Deep Cloud AI is needed..."
              : result
                ? buildPlainEnglishDecision(result)
                : "Click a test scenario on the left to watch A11yRoute choose between fast local AI and Deep Cloud AI."}
          </p>
        </div>
      </div>

      {/* Expandable Technical Trace & Raw JSON Toggle */}
      <div className="mt-5 border-t-[1.5px] border-[#FACC15] pt-3">
        <button
          type="button"
          onClick={() => setShowTechnicalTrace((v) => !v)}
          className="flex w-full items-center justify-between font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA] hover:text-[#FACC15]"
        >
          <span>Show Raw JSON &amp; Technical Trace</span>
          <span>{showTechnicalTrace ? "Hide −" : "Expand +"}</span>
        </button>

        {showTechnicalTrace && (
          <div className="mt-3 space-y-4 border-[1.5px] border-[#FACC15] bg-[#121215] p-3.5 text-xs">
            {!result ? (
              <p className="font-mono text-[11px] text-[#A1A1AA]">
                No execution trace yet. Run a scenario first.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FACC15] pb-2 font-mono text-[11px] text-[#A1A1AA]">
                  <span>PATHWAY: {result.plan.pathway_id}</span>
                  <span>TOTAL: {result.actual_total_latency_ms.toFixed(1)} ms</span>
                </div>

                <div className="divide-y divide-[#FACC15]/40">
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
                          className="flex w-full items-center justify-between gap-2 text-left font-mono text-[11px]"
                        >
                          <span className="font-semibold text-[#FAFAFA]">
                            {stage.component_id}
                          </span>
                          <span className="text-[#A1A1AA]">
                            {stage.status} · {stage.measured_ms.toFixed(1)}ms{" "}
                            <span className="text-[#FACC15]">
                              {isOpen ? "[−]" : "[+]"}
                            </span>
                          </span>
                        </button>
                        {isOpen && (
                          <div className="mt-2 space-y-2">
                            <p className="text-xs text-[#A1A1AA]">{stage.detail}</p>
                            {stage.output && (
                              <pre className="max-h-48 overflow-auto border border-[#FACC15] bg-[#09090B] p-2.5 font-mono text-[10px] text-[#FAFAFA]">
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
                  <div className="border-t border-[#FACC15]/40 pt-2">
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase text-[#FACC15]">
                      <span>OCR Lines ({result.ocr_output.line_count})</span>
                      {result.ocr_output.full_text && (
                        <button
                          type="button"
                          onClick={handleCopyOcr}
                          className="underline hover:text-[#FAFAFA]"
                        >
                          {copiedOcr ? "Copied" : "Copy Text"}
                        </button>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-[#FAFAFA]">
                      {result.ocr_output.full_text || "No text lines detected."}
                    </p>
                  </div>
                )}

                <details className="border-t border-[#FACC15]/40 pt-2">
                  <summary className="cursor-pointer font-mono text-[10px] uppercase text-[#FACC15]">
                    Full Response JSON Payload
                  </summary>
                  <pre className="mt-2 max-h-56 overflow-auto border border-[#FACC15] bg-[#09090B] p-2.5 font-mono text-[10px] text-[#FAFAFA]">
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
