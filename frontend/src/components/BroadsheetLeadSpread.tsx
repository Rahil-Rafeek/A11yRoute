import React, { useCallback, useEffect, useRef, useState } from "react";
import type { SystemMetrics, TaskExecutionResponse } from "../types/a11yroute";

export type OverlayMode = "all" | "yolo" | "ocr" | "off";
export type PlateMode = "static" | "webcam";

const ALWAYS_VLM_LATENCY_MS = 1850;
const ALWAYS_VLM_HOURLY_USD = 14.2;

interface BroadsheetLeadSpreadProps {
  result: TaskExecutionResponse | null;
  metrics: SystemMetrics | null;
  isSubmitting: boolean;
  previewUrl: string | null;
  imageFile: File | null;
  imageError: string | null;
  plateMode: PlateMode;
  onChangePlateMode: (mode: PlateMode) => void;
  onSelectFile: (file: File | null) => void;
  onCaptureWebcamFrame: (file: File) => Promise<void>;
  registerManualSnap?: (snapFn: (() => void) | null) => void;
  onSpeechStateChange?: (speaking: boolean) => void;
}

export const BroadsheetLeadSpread: React.FC<BroadsheetLeadSpreadProps> = ({
  result,
  metrics,
  isSubmitting,
  previewUrl,
  imageFile,
  imageError,
  plateMode,
  onChangePlateMode,
  onSelectFile,
  onCaptureWebcamFrame,
  registerManualSnap,
  onSpeechStateChange,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoSpeakLive, setAutoSpeakLive] = useState(false);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>("all");
  const [isDragging, setIsDragging] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);

  const [streamActive, setStreamActive] = useState(false);
  const [streamPaused, setStreamPaused] = useState(false);
  const [intervalMs, setIntervalMs] = useState<number>(1500);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [liveFrameCount, setLiveFrameCount] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastSpokenTaskIdRef = useRef<string | null>(null);
  const isSubmittingRef = useRef(isSubmitting);
  isSubmittingRef.current = isSubmitting;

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

  // Stop speech when unmounting
  useEffect(() => {
    return () => {
      if (speechSupported) window.speechSynthesis.cancel();
    };
  }, [speechSupported]);

  // Auto-speak on live frames when enabled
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

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreamActive(false);
  }, []);

  // Manage webcam lifecycle when plateMode changes
  useEffect(() => {
    if (plateMode !== "webcam") {
      stopCamera();
      setCameraError(null);
      return;
    }

    let cancelled = false;
    async function startCamera() {
      setCameraError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          "Camera API unavailable in this browser context. Use HTTPS / localhost or switch to Static Image."
        );
        return;
      }
      try {
        let media: MediaStream;
        try {
          media = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment", width: { ideal: 640 }, height: { ideal: 480 } },
            audio: false,
          });
        } catch {
          media = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
        if (cancelled) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = media;
        if (videoRef.current) {
          videoRef.current.srcObject = media;
          await videoRef.current.play().catch(() => undefined);
        }
        setStreamActive(true);
        setStreamPaused(false);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Camera permission denied or device busy.";
        setCameraError(`Camera unavailable: ${msg}`);
        setStreamActive(false);
      }
    }

    startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [plateMode, stopCamera]);

  const captureAndDispatchFrame = useCallback(() => {
    if (plateMode !== "webcam" || !streamActive || isSubmittingRef.current) {
      return;
    }
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) {
      return;
    }
    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
    }
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob || isSubmittingRef.current) return;
        const frameFile = new File([blob], "webcam_frame.jpg", {
          type: "image/jpeg",
        });
        setLiveFrameCount((c) => c + 1);
        void onCaptureWebcamFrame(frameFile);
      },
      "image/jpeg",
      0.85
    );
  }, [plateMode, streamActive, onCaptureWebcamFrame]);

  useEffect(() => {
    if (!registerManualSnap) return;
    if (plateMode === "webcam" && streamActive) {
      registerManualSnap(captureAndDispatchFrame);
    } else {
      registerManualSnap(null);
    }
    return () => registerManualSnap(null);
  }, [plateMode, streamActive, captureAndDispatchFrame, registerManualSnap]);

  // Continuous live frame capture interval
  useEffect(() => {
    if (plateMode !== "webcam" || !streamActive || streamPaused || intervalMs <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      captureAndDispatchFrame();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [plateMode, streamActive, streamPaused, intervalMs, captureAndDispatchFrame]);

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

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onChangePlateMode("static");
      onSelectFile(file);
    }
  };

  const overlayMatchesActive =
    Boolean(result?.has_image) &&
    ((plateMode === "webcam" && result?.image_filename === "webcam_frame.jpg") ||
      (plateMode === "static" &&
        Boolean(imageFile) &&
        result?.image_filename === imageFile?.name));

  const yoloBoxes = overlayMatchesActive ? result?.vision_output?.detections || [] : [];
  const ocrBoxes = overlayMatchesActive ? result?.ocr_output?.lines || [] : [];
  const hasAnyBoxes = yoloBoxes.length > 0 || ocrBoxes.length > 0;
  const svgW =
    result?.image_width ||
    (plateMode === "webcam" ? videoRef.current?.videoWidth : naturalSize?.w) ||
    640;
  const svgH =
    result?.image_height ||
    (plateMode === "webcam" ? videoRef.current?.videoHeight : naturalSize?.h) ||
    480;

  // Economics Ticker Calculations grounded in real session telemetry
  const baseline = result?.baseline_comparison;
  const adaptiveLatencyMs =
    metrics && metrics.total_tasks_routed > 0
      ? metrics.avg_actual_latency_ms
      : (result?.actual_total_latency_ms ?? 0);

  const avgCostRatio =
    metrics && metrics.total_tasks_routed > 0
      ? Math.max(0.03, 1 - metrics.avg_estimated_cost_savings_pct / 100)
      : baseline
        ? Math.max(0.03, baseline.adaptive_cost_units / baseline.fixed_pipeline_cost_units)
        : 0.14;
  const projectedHourlyUsd = (ALWAYS_VLM_HOURLY_USD * avgCostRatio).toFixed(2);
  const costSavedPct =
    baseline?.cost_savings_pct ??
    (metrics && metrics.total_tasks_routed > 0
      ? metrics.avg_estimated_cost_savings_pct
      : null);

  const isEscalatedOrBlocked =
    Boolean(result?.plan.escalated_at_runtime) ||
    Boolean(result?.plan.escalation_blocked_by_budget);

  const headline = isSubmitting
    ? "Profiling complexity, executing local edge models, and evaluating runtime confidence..."
    : result?.assistive_response
      ? result.assistive_response
      : "Select a specimen or switch to Live Webcam to initiate adaptive multimodal routing.";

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
      {/* Left (7 Columns): Assistive Editorial Output & Economics Ticker */}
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

          {/* Oversized Instrument Serif Pull-Quote anchored by 3px solid #D9381E */}
          <blockquote
            id="broadsheet-lead-heading"
            className="border-l-[3px] border-[#D9381E] pl-5 sm:pl-7"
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
            <div className="border-t border-b border-[#D9381E] bg-[#EBE7DD] px-3 py-2.5">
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

          {/* Read Aloud + Auto-Speak on Live Frame Toggle */}
          <div className="flex flex-wrap items-center gap-6 pt-1">
            <button
              type="button"
              onClick={handleToggleSpeech}
              disabled={!speechSupported || !result?.assistive_response}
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

            <label className="inline-flex cursor-pointer items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[#181816]">
              <input
                type="checkbox"
                checked={autoSpeakLive}
                onChange={(e) => setAutoSpeakLive(e.target.checked)}
                disabled={!speechSupported}
                className="h-3.5 w-3.5 accent-[#D9381E]"
              />
              AUTO-SPEAK ON LIVE FRAME
            </label>

            {result && (
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
                SAFETY GATE:{" "}
                {result.verification.safety_gate_satisfied ? "VERIFIED" : "REVIEW"}
              </span>
            )}
          </div>
        </div>

        {/* 4-Column Economics & Latency Ticker Strip */}
        <div className="mt-8 grid grid-cols-2 divide-x divide-y divide-[#181816] border border-[#181816] sm:grid-cols-4 sm:divide-y-0">
          <div className="p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6860]">
              Adaptive vs VLM
            </div>
            <div className="mt-1 font-sans text-xl font-semibold tracking-tight text-[#181816] sm:text-2xl">
              {adaptiveLatencyMs > 0 ? `${adaptiveLatencyMs.toFixed(0)} ms` : "—"}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-[#6B6860]">
              VS {ALWAYS_VLM_LATENCY_MS.toLocaleString()} MS CLOUD VLM
            </div>
          </div>

          <div className="p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6860]">
              Projected Hourly
            </div>
            <div className="mt-1 font-sans text-xl font-semibold tracking-tight text-[#D9381E] sm:text-2xl">
              ${projectedHourlyUsd}/hr
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-[#6B6860]">
              VS ${ALWAYS_VLM_HOURLY_USD.toFixed(2)}/HR ALWAYS-VLM
            </div>
          </div>

          <div className="p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6860]">
              Cost Saved
            </div>
            <div className="mt-1 font-sans text-xl font-semibold tracking-tight text-[#181816] sm:text-2xl">
              {costSavedPct !== null ? `${costSavedPct}%` : "—"}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-[#6B6860]">
              {baseline
                ? `${baseline.adaptive_cost_units.toFixed(1)} / ${baseline.fixed_pipeline_cost_units.toFixed(1)} UNITS`
                : "PER FRAME RATIO"}
            </div>
          </div>

          <div className="p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6860]">
              Models Pruned
            </div>
            <div className="mt-1 font-sans text-xl font-semibold tracking-tight text-[#181816] sm:text-2xl">
              {baseline ? baseline.unnecessary_stages_avoided.length : "—"}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-[#6B6860]">
              {baseline
                ? `${baseline.adaptive_executed_stages.length} STAGES RUN`
                : "CLOSED-LOOP"}
            </div>
          </div>
        </div>
      </div>

      {/* Right (5 Columns): Optical Specimen Plate (Static Image + Live Webcam) */}
      <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-5">
        <div className="space-y-3">
          {/* STATIC IMAGE / LIVE WEBCAM Sharp Editorial Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="grid grid-cols-2 divide-x divide-[#181816] border border-[#181816]"
              role="tablist"
              aria-label="Optical input source"
            >
              <button
                role="tab"
                type="button"
                aria-selected={plateMode === "static"}
                onClick={() => onChangePlateMode("static")}
                className={`px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] transition ${
                  plateMode === "static"
                    ? "bg-[#181816] text-[#F4F1EA]"
                    : "bg-transparent text-[#181816] hover:bg-[#EBE7DD]"
                }`}
              >
                STATIC IMAGE
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={plateMode === "webcam"}
                onClick={() => onChangePlateMode("webcam")}
                className={`px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] transition ${
                  plateMode === "webcam"
                    ? "bg-[#D9381E] text-[#F4F1EA]"
                    : "bg-transparent text-[#181816] hover:bg-[#EBE7DD]"
                }`}
              >
                LIVE WEBCAM
              </button>
            </div>

            {hasAnyBoxes && (plateMode === "webcam" || previewUrl) && (
              <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em]">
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
            onChange={(e) => {
              onChangePlateMode("static");
              onSelectFile(e.target.files?.[0] ?? null);
            }}
            className="sr-only"
          />

          {/* Sharp Specimen Container with Corner Crop Marks */}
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
                : "border-[#181816] bg-[#EBE7DD]"
            }`}
          >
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

            {plateMode === "webcam" ? (
              <div className="relative flex min-h-[240px] w-full flex-col items-center justify-center bg-[#181816]">
                {cameraError ? (
                  <div className="p-6 text-center text-[#F4F1EA]">
                    <p className="font-serif text-xl italic">Camera Feed Unavailable</p>
                    <p className="mt-2 font-mono text-[11px] text-[#D9381E]">
                      {cameraError}
                    </p>
                    <button
                      type="button"
                      onClick={() => onChangePlateMode("static")}
                      className="mt-4 border-b border-[#F4F1EA] pb-0.5 font-mono text-[11px] uppercase tracking-[0.14em]"
                    >
                      RETURN TO STATIC IMAGE ↗
                    </button>
                  </div>
                ) : (
                  <div className="relative inline-block w-full">
                    {/* Pulsing REC Live Edge Stream Indicator */}
                    <div className="absolute left-2 top-2 z-10 flex items-center gap-2 border border-[#181816] bg-[#F4F1EA] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#181816]">
                      <span
                        className={`inline-block h-2 w-2 bg-[#D9381E] ${
                          streamActive && !streamPaused ? "animate-pulse-line" : ""
                        }`}
                      />
                      <span>
                        {streamPaused
                          ? "PAUSED"
                          : streamActive
                            ? "REC · LIVE EDGE STREAM"
                            : "INITIALIZING..."}
                      </span>
                    </div>

                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="block max-h-[290px] w-full object-contain"
                    />

                    {hasAnyBoxes && overlayMode !== "off" && (
                      <svg
                        viewBox={`0 0 ${svgW} ${svgH}`}
                        preserveAspectRatio="none"
                        className="pointer-events-none absolute inset-0 h-full w-full"
                        aria-label="Live webcam detection bounding boxes"
                      >
                        {(overlayMode === "all" || overlayMode === "yolo") &&
                          yoloBoxes.map((det, idx) => {
                            const [x1, y1, x2, y2] = det.bbox;
                            const bw = Math.max(2, x2 - x1);
                            const bh = Math.max(2, y2 - y1);
                            const labelText = `${det.label.toUpperCase()} ${Math.round(
                              det.confidence * 100
                            )}%`;
                            const fontSize = Math.max(12, Math.round(svgW * 0.024));
                            const tagW = Math.max(66, labelText.length * fontSize * 0.64);
                            const tagH = fontSize + 8;
                            const tagY = y1 - tagH > 0 ? y1 - tagH : y1;

                            return (
                              <g key={`cam-yolo-${idx}`}>
                                <rect
                                  x={x1}
                                  y={y1}
                                  width={bw}
                                  height={bh}
                                  fill="rgba(217, 56, 30, 0.12)"
                                  stroke="#D9381E"
                                  strokeWidth={Math.max(2, svgW * 0.004)}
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
                      </svg>
                    )}
                  </div>
                )}
              </div>
            ) : previewUrl && imageFile ? (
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
                  Drag an image (.jpg, .png, .webp) onto this specimen frame or switch to
                  Live Webcam.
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

          {/* Live Webcam Controls Bar */}
          {plateMode === "webcam" && streamActive && !cameraError && (
            <div className="flex flex-wrap items-center justify-between gap-2 border border-[#181816] bg-[#EBE7DD] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em]">
              <div className="flex items-center gap-2">
                <span className="text-[#6B6860]">CADENCE:</span>
                {[
                  { label: "1.5S", ms: 1500 },
                  { label: "3.0S", ms: 3000 },
                  { label: "MANUAL", ms: 0 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setIntervalMs(opt.ms)}
                    className={`border px-1.5 py-0.5 transition ${
                      intervalMs === opt.ms
                        ? "border-[#181816] bg-[#181816] text-[#F4F1EA]"
                        : "border-transparent text-[#181816] hover:border-[#181816]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStreamPaused((p) => !p)}
                  className="border-b border-[#181816] font-bold text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
                >
                  {streamPaused ? "RESUME" : "PAUSE"}
                </button>
                <button
                  type="button"
                  onClick={captureAndDispatchFrame}
                  disabled={isSubmitting}
                  className="border border-[#181816] bg-[#181816] px-2 py-0.5 font-bold text-[#F4F1EA] hover:border-[#D9381E] hover:bg-[#D9381E] disabled:opacity-40"
                >
                  MANUAL SNAP
                </button>
              </div>
            </div>
          )}

          {imageError && (
            <p role="alert" className="font-mono text-xs text-[#D9381E]">
              [INPUT ERROR] {imageError}
            </p>
          )}
        </div>

        {/* Archival Specimen Caption Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#181816] pt-3">
          <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#181816]">
            FIG. 01 — OPTICAL TELEMETRY
            {plateMode === "webcam" ? (
              <span className="ml-2 text-[#6B6860]">
                (LIVE STREAM · {liveFrameCount} FRAMES)
              </span>
            ) : (
              imageFile && (
                <span className="ml-2 text-[#6B6860]">
                  ({imageFile.name}
                  {result?.image_width && result?.image_height && overlayMatchesActive
                    ? ` · ${result.image_width}×${result.image_height}`
                    : ""}
                  )
                </span>
              )
            )}
          </div>

          {plateMode === "static" && (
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
          )}
        </div>
      </div>
    </section>
  );
};
