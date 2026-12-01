import React, { useEffect, useState } from "react";
import {
  Box,
  Check,
  Copy,
  FileText,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import type { TaskExecutionResponse } from "../types/a11yroute";

interface AssistiveOutputPanelProps {
  result: TaskExecutionResponse | null;
  isSubmitting: boolean;
  onSpeechStateChange?: (speaking: boolean) => void;
}

function getProviderPill(
  providerMode?: string,
  blocked?: boolean
): { label: string; cls: string } {
  if (blocked && !providerMode) {
    return {
      label: "Budget Abstention",
      cls: "bg-[#FFEDD5] text-[#E84A27] border-[#FED7AA]",
    };
  }
  if (providerMode === "gemini_api") {
    return {
      label: "VLM · Gemini",
      cls: "bg-[#DBEAFE] text-[#1D4ED8] border-[#BFDBFE]",
    };
  }
  if (providerMode === "openrouter_api") {
    return {
      label: "VLM · OpenRouter",
      cls: "bg-[#DBEAFE] text-[#1D4ED8] border-[#BFDBFE]",
    };
  }
  if (providerMode === "local_evidence_synthesizer") {
    return {
      label: "Local Evidence Synthesizer",
      cls: "bg-[#FFEDD5] text-[#E84A27] border-[#FED7AA]",
    };
  }
  return {
    label: "Fast-Path Perception",
    cls: "bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]",
  };
}

export const AssistiveOutputPanel: React.FC<AssistiveOutputPanelProps> = ({
  result,
  isSubmitting,
  onSpeechStateChange,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [copiedOcr, setCopiedOcr] = useState(false);
  const speechSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => {
    return () => {
      if (speechSupported) window.speechSynthesis.cancel();
      setIsSpeaking(false);
      onSpeechStateChange?.(false);
    };
  }, [result?.task_id, speechSupported, onSpeechStateChange]);

  if (isSubmitting) {
    return (
      <section
        aria-label="Generating assistive guidance"
        className="ceramic-panel flex h-full flex-col justify-center space-y-3 rounded-2xl p-5"
      >
        <div className="border-b border-[#E2DFD7] pb-3 font-mono text-xs font-semibold uppercase tracking-wider text-[#575550]">
          03 · Synthesizing Assistive Output...
        </div>
        <div className="animate-shimmer h-36 rounded-xl border border-[#DCD8CE]" />
        <div className="animate-shimmer h-20 rounded-xl border border-[#DCD8CE]" />
        <div className="animate-shimmer h-24 rounded-xl border border-[#DCD8CE]" />
      </section>
    );
  }

  if (!result) {
    return (
      <section className="ceramic-panel flex h-full flex-col items-center justify-center rounded-2xl p-8 text-center">
        <Volume2 className="mb-3 h-7 w-7 text-[#575550]" aria-hidden="true" />
        <h2 className="font-display text-sm font-bold text-[#141413]">
          03 · Assistive Wearable Output
        </h2>
        <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#575550]">
          Actionable audio guidance, baseline savings telemetry, and structured vision /
          OCR readouts will appear here.
        </p>
      </section>
    );
  }

  const {
    plan,
    verification,
    vision_output,
    ocr_output,
    vlm_output,
    assistive_response,
    safety_warnings = [],
    baseline_comparison,
  } = result;

  const isAlertAccent = plan.escalated_at_runtime || plan.escalation_blocked_by_budget;
  const providerPill = getProviderPill(
    vlm_output?.provider_mode,
    plan.escalation_blocked_by_budget
  );

  const confidencePct = vlm_output
    ? Math.round(vlm_output.confidence * 100)
    : vision_output && vision_output.detections.length > 0
      ? Math.round(Math.max(...vision_output.detections.map((d) => d.confidence)) * 100)
      : ocr_output && ocr_output.avg_confidence
        ? Math.round(ocr_output.avg_confidence * 100)
        : null;

  const handleToggleSpeech = () => {
    if (!speechSupported || !assistive_response) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      onSpeechStateChange?.(false);
      return;
    }
    window.speechSynthesis.cancel();
    const spokenText =
      safety_warnings.length > 0
        ? `${assistive_response} Warning: ${safety_warnings[0]}`
        : assistive_response;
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
  };

  const handleCopyOcr = async () => {
    if (!ocr_output?.full_text) return;
    try {
      await navigator.clipboard.writeText(ocr_output.full_text);
      setCopiedOcr(true);
      setTimeout(() => setCopiedOcr(false), 1800);
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  return (
    <section
      aria-labelledby="output-heading"
      className="ceramic-panel animate-fade-slide-up flex h-full flex-col justify-between space-y-4 rounded-2xl p-5"
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#E2DFD7] pb-3">
          <div>
            <h2
              id="output-heading"
              className="font-display text-sm font-bold tracking-tight text-[#141413]"
            >
              03 · Assistive Wearable Output
            </h2>
            <p className="text-[11px] text-[#575550]">
              Grounded audio guidance and telemetry savings
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
              verification.safety_gate_satisfied
                ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]"
                : "border-[#FED7AA] bg-[#FFEDD5] text-[#E84A27]"
            }`}
          >
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            {verification.safety_gate_satisfied ? "SAFE" : "REVIEW"}
          </span>
        </div>

        {/* Hero Assistive Guidance Card with Bold 4px Left Accent Bar */}
        <div
          aria-label="Assistive wearable guidance"
          className={`rounded-xl border border-[#E2DFD7] border-l-4 bg-[#FFFFFF] p-4 shadow-sm ${
            isAlertAccent ? "border-l-[#E84A27]" : "border-l-[#15803D]"
          }`}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${providerPill.cls}`}
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              {providerPill.label}
            </span>

            {confidencePct !== null && (
              <span className="recessed-well rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold text-[#141413]">
                CONFIDENCE {confidencePct}%
              </span>
            )}
          </div>

          <p className="text-[15px] font-medium leading-relaxed text-[#141413]">
            {assistive_response || "Task routed cleanly."}
          </p>

          {vlm_output?.reasoning_summary && (
            <p className="mt-2 text-xs leading-relaxed text-[#575550]">
              {vlm_output.reasoning_summary}
            </p>
          )}

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DFD7] pt-3">
            <button
              type="button"
              onClick={handleToggleSpeech}
              disabled={!speechSupported || !assistive_response}
              aria-label={isSpeaking ? "Stop reading aloud" : "Read assistive output aloud"}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                isSpeaking
                  ? "bg-[#E84A27] text-[#FFFFFF]"
                  : "bg-[#141413] text-[#FFFFFF] hover:bg-[#15803D]"
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {isSpeaking ? (
                <>
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span className="flex h-3 items-end gap-0.5" aria-hidden="true">
                    <span className="animate-voice-bar h-3 w-0.5 rounded bg-[#FFFFFF]" />
                    <span
                      className="animate-voice-bar h-3 w-0.5 rounded bg-[#FFFFFF]"
                      style={{ animationDelay: "0.15s" }}
                    />
                    <span
                      className="animate-voice-bar h-3 w-0.5 rounded bg-[#FFFFFF]"
                      style={{ animationDelay: "0.3s" }}
                    />
                  </span>
                  Stop Audio
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Read Aloud
                </>
              )}
            </button>

            <span className="font-mono text-[10px] text-[#8A867E]">
              {result.actual_total_latency_ms.toFixed(1)} ms actual
            </span>
          </div>

          {safety_warnings.length > 0 && (
            <div className="mt-3 space-y-1.5 rounded-lg border border-[#FED7AA] bg-[#FFEDD5] p-2.5">
              {safety_warnings.map((warn, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 text-xs font-medium text-[#141413]"
                >
                  <ShieldAlert
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E84A27]"
                    aria-hidden="true"
                  />
                  <span>{warn}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Real-Time Savings Summary Card */}
        {baseline_comparison && (
          <div className="recessed-well rounded-xl p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#575550]">
                <Scale className="h-3.5 w-3.5 text-[#141413]" aria-hidden="true" />
                vs Fixed Baseline ({baseline_comparison.fixed_pipeline_latency_ms}ms ·{" "}
                {baseline_comparison.fixed_pipeline_cost_units.toFixed(1)}u)
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-2.5 text-center">
                <div className="font-mono text-sm font-bold text-[#15803D]">
                  {baseline_comparison.latency_savings_pct}%
                </div>
                <div className="text-[10px] text-[#575550]">Latency Saved</div>
              </div>
              <div className="rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-2.5 text-center">
                <div className="font-mono text-sm font-bold text-[#15803D]">
                  {baseline_comparison.cost_savings_pct}%
                </div>
                <div className="text-[10px] text-[#575550]">Cost Saved</div>
              </div>
              <div className="rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-2.5 text-center">
                <div className="font-mono text-sm font-bold text-[#141413]">
                  {baseline_comparison.unnecessary_stages_avoided.length}
                </div>
                <div className="text-[10px] text-[#575550]">Models Pruned</div>
              </div>
            </div>
          </div>
        )}

        {/* Structured Perception Detections */}
        {vision_output && (
          <div className="rounded-xl border border-[#E2DFD7] bg-[#FFFFFF] p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
                <Box className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                YOLOv8n Detections ({vision_output.object_count})
              </span>
              <span className="font-mono text-[10px] text-[#575550]">
                {vision_output.inference_ms} ms · {vision_output.device}
              </span>
            </div>

            {vision_output.detections.length === 0 ? (
              <p className="text-xs text-[#575550]">
                0 objects detected above confidence threshold.
              </p>
            ) : (
              <div className="max-h-36 space-y-2 overflow-y-auto pr-1">
                {vision_output.detections.map((det, idx) => {
                  const pct = Math.round(det.confidence * 100);
                  return (
                    <div key={`${det.label}-${idx}`} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium capitalize text-[#141413]">
                          {det.label}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#15803D]">
                          {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE6]">
                        <div
                          className="h-full rounded-full bg-[#15803D]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {ocr_output && (
          <div className="rounded-xl border border-[#E2DFD7] bg-[#FFFFFF] p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
                <FileText className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                PP-OCR Readout ({ocr_output.line_count} lines)
              </span>
              {ocr_output.full_text && (
                <button
                  type="button"
                  onClick={handleCopyOcr}
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCD8CE] bg-[#EFECE6] px-2 py-0.5 font-mono text-[10px] font-medium text-[#141413] hover:bg-[#FFFFFF]"
                >
                  {copiedOcr ? (
                    <>
                      <Check className="h-3 w-3 text-[#15803D]" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      Copy Text
                    </>
                  )}
                </button>
              )}
            </div>

            {ocr_output.lines.length === 0 ? (
              <p className="text-xs text-[#575550]">
                0 readable text lines extracted.
              </p>
            ) : (
              <div className="recessed-well max-h-36 space-y-1.5 overflow-y-auto rounded-lg p-2.5">
                {ocr_output.lines.map((line, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-2 border-b border-[#DCD8CE] pb-1 last:border-b-0 last:pb-0"
                  >
                    <span className="font-mono text-[11px] text-[#141413]">
                      {line.text}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] font-semibold text-[#1D4ED8]">
                      {Math.round(line.confidence * 100)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
