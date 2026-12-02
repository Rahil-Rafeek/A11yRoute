import React from "react";
import type { SystemMetrics, TaskExecutionResponse } from "../types/a11yroute";
import {
  formatHumanSpokenGuidance,
  HAZARD_LABELS,
} from "../utils/speechGuidance";

interface AudioSavingsPanelProps {
  result: TaskExecutionResponse | null;
  metrics: SystemMetrics | null;
  isSubmitting: boolean;
  isSpeaking: boolean;
  autoSpeak: boolean;
  speechSupported: boolean;
  onChangeAutoSpeak: (next: boolean) => void;
  onToggleSpeak: () => void;
}

const ALWAYS_CLOUD_LATENCY_MS = 1850;
const ALWAYS_CLOUD_HOURLY_USD = 14.2;

export const AudioSavingsPanel: React.FC<AudioSavingsPanelProps> = ({
  result,
  metrics,
  isSubmitting,
  isSpeaking,
  autoSpeak,
  speechSupported,
  onChangeAutoSpeak,
  onToggleSpeak,
}) => {
  const humanGuidance = result ? formatHumanSpokenGuidance(result) : null;

  const hasHazardAlert =
    Boolean(result?.safety_warnings && result.safety_warnings.length > 0) ||
    Boolean(result?.plan.escalated_at_runtime) ||
    Boolean(result?.plan.escalation_blocked_by_budget) ||
    result?.risk.risk_level === "high" ||
    result?.risk.risk_level === "critical" ||
    Boolean(
      result?.vision_output?.detections.some((d) =>
        HAZARD_LABELS.has(d.label.toLowerCase())
      )
    );

  const guidanceText = isSubmitting
    ? "Preparing clear audio guidance for the wearer..."
    : humanGuidance ||
      "Run a scenario on the left to hear what an assistive glasses wearer hears.";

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
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-4">
      {/* Spoken Audio Guidance Box */}
      <div
        className={`min-w-0 break-words rounded-xl border p-5 ${
          hasHazardAlert
            ? "border-rose-500/35 bg-rose-500/10"
            : "border-white/[0.08] bg-[#08090D]"
        }`}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span
            className={`font-mono text-[11px] font-semibold uppercase tracking-wider ${
              hasHazardAlert ? "text-rose-400" : "text-emerald-400"
            }`}
          >
            {hasHazardAlert ? "Hazard / Safety Notice" : "Spoken Audio Guidance"}
          </span>

          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={autoSpeak}
                onChange={(e) => onChangeAutoSpeak(e.target.checked)}
                disabled={!speechSupported}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              Auto-Speak
            </label>

            <button
              type="button"
              onClick={onToggleSpeak}
              disabled={!speechSupported || !humanGuidance}
              aria-label={isSpeaking ? "Stop audio guidance" : "Listen to audio guidance"}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500 px-3.5 py-2 font-sans text-xs font-semibold text-slate-950 transition-all duration-150 hover:border-white/25 hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isSpeaking ? (
                <>
                  <span className="flex h-3 items-end gap-0.5" aria-hidden="true">
                    <span className="animate-voice-bar h-3 w-0.5 bg-slate-950" />
                    <span
                      className="animate-voice-bar h-3 w-0.5 bg-slate-950"
                      style={{ animationDelay: "0.15s" }}
                    />
                    <span
                      className="animate-voice-bar h-3 w-0.5 bg-slate-950"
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
          className={`break-words font-sans text-lg font-medium leading-relaxed text-white sm:text-xl ${
            isSubmitting ? "animate-pulse-line" : ""
          }`}
        >
          &ldquo;{guidanceText}&rdquo;
        </p>

        {result?.ocr_output?.full_text && (
          <p className="mt-3 break-words font-mono text-[11px] leading-relaxed text-slate-400">
            Detected OCR text: {result.ocr_output.full_text}
          </p>
        )}

        {result?.safety_warnings && result.safety_warnings.length > 0 && (
          <div className="mt-4 space-y-1 border-t border-rose-500/30 pt-3">
            {result.safety_warnings.map((warn, i) => (
              <p key={i} className="break-words font-mono text-xs text-rose-300">
                [Warning] {warn}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Two Clean Metric Boxes */}
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="min-w-0 break-words rounded-xl border border-white/[0.08] bg-[#08090D] p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Response Speed
          </div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-white">
            {responseMs !== null ? `${Math.round(responseMs)} ms` : "—"}
          </div>
          <p className="mt-1.5 text-xs text-slate-400">
            {speedupRatio !== null ? (
              <>
                vs. {Math.round(fixedBaselineMs).toLocaleString()} ms Cloud{" "}
                <span className="font-semibold text-emerald-400">
                  ({speedupRatio}x faster)
                </span>
              </>
            ) : (
              "vs. 1,850 ms Always-Cloud baseline"
            )}
          </p>
        </div>

        <div className="min-w-0 break-words rounded-xl border border-white/[0.08] bg-[#08090D] p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Battery / Cost Saved
          </div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-white">
            {costSavedPct !== null ? `${costSavedPct}%` : "—"}
          </div>
          <p className="mt-1.5 text-xs text-slate-400">
            {costSavedPct !== null ? (
              <span className="font-semibold text-emerald-400">
                Saved vs. Always-Cloud
              </span>
            ) : (
              "Compute avoided per frame"
            )}
          </p>
        </div>
      </div>

      {/* Compact Hourly Comparison Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 font-mono text-[11px] text-slate-400">
        <span>
          Always-Cloud: <strong className="text-white">${ALWAYS_CLOUD_HOURLY_USD.toFixed(2)}/hr</strong>
        </span>
        <span>
          A11yRoute: <strong className="text-emerald-400">${adaptiveHourlyUsd}/hr</strong>
        </span>
        <span>ONNX Edge · 42.8 MB</span>
      </div>
    </div>
  );
};
