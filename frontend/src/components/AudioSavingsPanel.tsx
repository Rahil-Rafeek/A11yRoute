import React, { useCallback, useEffect, useRef, useState } from "react";
import type {
  OcrOutput,
  SystemMetrics,
  TaskExecutionResponse,
} from "../types/a11yroute";

interface AudioSavingsPanelProps {
  result: TaskExecutionResponse | null;
  metrics: SystemMetrics | null;
  isSubmitting: boolean;
  onSpeechStateChange?: (speaking: boolean) => void;
}

const ALWAYS_CLOUD_LATENCY_MS = 1850;
const ALWAYS_CLOUD_HOURLY_USD = 14.2;

const HAZARD_LABELS = new Set([
  "bus",
  "car",
  "truck",
  "motorcycle",
  "bicycle",
  "stop sign",
  "traffic light",
  "person",
]);

function isReadableOcrToken(raw: string): boolean {
  const cleaned = raw.trim();
  if (!cleaned || cleaned.length > 24) return false;
  // Allow clean route/sign numbers like "10", "500mg", "24"
  if (/^\d{1,4}[a-zA-Z]{0,3}$/.test(cleaned)) return true;
  // Filter obvious OCR garble: >4 consecutive consonants or symbol noise
  if (/[bcdfghjklmnpqrstvwxyz]{5,}/i.test(cleaned)) return false;
  if (/[^a-zA-Z0-9\s.,:/\-']/.test(cleaned)) return false;
  // Keep readable short words / phrases with at least one vowel
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  return words.every((w) => w.length <= 14 && (/[aeiouy]/i.test(w) || /^\d+$/.test(w)));
}

function extractCleanOcr(ocr?: OcrOutput | null): string[] {
  if (!ocr || !ocr.lines || ocr.lines.length === 0) return [];
  return ocr.lines
    .filter((l) => l.confidence >= 0.55 && isReadableOcrToken(l.text))
    .map((l) => l.text.trim())
    .slice(0, 3);
}

function humanizeLabel(label: string, count: number): string {
  const normalized = label.toLowerCase();
  if (normalized === "person") {
    return count === 1 ? "1 pedestrian" : `${count} pedestrians`;
  }
  if (normalized === "bus") {
    return count === 1 ? "Bus" : `${count} buses`;
  }
  if (count === 1) {
    return `${normalized.charAt(0).toUpperCase()}${normalized.slice(1)}`;
  }
  return `${count} ${normalized}s`;
}

export function formatHumanSpokenGuidance(result: TaskExecutionResponse): string {
  const cleanOcr = extractCleanOcr(result.ocr_output);
  const detections = result.vision_output?.detections || [];

  // 1. Visual detection summary (e.g. street bus + pedestrians)
  if (detections.length > 0) {
    const counts = new Map<string, number>();
    for (const d of detections) {
      counts.set(d.label, (counts.get(d.label) || 0) + 1);
    }

    // Order vehicles/hazards before general items for clearest speech
    const sorted = Array.from(counts.entries()).sort((a, b) => {
      const aHaz = HAZARD_LABELS.has(a[0].toLowerCase()) ? 0 : 1;
      const bHaz = HAZARD_LABELS.has(b[0].toLowerCase()) ? 0 : 1;
      if (aHaz !== bHaz) return aHaz - bHaz;
      return b[1] - a[1];
    });

    const formatted = sorted
      .slice(0, 3)
      .map(([lbl, cnt]) => humanizeLabel(lbl, cnt));
    const joinedObjects =
      formatted.length === 1
        ? formatted[0]
        : `${formatted.slice(0, -1).join(", ")} and ${formatted[formatted.length - 1]}`;

    const hasHazard =
      sorted.some(([lbl]) => HAZARD_LABELS.has(lbl.toLowerCase())) ||
      result.risk.risk_level === "high" ||
      result.risk.risk_level === "critical";

    const prefix = hasHazard ? "Caution: " : "Ahead: ";
    const textMention =
      cleanOcr.length > 0 ? ` Text reads '${cleanOcr.join(" ")}'.` : "";
    const closing = hasHazard ? " Proceed carefully." : "";

    return `${prefix}${joinedObjects} detected ahead.${textMention}${closing}`;
  }

  // 2. Document / Label OCR summary
  if (result.ocr_output && result.ocr_output.line_count > 0) {
    if (cleanOcr.length > 0) {
      return `Label reads: ${cleanOcr.join(". ")}.`;
    }
    return "Text detected on the label, but focus or lighting is slightly unclear. Hold steady and move closer.";
  }

  // 3. Real Cloud VLM explanation if non-debug natural prose
  const vlmText = result.vlm_output?.assistive_response?.trim();
  if (
    vlmText &&
    result.vlm_output?.provider_mode !== "local_evidence_synthesizer" &&
    !/^(Visual scan detected|Fast-path)/i.test(vlmText)
  ) {
    return vlmText;
  }

  // 4. Low-confidence / unclear scene safe fallback
  if (result.plan.escalation_blocked_by_budget) {
    return "Caution: Lighting is unclear and Battery Saver paused Cloud AI. Move slowly and verify ahead before stepping.";
  }

  if (result.plan.escalated_at_runtime) {
    return "Caution: Scene is dim or unclear with no obstacles confirmed yet. Move slowly and proceed carefully.";
  }

  return result.assistive_response || "Scene analyzed. Proceed carefully.";
}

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

  const humanGuidance = result ? formatHumanSpokenGuidance(result) : null;

  const speakText = useCallback(
    (text: string, warnings: string[] = []) => {
      if (!speechSupported || !text) return;
      window.speechSynthesis.cancel();
      const spokenText =
        warnings.length > 0 ? `${text} ${warnings[0]}` : text;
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
      humanGuidance
    ) {
      lastSpokenTaskIdRef.current = result.task_id;
      speakText(humanGuidance, result.safety_warnings || []);
    }
  }, [autoSpeak, result, humanGuidance, speakText]);

  const handleToggleSpeech = () => {
    if (!speechSupported || !humanGuidance) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      onSpeechStateChange?.(false);
      return;
    }
    speakText(humanGuidance, result?.safety_warnings || []);
  };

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
    <div className="flex h-full flex-col justify-between p-5">
      <div className="space-y-5">
        {/* Spoken Audio Guidance Box */}
        <div
          className={`border-2 p-5 ${
            hasHazardAlert
              ? "border-[#EF4444] bg-[#EF4444]/15"
              : "border-[#FACC15] bg-[#121215]"
          }`}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span
              className={`font-mono text-[11px] font-semibold uppercase tracking-wider ${
                hasHazardAlert ? "text-[#EF4444]" : "text-[#FACC15]"
              }`}
            >
              {hasHazardAlert ? "Hazard / Escalation Alert" : "Spoken Audio Guidance"}
            </span>

            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px] uppercase text-[#FAFAFA]">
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
                disabled={!speechSupported || !humanGuidance}
                aria-label={isSpeaking ? "Stop audio guidance" : "Listen to audio guidance"}
                className="inline-flex items-center gap-2 bg-[#FACC15] px-3.5 py-1.5 font-sans text-xs font-semibold text-black transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isSpeaking ? (
                  <>
                    <span className="flex h-3 items-end gap-0.5" aria-hidden="true">
                      <span className="animate-voice-bar h-3 w-0.5 bg-black" />
                      <span
                        className="animate-voice-bar h-3 w-0.5 bg-black"
                        style={{ animationDelay: "0.15s" }}
                      />
                      <span
                        className="animate-voice-bar h-3 w-0.5 bg-black"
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
            className={`font-sans text-2xl font-medium leading-[1.35] tracking-[-0.01em] text-[#FAFAFA] md:text-[26px] ${
              isSubmitting ? "animate-pulse-line" : ""
            }`}
          >
            &ldquo;{guidanceText}&rdquo;
          </p>

          {/* Small secondary line for raw OCR output without polluting spoken guidance */}
          {result?.ocr_output?.full_text && (
            <p className="mt-3 truncate font-mono text-[11px] text-[#A1A1AA]">
              Detected OCR text: {result.ocr_output.full_text}
            </p>
          )}

          {result?.safety_warnings && result.safety_warnings.length > 0 && (
            <div className="mt-4 space-y-1 border-t border-[#EF4444]/60 pt-3">
              {result.safety_warnings.map((warn, i) => (
                <p key={i} className="font-mono text-xs font-medium text-[#EF4444]">
                  [WARNING] {warn}
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Why This Matters: 2 Big Metrics separated by solid #FACC15 vertical line */}
        <div>
          <div className="mb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
            Why This Matters
          </div>

          <div className="grid grid-cols-1 divide-y divide-[#FACC15] border-2 border-[#FACC15] bg-[#121215] sm:grid-cols-2 sm:divide-x-2 sm:divide-y-0">
            <div className="p-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Response Speed
              </div>
              <div
                className={`mt-2 font-mono text-3xl font-bold tabular-nums ${
                  result?.plan.escalated_at_runtime ? "text-[#EF4444]" : "text-[#FACC15]"
                }`}
              >
                {responseMs !== null ? `${Math.round(responseMs)} ms` : "—"}
              </div>
              <p className="mt-1.5 text-xs leading-snug text-[#A1A1AA]">
                {speedupRatio !== null ? (
                  <>
                    vs. {Math.round(fixedBaselineMs).toLocaleString()} ms standard Cloud AI{" "}
                    <span className="font-semibold text-[#FAFAFA]">
                      &mdash; {speedupRatio}x Faster
                    </span>
                  </>
                ) : (
                  "vs. 1,850 ms Always-Cloud baseline"
                )}
              </p>
            </div>

            <div className="p-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Cost &amp; Battery Saved
              </div>
              <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#FACC15]">
                {costSavedPct !== null ? `${costSavedPct}% Saved` : "—"}
              </div>
              <p className="mt-1.5 text-xs leading-snug text-[#A1A1AA]">
                compared to sending every frame to the cloud
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Wearable Runtime Cost Comparison Footer */}
      <div className="mt-5 border-t-[1.5px] border-[#FACC15] pt-3 font-mono text-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[#A1A1AA]">
          <span>
            ALWAYS-CLOUD:{" "}
            <strong className="text-[#FAFAFA]">${ALWAYS_CLOUD_HOURLY_USD.toFixed(2)}/hr</strong>
          </span>
          <span>
            A11YROUTE:{" "}
            <strong className="text-[#FACC15]">${adaptiveHourlyUsd}/hr</strong>
          </span>
          <span>LOCAL FOOTPRINT: 42.8 MB</span>
        </div>
      </div>
    </div>
  );
};
