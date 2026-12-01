import React, { useCallback, useEffect, useRef, useState } from "react";
import type { SystemMetrics, TaskExecutionResponse } from "../types/a11yroute";

interface AudioSavingsPanelProps {
  result: TaskExecutionResponse | null;
  metrics: SystemMetrics | null;
  isSubmitting: boolean;
  onSpeechStateChange?: (speaking: boolean) => void;
}

const ALWAYS_CLOUD_LATENCY_MS = 1850;
const ALWAYS_CLOUD_HOURLY_USD = 14.2;

export const AudioSavingsPanel: React.FC<AudioSavingsPanelProps> = ({
  result,
  metrics,
  isSubmitting,
  onSpeechStateChange,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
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
      autoSpeak &&
      result?.task_id &&
      result.task_id !== lastSpokenTaskIdRef.current &&
      result.assistive_response
    ) {
      lastSpokenTaskIdRef.current = result.task_id;
      speakText(result.assistive_response, result.safety_warnings || []);
    }
  }, [autoSpeak, result, speakText]);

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

  const hasHazardAlert =
    Boolean(result?.safety_warnings && result.safety_warnings.length > 0) ||
    Boolean(result?.plan.escalated_at_runtime) ||
    Boolean(result?.plan.escalation_blocked_by_budget) ||
    result?.risk.risk_level === "high" ||
    result?.risk.risk_level === "critical";

  const guidanceText = isSubmitting
    ? "Preparing clear audio guidance for the wearer..."
    : result?.assistive_response
      ? result.assistive_response
      : "Run a scenario on the left to hear what an assistive glasses wearer hears.";

  const baseline = result?.baseline_comparison;
  const responseMs = result
    ? result.actual_total_latency_ms
    : metrics && metrics.total_tasks_routed > 0
      ? metrics.avg_actual_latency_ms
      : null;

  const fixedBaselineMs = baseline?.fixed_pipeline_latency_ms || ALWAYS_CLOUD_LATENCY_MS;
  const speedupRatio =
    responseMs && responseMs > 0
      ? Math.max(1, Math.round(fixedBaselineMs / responseMs))
      : null;

  const costSavedPct =
    baseline?.cost_savings_pct ??
    (metrics && metrics.total_tasks_routed > 0
      ? metrics.avg_estimated_cost_savings_pct
      : null);

  const costRatio = baseline
    ? Math.max(0.03, baseline.adaptive_cost_units / baseline.fixed_pipeline_cost_units)
    : costSavedPct !== null
      ? Math.max(0.03, 1 - costSavedPct / 100)
      : 0.14;
  const adaptiveHourlyUsd = (ALWAYS_CLOUD_HOURLY_USD * costRatio).toFixed(2);

  return (
    <div className="flex h-full flex-col justify-between p-5">
      <div className="space-y-5">
        {/* Spoken Audio Guidance Box */}
        <div
          className={`border p-5 ${
            hasHazardAlert
              ? "border-alert bg-alert/15"
              : "border-signal bg-surface"
          }`}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span
              className={`font-mono text-[11px] font-semibold uppercase tracking-wider ${
                hasHazardAlert ? "text-alert" : "text-signal"
              }`}
            >
              {hasHazardAlert ? "Hazard / Escalation Alert" : "Spoken Audio Guidance"}
            </span>

            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px] uppercase text-ink">
                <input
                  type="checkbox"
                  checked={autoSpeak}
                  onChange={(e) => setAutoSpeak(e.target.checked)}
                  disabled={!speechSupported}
                  className="h-3.5 w-3.5 accent-[#FACC15]"
                />
                Auto-Speak
              </label>

              <button
                type="button"
                onClick={handleToggleSpeech}
                disabled={!speechSupported || !result?.assistive_response}
                aria-label={isSpeaking ? "Stop audio guidance" : "Listen to audio guidance"}
                className="inline-flex items-center gap-2 border border-signal bg-signal px-3 py-1.5 font-sans text-xs font-bold text-signal-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isSpeaking ? (
                  <>
                    <span className="flex h-3 items-end gap-0.5" aria-hidden="true">
                      <span className="animate-voice-bar h-3 w-0.5 bg-signal-ink" />
                      <span
                        className="animate-voice-bar h-3 w-0.5 bg-signal-ink"
                        style={{ animationDelay: "0.15s" }}
                      />
                      <span
                        className="animate-voice-bar h-3 w-0.5 bg-signal-ink"
                        style={{ animationDelay: "0.3s" }}
                      />
                    </span>
                    Stop Audio
                  </>
                ) : (
                  "Listen / Read Aloud"
                )}
              </button>
            </div>
          </div>

          <p
            className={`font-sans text-2xl font-medium leading-[1.35] tracking-[-0.01em] text-ink md:text-[26px] ${
              isSubmitting ? "animate-pulse-line" : ""
            }`}
          >
            &ldquo;{guidanceText}&rdquo;
          </p>

          {result?.safety_warnings && result.safety_warnings.length > 0 && (
            <div className="mt-4 space-y-1 border-t border-alert/60 pt-3">
              {result.safety_warnings.map((warn, i) => (
                <p key={i} className="font-mono text-xs font-medium text-alert">
                  [WARNING] {warn}
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Why This Matters: 2 Big Metrics separated by #FACC15 vertical line */}
        <div>
          <div className="mb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-muted">
            Why This Matters
          </div>

          <div className="grid grid-cols-1 divide-y divide-signal border border-signal bg-surface sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-muted">
                Response Speed
              </div>
              <div
                className={`mt-2 font-mono text-3xl font-bold tabular-nums ${
                  hasHazardAlert && result?.plan.escalated_at_runtime
                    ? "text-alert"
                    : "text-signal"
                }`}
              >
                {responseMs !== null ? `${Math.round(responseMs)} ms` : "—"}
              </div>
              <p className="mt-1.5 text-xs leading-snug text-muted">
                {speedupRatio !== null ? (
                  <>
                    vs. {Math.round(fixedBaselineMs).toLocaleString()} ms standard Cloud AI{" "}
                    <span className="font-semibold text-ink">
                      &mdash; {speedupRatio}x Faster
                    </span>
                  </>
                ) : (
                  "vs. 1,850 ms Always-Cloud baseline"
                )}
              </p>
            </div>

            <div className="p-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-muted">
                Cost &amp; Battery Saved
              </div>
              <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-signal">
                {costSavedPct !== null ? `${costSavedPct}% Saved` : "—"}
              </div>
              <p className="mt-1.5 text-xs leading-snug text-muted">
                compared to sending every frame to the cloud
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Wearable Runtime Cost Comparison Footer */}
      <div className="mt-5 border-t border-signal/40 pt-3 font-mono text-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-muted">
          <span>
            ALWAYS-CLOUD:{" "}
            <strong className="text-ink">${ALWAYS_CLOUD_HOURLY_USD.toFixed(2)}/hr</strong>
          </span>
          <span>
            A11YROUTE:{" "}
            <strong className="text-signal">${adaptiveHourlyUsd}/hr</strong>
          </span>
          <span>LOCAL FOOTPRINT: 42.8 MB</span>
        </div>
      </div>
    </div>
  );
};
