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

const CANONICAL_STAGES: Array<{ id: string; index: string; label: string }> = [
  { id: "fast_heuristic_triage", index: "01", label: "Edge Heuristic Triage" },
  { id: "yolov8n_detector", index: "02", label: "YOLOv8n Vision" },
  { id: "paddleocr_reader", index: "03", label: "RapidOCR PP-OCR" },
  { id: "vlm_contextual_reasoner", index: "04", label: "VLM Escalation" },
  { id: "safety_policy_verifier", index: "05", label: "Safety Verifier" },
];

export const RoutingLedgerPanel: React.FC<RoutingLedgerPanelProps> = ({
  result,
  isSubmitting,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedOcr, setCopiedOcr] = useState(false);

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

  if (isSubmitting) {
    return (
      <section className="p-6 sm:p-8">
        <div className="mb-4 border-b border-[#181816] pb-3">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#D9381E]">
            TIMETABLE / EXECUTING PIPELINE
          </span>
          <h2 className="mt-1 font-serif text-2xl italic text-[#181816]">
            Evaluating Routing Ledger...
          </h2>
        </div>
        <div className="space-y-4 py-6 font-mono text-xs text-[#6B6860]">
          <div className="animate-pulse-line border-b border-[#181816]/30 py-3">
            01. EDGE HEURISTIC TRIAGE — PROFILING...
          </div>
          <div className="animate-pulse-line border-b border-[#181816]/30 py-3">
            02. PERCEPTION ADAPTERS — EXECUTING...
          </div>
          <div className="animate-pulse-line border-b border-[#181816]/30 py-3">
            03. CONFIDENCE GATE — EVALUATING ESCALATION...
          </div>
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section className="p-6 sm:p-8">
        <div className="mb-4 border-b border-[#181816] pb-3">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
            TIMETABLE / ROUTING LEDGER
          </span>
          <h2 className="mt-1 font-serif text-2xl tracking-[-0.02em] text-[#181816]">
            Pipeline Execution Ledger
          </h2>
        </div>
        <p className="py-12 font-serif text-xl italic text-[#6B6860]">
          Submit a task from the Ledger Controls to inspect the stage-by-stage timetable,
          pruned components, runtime escalation stamps, and raw telemetry JSON.
        </p>
      </section>
    );
  }

  const { plan, execution_stages, vision_output, ocr_output } = result;
  const nodeMap = new Map<string, PlanNode>(
    plan.nodes.map((n) => [n.component_id, n])
  );
  const stageMap = new Map<string, StageExecutionResult>(
    execution_stages.map((s) => [s.component_id, s])
  );

  return (
    <section aria-labelledby="routing-ledger-heading" className="p-6 sm:p-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-2 border-b border-[#181816] pb-3">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
            TIMETABLE / ROUTING LEDGER
          </span>
          <h2
            id="routing-ledger-heading"
            className="mt-1 font-serif text-2xl tracking-[-0.02em] text-[#181816]"
          >
            {plan.pathway_name}
          </h2>
        </div>
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
          BUDGET: {plan.budget_status.replace(/_/g, " ").toUpperCase()}
        </span>
      </div>

      {/* Swiss Timetable Ledger */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[#181816] font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              <th className="py-2.5 pr-3 font-normal">Stage</th>
              <th className="py-2.5 pr-4 font-normal">Component</th>
              <th className="py-2.5 pr-4 font-normal">Status Stamp</th>
              <th className="py-2.5 pr-4 text-right font-normal">Est / Actual</th>
              <th className="py-2.5 pr-3 text-right font-normal">Cost</th>
              <th className="py-2.5 text-right font-normal">Trace</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#181816] text-xs">
            {CANONICAL_STAGES.map((entry) => {
              const node = nodeMap.get(entry.id);
              const stage = stageMap.get(entry.id);
              const isPruned = !node && !stage;
              const isExpanded = expandedId === entry.id;

              const statusVal = stage?.status;
              const isEscalated =
                Boolean(node?.triggered_by_escalation) ||
                statusVal === "escalated_executed";
              const isBlocked = statusVal === "blocked_by_budget";
              const isMissing = statusVal === "missing_input";

              let stampLabel = "EXECUTED";
              let stampClass = "border-[#181816] text-[#181816]";
              if (isPruned) {
                stampLabel = "PRUNED";
                stampClass = "border-[#6B6860]/50 text-[#6B6860]";
              } else if (isBlocked) {
                stampLabel = "BLOCKED";
                stampClass = "border-[#D9381E] bg-[#D9381E] text-[#F4F1EA]";
              } else if (isMissing) {
                stampLabel = "NO IMAGE";
                stampClass = "border-[#D9381E] text-[#D9381E]";
              } else if (isEscalated) {
                stampLabel = "ESCALATED";
                stampClass = "border-[#D9381E] bg-[#D9381E] text-[#F4F1EA]";
              }

              return (
                <React.Fragment key={entry.id}>
                  <tr
                    onClick={() =>
                      setExpandedId((prev) => (prev === entry.id ? null : entry.id))
                    }
                    className="cursor-pointer transition hover:bg-[#181816]/5"
                  >
                    <td className="py-3 pr-3 font-mono text-[11px] text-[#6B6860]">
                      {entry.index}.
                    </td>
                    <td className="py-3 pr-4">
                      <div
                        className={`font-sans text-sm font-medium ${
                          isPruned ? "text-[#6B6860] line-through" : "text-[#181816]"
                        }`}
                      >
                        {entry.label}
                      </div>
                      <div className="font-mono text-[10px] text-[#6B6860]">
                        {entry.id}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-block border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] ${stampClass}`}
                      >
                        {stampLabel}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-[11px] text-[#181816]">
                      {isPruned ? (
                        <span className="text-[#6B6860]">0.0 MS</span>
                      ) : (
                        <>
                          <span className="text-[#6B6860]">
                            {node?.expected_latency_ms ?? 0}
                          </span>{" "}
                          /{" "}
                          <span className="font-bold">
                            {stage ? `${stage.measured_ms} MS` : "—"}
                          </span>
                        </>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono text-[11px] text-[#181816]">
                      {isPruned
                        ? "0.0 U"
                        : `${(node?.expected_cost_units ?? 0).toFixed(1)} U`}
                    </td>
                    <td className="py-3 text-right font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B6860]">
                      {isExpanded ? "CLOSE −" : "JSON +"}
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="bg-[#EBE7DD]">
                      <td colSpan={6} className="p-4">
                        <div className="space-y-2 text-xs">
                          {isPruned ? (
                            <p className="text-[#6B6860]">
                              Stage pruned from execution plan to conserve latency and
                              compute units.
                            </p>
                          ) : (
                            <>
                              {node && (
                                <p className="text-[#181816]">
                                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B6860]">
                                    SELECTION:{" "}
                                  </span>
                                  {node.selection_reason}
                                </p>
                              )}
                              {stage && (
                                <p className="text-[#181816]">
                                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B6860]">
                                    EXECUTION:{" "}
                                  </span>
                                  {stage.detail}
                                </p>
                              )}
                              {stage?.output && (
                                <pre className="max-h-48 overflow-auto border border-[#181816] bg-[#F4F1EA] p-3 font-mono text-[10px] text-[#181816]">
                                  {JSON.stringify(stage.output, null, 2)}
                                </pre>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Decision Rationale Footnotes */}
      {plan.decision_rationale.length > 0 && (
        <div className="mt-6 border-t border-[#181816] pt-4">
          <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
            ROUTING NOTES
          </div>
          <ul className="space-y-1 text-xs text-[#181816]">
            {plan.decision_rationale.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="font-mono text-[11px] text-[#D9381E]">
                  [{String(i + 1).padStart(2, "0")}]
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Perception Readouts (YOLO Detections + OCR Transcript) */}
      {(vision_output || ocr_output) && (
        <div className="mt-6 grid grid-cols-1 gap-6 border-t border-[#181816] pt-5 md:grid-cols-2">
          {vision_output && (
            <div>
              <div className="mb-2 flex items-center justify-between border-b border-[#181816] pb-1.5 font-mono text-[11px] uppercase tracking-[0.14em]">
                <span className="text-[#181816]">
                  HAZARDS &amp; OBJECTS ({vision_output.object_count})
                </span>
                <span className="text-[#6B6860]">
                  {vision_output.inference_ms} MS · {vision_output.device.toUpperCase()}
                </span>
              </div>
              {vision_output.detections.length === 0 ? (
                <p className="text-xs italic text-[#6B6860]">
                  0 COCO objects detected above threshold.
                </p>
              ) : (
                <ul className="divide-y divide-[#181816]/25">
                  {vision_output.detections.slice(0, 6).map((det, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between py-1.5 font-mono text-xs"
                    >
                      <span className="uppercase text-[#181816]">{det.label}</span>
                      <span className="text-[#D9381E]">
                        {Math.round(det.confidence * 100)}%
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {ocr_output && (
            <div>
              <div className="mb-2 flex items-center justify-between border-b border-[#181816] pb-1.5 font-mono text-[11px] uppercase tracking-[0.14em]">
                <span className="text-[#181816]">
                  OCR TRANSCRIPT ({ocr_output.line_count})
                </span>
                {ocr_output.full_text && (
                  <button
                    type="button"
                    onClick={handleCopyOcr}
                    className="border-b border-[#181816] text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
                  >
                    {copiedOcr ? "COPIED" : "COPY"}
                  </button>
                )}
              </div>
              {ocr_output.lines.length === 0 ? (
                <p className="text-xs italic text-[#6B6860]">
                  0 readable text lines extracted.
                </p>
              ) : (
                <ul className="divide-y divide-[#181816]/25">
                  {ocr_output.lines.map((line, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between gap-2 py-1.5 font-mono text-xs"
                    >
                      <span className="truncate text-[#181816]">{line.text}</span>
                      <span className="shrink-0 text-[#6B6860]">
                        {Math.round(line.confidence * 100)}%
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

