import React, { useCallback, useEffect, useRef, useState } from "react";
import type {
  PlanNode,
  StageExecutionResult,
  TaskExecutionResponse,
} from "../types/a11yroute";

interface RoutingLedgerPanelProps {
  result: TaskExecutionResponse | null;
  isSubmitting: boolean;
  onSpeechStateChange?: (speaking: boolean) => void;
}

const CANONICAL_STAGES: Array<{ id: string; index: string; label: string }> = [
  { id: "fast_heuristic_triage", index: "01", label: "Edge Triage" },
  { id: "yolov8n_detector", index: "02", label: "YOLOv8n Vision" },
  { id: "paddleocr_reader", index: "03", label: "RapidOCR" },
  { id: "vlm_contextual_reasoner", index: "04", label: "VLM Escalation" },
  { id: "safety_policy_verifier", index: "05", label: "Safety Verifier" },
];

export const RoutingLedgerPanel: React.FC<RoutingLedgerPanelProps> = ({
  result,
  isSubmitting,
  onSpeechStateChange,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedOcr, setCopiedOcr] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoSpeakLive, setAutoSpeakLive] = useState(false);
  const lastSpokenTaskIdRef = useRef<string | null>(null);

  const speechSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;

  const speakText = useCallback(
    (text: string, warnings: string[] = []) => {
      if (!speechSupported || !text) return;
      window.speechSynthesis.cancel();
      const spokenText =
        warnings.length > 0 ? `${text} Warning: ${warnings[0]}` : text;
      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.rate = 1.0;
      utterance.onend = () => {
        setIsSpeaking(false);
        onSpeechStateChange?.(false);
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        onSpeechStateChange?.(false);
      };
      setIsSpeaking(true);
      onSpeechStateChange?.(true);
      window.speechSynthesis.speak(utterance);
    },
    [speechSupported, onSpeechStateChange]
  );

  useEffect(() => {
    return () => {
      if (speechSupported) window.speechSynthesis.cancel();
    };
  }, [speechSupported]);

  useEffect(() => {
    if (
      autoSpeakLive &&
      result?.task_id &&
      result.task_id !== lastSpokenTaskIdRef.current &&
      result.assistive_response
    ) {
      lastSpokenTaskIdRef.current = result.task_id;
      speakText(result.assistive_response, result.safety_warnings || []);
    }
  }, [autoSpeakLive, result, speakText]);

  const handleToggleSpeech = () => {
    const text = result?.assistive_response;
    if (!speechSupported || !text) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      onSpeechStateChange?.(false);
      return;
    }
    speakText(text, result?.safety_warnings || []);
  };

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

  const nodeMap = new Map<string, PlanNode>(
    (result?.plan.nodes || []).map((n) => [n.component_id, n])
  );
  const stageMap = new Map<string, StageExecutionResult>(
    (result?.execution_stages || []).map((s) => [s.component_id, s])
  );

  const isEscalatedOrBlocked =
    Boolean(result?.plan.escalated_at_runtime) ||
    Boolean(result?.plan.escalation_blocked_by_budget);

  const guidanceText = isSubmitting
    ? "Profiling complexity, executing local edge perception, and evaluating confidence gates..."
    : result?.assistive_response
      ? result.assistive_response
      : "Select a specimen or switch to Live Webcam to execute adaptive multimodal routing.";

  return (
    <div className="flex h-full flex-col">
      {/* Top Section: 01 // WEARABLE AUDIO GUIDANCE */}
      <section
        aria-labelledby="guidance-heading"
        className="border-b border-[#181816] bg-[#EBE7DD]/50 p-6"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <span
            id="guidance-heading"
            className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]"
          >
            01 // WEARABLE AUDIO GUIDANCE
          </span>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[#181816]">
              <input
                type="checkbox"
                checked={autoSpeakLive}
                onChange={(e) => setAutoSpeakLive(e.target.checked)}
                disabled={!speechSupported}
                className="h-3.5 w-3.5 accent-[#D9381E]"
              />
              AUTO-SPEAK
            </label>

            <button
              type="button"
              onClick={handleToggleSpeech}
              disabled={!speechSupported || !result?.assistive_response}
              aria-label={isSpeaking ? "Stop reading aloud" : "Read assistive guidance aloud"}
              className="inline-flex items-center gap-2 border border-[#181816] bg-[#181816] px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#F4F1EA] transition hover:border-[#D9381E] hover:bg-[#D9381E] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isSpeaking ? (
                <>
                  <span className="flex h-3 items-end gap-0.5" aria-hidden="true">
                    <span className="animate-voice-bar h-3 w-0.5 bg-[#F4F1EA]" />
                    <span
                      className="animate-voice-bar h-3 w-0.5 bg-[#F4F1EA]"
                      style={{ animationDelay: "0.15s" }}
                    />
                    <span
                      className="animate-voice-bar h-3 w-0.5 bg-[#F4F1EA]"
                      style={{ animationDelay: "0.3s" }}
                    />
                  </span>
                  STOP AUDIO
                </>
              ) : (
                "READ ALOUD"
              )}
            </button>
          </div>
        </div>

        <div
          className={`border-l-[3px] pl-4 ${
            isEscalatedOrBlocked ? "border-[#D9381E]" : "border-[#181816]"
          }`}
        >
          <p
            className={`font-sans text-2xl font-medium leading-[1.3] tracking-[-0.02em] text-[#181816] md:text-[28px] ${
              isSubmitting ? "animate-pulse-line" : ""
            }`}
          >
            {guidanceText}
          </p>
        </div>

        {result && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
            <span>PATHWAY: {result.plan.pathway_id}</span>
            {result.vlm_output && (
              <span className="text-[#D9381E]">
                {result.vlm_output.provider_mode} ({Math.round(result.vlm_output.confidence * 100)}%)
              </span>
            )}
            <span>
              SAFETY GATE: {result.verification.safety_gate_satisfied ? "VERIFIED" : "REVIEW"}
            </span>
          </div>
        )}

        {result?.safety_warnings && result.safety_warnings.length > 0 && (
          <div className="mt-3 border-t border-[#D9381E] pt-2">
            {result.safety_warnings.map((warn, i) => (
              <p key={i} className="font-mono text-xs text-[#D9381E]">
                [SAFETY NOTICE] {warn}
              </p>
            ))}
          </div>
        )}
      </section>

      {/* Bottom Section: 02 // EXECUTION PIPELINE TRACE */}
      <section aria-labelledby="trace-heading" className="flex-1 p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span
            id="trace-heading"
            className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]"
          >
            02 // EXECUTION PIPELINE TRACE
          </span>
          {result && (
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860] tabular-nums">
              {result.actual_total_latency_ms.toFixed(1)} MS TOTAL ·{" "}
              {result.plan.budget_status.replace(/_/g, " ").toUpperCase()}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full table-fixed border-collapse border-t border-b border-[#181816] text-left">
            <thead>
              <tr className="border-b border-[#181816] font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
                <th className="w-14 py-2.5 pr-2 font-normal">Stage</th>
                <th className="py-2.5 pr-3 font-normal">Model</th>
                <th className="w-28 py-2.5 pr-3 font-normal">Status</th>
                <th className="w-32 py-2.5 pr-3 text-right font-normal">Latency</th>
                <th className="w-20 py-2.5 text-right font-normal">Trace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#181816] text-xs">
              {CANONICAL_STAGES.map((entry) => {
                const node = nodeMap.get(entry.id);
                const stage = stageMap.get(entry.id);
                const isPruned = Boolean(result) && !node && !stage;
                const isExpanded = expandedId === entry.id;

                const statusVal = stage?.status;
                const isEscalated =
                  Boolean(node?.triggered_by_escalation) ||
                  statusVal === "escalated_executed";
                const isBlocked = statusVal === "blocked_by_budget";
                const isMissing = statusVal === "missing_input";

                let stampLabel = result ? "EXECUTED" : "STANDBY";
                let stampClass = result
                  ? "border-[#181816] text-[#181816]"
                  : "border-[#6B6860]/40 text-[#6B6860]";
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
                        result &&
                        setExpandedId((prev) => (prev === entry.id ? null : entry.id))
                      }
                      className={`${
                        result ? "cursor-pointer hover:bg-[#181816]/5" : ""
                      } transition`}
                    >
                      <td className="py-3 pr-2 font-mono text-[11px] tabular-nums text-[#6B6860]">
                        {entry.index}
                      </td>
                      <td className="py-3 pr-3">
                        <div
                          className={`truncate font-sans text-sm font-medium ${
                            isPruned ? "text-[#6B6860] line-through" : "text-[#181816]"
                          }`}
                        >
                          {entry.label}
                        </div>
                        <div className="truncate font-mono text-[10px] text-[#6B6860]">
                          {entry.id}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-block border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] ${stampClass}`}
                        >
                          {stampLabel}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-[11px] tabular-nums text-[#181816]">
                        {!result ? (
                          <span className="text-[#6B6860]">—</span>
                        ) : isPruned ? (
                          <span className="text-[#6B6860]">0.0 ms</span>
                        ) : (
                          <span>
                            <span className="text-[#6B6860]">
                              {node?.expected_latency_ms ?? 0}
                            </span>{" "}
                            / <strong>{stage ? `${stage.measured_ms} ms` : "—"}</strong>
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B6860]">
                        {!result ? "—" : isExpanded ? "CLOSE −" : "JSON +"}
                      </td>
                    </tr>

                    {isExpanded && result && (
                      <tr className="bg-[#EBE7DD]">
                        <td colSpan={5} className="p-4">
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

        {/* Perception Detections & OCR Transcript */}
        {result && (result.vision_output || result.ocr_output) && (
          <div className="mt-6 grid grid-cols-1 gap-6 border-t border-[#181816] pt-5 md:grid-cols-2">
            {result.vision_output && (
              <div>
                <div className="mb-2 flex items-center justify-between border-b border-[#181816] pb-1.5 font-mono text-[11px] uppercase tracking-[0.12em]">
                  <span className="text-[#181816]">
                    DETECTIONS ({result.vision_output.object_count})
                  </span>
                  <span className="tabular-nums text-[#6B6860]">
                    {result.vision_output.inference_ms} MS ·{" "}
                    {result.vision_output.device.toUpperCase()}
                  </span>
                </div>
                {result.vision_output.detections.length === 0 ? (
                  <p className="text-xs text-[#6B6860]">
                    0 COCO objects detected above threshold.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#181816]/25">
                    {result.vision_output.detections.slice(0, 6).map((det, idx) => (
                      <li
                        key={idx}
                        className="flex items-center justify-between py-1.5 font-mono text-xs tabular-nums"
                      >
                        <span className="uppercase text-[#181816]">{det.label}</span>
                        <span className="font-semibold text-[#D9381E]">
                          {Math.round(det.confidence * 100)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {result.ocr_output && (
              <div>
                <div className="mb-2 flex items-center justify-between border-b border-[#181816] pb-1.5 font-mono text-[11px] uppercase tracking-[0.12em]">
                  <span className="text-[#181816]">
                    OCR TRANSCRIPT ({result.ocr_output.line_count})
                  </span>
                  {result.ocr_output.full_text && (
                    <button
                      type="button"
                      onClick={handleCopyOcr}
                      className="border-b border-[#181816] text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
                    >
                      {copiedOcr ? "COPIED" : "COPY"}
                    </button>
                  )}
                </div>
                {result.ocr_output.lines.length === 0 ? (
                  <p className="text-xs text-[#6B6860]">
                    0 readable text lines extracted.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#181816]/25">
                    {result.ocr_output.lines.map((line, idx) => (
                      <li
                        key={idx}
                        className="flex items-center justify-between gap-2 py-1.5 font-mono text-xs tabular-nums"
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
    </div>
  );
};
