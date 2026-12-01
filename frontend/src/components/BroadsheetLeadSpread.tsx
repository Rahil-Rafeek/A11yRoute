import React, { useEffect, useRef, useState } from "react";
import type { TaskExecutionResponse } from "../types/a11yroute";

export type OverlayMode = "all" | "yolo" | "ocr" | "off";

interface BroadsheetLeadSpreadProps {
  result: TaskExecutionResponse | null;
  isSubmitting: boolean;
  previewUrl: string | null;
  imageFile: File | null;
  imageError: string | null;
  onSelectFile: (file: File | null) => void;
  onSpeechStateChange?: (speaking: boolean) => void;
}

export const BroadsheetLeadSpread: React.FC<BroadsheetLeadSpreadProps> = ({
  result,
  isSubmitting,
  previewUrl,
  imageFile,
  imageError,
  onSelectFile,
  onSpeechStateChange,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>("all");
  const [isDragging, setIsDragging] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const speechSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => {
    return () => {
      if (speechSupported) window.speechSynthesis.cancel();
      setIsSpeaking(false);
      onSpeechStateChange?.(false);
    };
  }, [result?.task_id, speechSupported, onSpeechStateChange]);

  const handleToggleSpeech = () => {
    const text = result?.assistive_response;
    if (!speechSupported || !text) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      onSpeechStateChange?.(false);
      return;
    }
    window.speechSynthesis.cancel();
    const warnings = result?.safety_warnings || [];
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
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onSelectFile(file);
  };

  const overlayMatchesActive =
    Boolean(result?.has_image) &&
    Boolean(imageFile) &&
    result?.image_filename === imageFile?.name;

  const yoloBoxes = overlayMatchesActive ? result?.vision_output?.detections || [] : [];
  const ocrBoxes = overlayMatchesActive ? result?.ocr_output?.lines || [] : [];
  const hasAnyBoxes = yoloBoxes.length > 0 || ocrBoxes.length > 0;
  const svgW = result?.image_width || naturalSize?.w || 640;
  const svgH = result?.image_height || naturalSize?.h || 480;

  const baseline = result?.baseline_comparison;
  const isEscalatedOrBlocked =
    Boolean(result?.plan.escalated_at_runtime) ||
    Boolean(result?.plan.escalation_blocked_by_budget);

  const headline = isSubmitting
    ? "Profiling task complexity, executing perception stages, and evaluating runtime confidence..."
    : result?.assistive_response
      ? result.assistive_response
      : "Select a scenario or attach an optical specimen to initiate adaptive multimodal routing.";

  const eyebrowLabel = result
    ? `PATHWAY: ${result.plan.pathway_id.toUpperCase()} · ${
        result.plan.escalated_at_runtime
          ? "RUNTIME ESCALATION"
          : result.plan.escalation_blocked_by_budget
            ? "BUDGET ABSTENTION"
            : "ADAPTIVE FAST PATH"
      }`
    : "SPECIFICATION 01 · EDITORIAL GUIDANCE";

  return (
    <section
      aria-labelledby="broadsheet-lead-heading"
      className="grid grid-cols-1 divide-y divide-[#181816] lg:grid-cols-12 lg:divide-x lg:divide-y-0"
    >
      {/* Left (7 Columns): The Editorial Pull-Quote Output */}
      <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`font-mono text-[11px] uppercase tracking-[0.14em] ${
                isEscalatedOrBlocked ? "font-bold text-[#D9381E]" : "text-[#6B6860]"
              }`}
            >
              {eyebrowLabel}
            </span>
            {result?.vlm_output && (
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
                ENGINE: {result.vlm_output.provider_mode.toUpperCase()} · CONF{" "}
                {Math.round(result.vlm_output.confidence * 100)}%
              </span>
            )}
          </div>

          {/* Oversized Instrument Serif Pull-Quote with Vermilion Editorial Bar */}
          <blockquote
            id="broadsheet-lead-heading"
            className="border-l-4 border-[#D9381E] pl-5 sm:pl-7"
          >
            <p
              className={`font-serif text-3xl leading-[1.15] tracking-[-0.03em] text-[#181816] sm:text-4xl md:text-[42px] ${
                isSubmitting ? "animate-pulse-line italic" : ""
              }`}
            >
              {headline}
            </p>
          </blockquote>

          {result?.vlm_output?.reasoning_summary && (
            <p className="max-w-2xl text-sm leading-relaxed text-[#6B6860]">
              {result.vlm_output.reasoning_summary}
            </p>
          )}

          {result?.safety_warnings && result.safety_warnings.length > 0 && (
            <div className="border-t border-b border-[#D9381E] py-3">
              {result.safety_warnings.map((warn, i) => (
                <p
                  key={i}
                  className="font-mono text-xs leading-relaxed text-[#D9381E]"
                >
                  [SAFETY NOTICE] {warn}
                </p>
              ))}
            </div>
          )}

          {/* Minimalist Read Aloud Underline Trigger */}
          <div className="flex flex-wrap items-center gap-6 pt-1">
            <button
              type="button"
              onClick={handleToggleSpeech}
              disabled={!speechSupported || !result?.assistive_response || isSubmitting}
              aria-label={isSpeaking ? "Stop reading aloud" : "Read assistive guidance aloud"}
              className="inline-flex items-center gap-2.5 border-b border-[#181816] pb-1 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#181816] transition hover:border-[#D9381E] hover:text-[#D9381E] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isSpeaking ? (
                <>
                  <span className="flex h-3 items-end gap-0.5" aria-hidden="true">
                    <span className="animate-voice-bar h-3 w-0.5 bg-[#D9381E]" />
                    <span
                      className="animate-voice-bar h-3 w-0.5 bg-[#D9381E]"
                      style={{ animationDelay: "0.15s" }}
                    />
                    <span
                      className="animate-voice-bar h-3 w-0.5 bg-[#D9381E]"
                      style={{ animationDelay: "0.3s" }}
                    />
                  </span>
                  <span>STOP AUDIO</span>
                </>
              ) : (
                <span>READ ALOUD ↗</span>
              )}
            </button>

            {result && (
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
                MEASURED: {result.actual_total_latency_ms.toFixed(1)} MS · SAFETY GATE:{" "}
                {result.verification.safety_gate_satisfied ? "VERIFIED" : "REVIEW"}
              </span>
            )}
          </div>
        </div>

        {/* 3-Column Typographic Savings Strip separated by 1px vertical rules */}
        <div className="mt-8 grid grid-cols-3 divide-x divide-[#181816] border-t border-[#181816] pt-5">
          <div className="pr-4">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              Latency Saved
            </div>
            <div className="mt-1 font-sans text-2xl font-semibold tracking-tight text-[#181816] sm:text-3xl">
              {baseline ? `${baseline.latency_savings_pct}%` : "—"}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-[#6B6860]">
              {baseline ? `${baseline.latency_saved_vs_fixed_ms} MS SAVED` : "AWAITING RUN"}
            </div>
          </div>

          <div className="px-4">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              Cost Saved
            </div>
            <div className="mt-1 font-sans text-2xl font-semibold tracking-tight text-[#D9381E] sm:text-3xl">
              {baseline ? `${baseline.cost_savings_pct}%` : "—"}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-[#6B6860]">
              {baseline
                ? `${baseline.adaptive_cost_units.toFixed(1)} / ${baseline.fixed_pipeline_cost_units.toFixed(1)} UNITS`
                : "VS FIXED BASELINE"}
            </div>
          </div>

          <div className="pl-4">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              Models Pruned
            </div>
            <div className="mt-1 font-sans text-2xl font-semibold tracking-tight text-[#181816] sm:text-3xl">
              {baseline ? baseline.unnecessary_stages_avoided.length : "—"}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-[#6B6860]">
              {baseline
                ? `${baseline.adaptive_executed_stages.length} STAGES EXECUTED`
                : "ADAPTIVE GRAPH"}
            </div>
          </div>
        </div>
      </div>

      {/* Right (5 Columns): Optical Specimen Plate */}
      <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-5">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              OPTICAL SPECIMEN PLATE
            </span>

            {hasAnyBoxes && previewUrl && (
              <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em]">
                {(["all", "yolo", "ocr", "off"] as OverlayMode[]).map((mode, i) => (
                  <React.Fragment key={mode}>
                    {i > 0 && <span className="text-[#6B6860]">/</span>}
                    <button
                      type="button"
                      onClick={() => setOverlayMode(mode)}
                      className={`pb-0.5 transition ${
                        overlayMode === mode
                          ? "border-b-2 border-[#D9381E] font-bold text-[#181816]"
                          : "text-[#6B6860] hover:text-[#181816]"
                      }`}
                    >
                      {mode}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            id="specimen-upload-input"
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            onChange={(e) => onSelectFile(e.target.files?.[0] ?? null)}
            className="sr-only"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`relative border p-2 transition ${
              isDragging
                ? "border-[#D9381E] bg-[#D9381E]/5"
                : "border-[#181816] bg-[#EFECE6]"
            }`}
          >
            {/* Architectural Corner Crop Marks */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -left-2 -top-2 font-mono text-xs text-[#181816]"
            >
              +
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-2 -top-2 font-mono text-xs text-[#181816]"
            >
              +
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-2 -left-2 font-mono text-xs text-[#181816]"
            >
              +
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-2 -right-2 font-mono text-xs text-[#181816]"
            >
              +
            </span>

            {previewUrl && imageFile ? (
              <div className="relative flex min-h-[240px] w-full items-center justify-center bg-[#181816]">
                <div className="relative inline-block max-h-[290px]">
                  <img
                    src={previewUrl}
                    alt={`Optical specimen ${imageFile.name}`}
                    onLoad={(e) =>
                      setNaturalSize({
                        w: e.currentTarget.naturalWidth,
                        h: e.currentTarget.naturalHeight,
                      })
                    }
                    className="block max-h-[290px] w-auto max-w-full object-contain"
                  />

                  {hasAnyBoxes && overlayMode !== "off" && (
                    <svg
                      viewBox={`0 0 ${svgW} ${svgH}`}
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                      aria-label="Vector bounding box overlay"
                    >
                      {(overlayMode === "all" || overlayMode === "yolo") &&
                        yoloBoxes.map((det, idx) => {
                          const [x1, y1, x2, y2] = det.bbox;
                          const bw = Math.max(2, x2 - x1);
                          const bh = Math.max(2, y2 - y1);
                          const labelText = `${det.label.toUpperCase()} ${Math.round(
                            det.confidence * 100
                          )}%`;
                          const fontSize = Math.max(12, Math.round(svgW * 0.023));
                          const tagW = Math.max(66, labelText.length * fontSize * 0.64);
                          const tagH = fontSize + 8;
                          const tagY = y1 - tagH > 0 ? y1 - tagH : y1;

                          return (
                            <g key={`yolo-${idx}`}>
                              <rect
                                x={x1}
                                y={y1}
                                width={bw}
                                height={bh}
                                fill="rgba(217, 56, 30, 0.10)"
                                stroke="#D9381E"
                                strokeWidth={Math.max(2, svgW * 0.0035)}
                              />
                              <rect
                                x={x1}
                                y={tagY}
                                width={tagW}
                                height={tagH}
                                fill="#D9381E"
                              />
                              <text
                                x={x1 + 5}
                                y={tagY + fontSize + 1}
                                fill="#F4F1EA"
                                fontSize={fontSize}
                                fontWeight="700"
                                fontFamily="Space Mono, monospace"
                              >
                                {labelText}
                              </text>
                            </g>
                          );
                        })}

                      {(overlayMode === "all" || overlayMode === "ocr") &&
                        ocrBoxes.map((line, idx) => {
                          const [x1, y1, x2, y2] = line.bbox;
                          const bw = Math.max(2, x2 - x1);
                          const bh = Math.max(2, y2 - y1);
                          return (
                            <g key={`ocr-${idx}`}>
                              <rect
                                x={x1}
                                y={y1}
                                width={bw}
                                height={bh}
                                fill="rgba(244, 241, 234, 0.12)"
                                stroke="#181816"
                                strokeWidth={Math.max(1.5, svgW * 0.003)}
                                strokeDasharray="6 3"
                              />
                            </g>
                          );
                        })}
                    </svg>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex min-h-[240px] flex-col items-center justify-center p-6 text-center">
                <p className="font-serif text-2xl italic text-[#181816]">
                  No Optical Plate Loaded
                </p>
                <p className="mt-2 max-w-xs text-xs text-[#6B6860]">
                  Drag an image (.jpg, .png, .webp) onto this specimen frame or pick a
                  numbered preset below.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 border-b border-[#181816] pb-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
                >
                  LOAD LOCAL SPECIMEN ↗
                </button>
              </div>
            )}
          </div>

          {imageError && (
            <p role="alert" className="font-mono text-xs text-[#D9381E]">
              [INPUT ERROR] {imageError}
            </p>
          )}
        </div>

        {/* Specimen Caption & Controls */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#181816] pt-3">
          <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#181816]">
            FIG. 01 — OPTICAL TELEMETRY
            {imageFile && (
              <span className="ml-2 text-[#6B6860]">
                ({imageFile.name}
                {result?.image_width && result?.image_height && overlayMatchesActive
                  ? ` · ${result.image_width}×${result.image_height}`
                  : ""}
                )
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.12em]">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="border-b border-[#181816] text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
            >
              {imageFile ? "REPLACE" : "UPLOAD"}
            </button>
            {imageFile && (
              <button
                type="button"
                onClick={() => onSelectFile(null)}
                className="border-b border-[#D9381E] text-[#D9381E] hover:text-[#181816]"
              >
                CLEAR
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
