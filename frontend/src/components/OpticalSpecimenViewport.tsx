import React, { useCallback, useEffect, useRef, useState } from "react";
import type { TaskExecutionResponse } from "../types/a11yroute";

export type OverlayMode = "all" | "yolo" | "ocr" | "off";
export type PlateMode = "static" | "webcam";

interface OpticalSpecimenViewportProps {
  result: TaskExecutionResponse | null;
  isSubmitting: boolean;
  previewUrl: string | null;
  imageFile: File | null;
  imageError: string | null;
  plateMode: PlateMode;
  onChangePlateMode: (mode: PlateMode) => void;
  onSelectFile: (file: File | null) => void;
  onCaptureWebcamFrame: (file: File) => Promise<void>;
  registerManualSnap?: (snapFn: (() => void) | null) => void;
}

export const OpticalSpecimenViewport: React.FC<OpticalSpecimenViewportProps> = ({
  result,
  isSubmitting,
  previewUrl,
  imageFile,
  imageError,
  plateMode,
  onChangePlateMode,
  onSelectFile,
  onCaptureWebcamFrame,
  registerManualSnap,
}) => {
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
  const isSubmittingRef = useRef(isSubmitting);
  isSubmittingRef.current = isSubmitting;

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
          "Camera API unavailable in this browser context. Use localhost/HTTPS or switch to Static Image."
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

  useEffect(() => {
    if (plateMode !== "webcam" || !streamActive || streamPaused || intervalMs <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      captureAndDispatchFrame();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [plateMode, streamActive, streamPaused, intervalMs, captureAndDispatchFrame]);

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

  return (
    <div className="border-b border-[#181816] p-6">
      {/* Sharp Toggle Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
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
            className={`px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.12em] transition ${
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
            className={`px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.12em] transition ${
              plateMode === "webcam"
                ? "bg-[#D9381E] text-[#F4F1EA]"
                : "bg-transparent text-[#181816] hover:bg-[#EBE7DD]"
            }`}
          >
            LIVE WEBCAM
          </button>
        </div>

        {hasAnyBoxes && (plateMode === "webcam" || previewUrl) && (
          <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em]">
            {(["all", "yolo", "ocr", "off"] as OverlayMode[]).map((mode, i) => (
              <React.Fragment key={mode}>
                {i > 0 && <span className="text-[#6B6860]">/</span>}
                <button
                  type="button"
                  onClick={() => setOverlayMode(mode)}
                  className={`pb-0.5 transition ${
                    overlayMode === mode
                      ? "border-b-2 border-[#D9381E] font-semibold text-[#181816]"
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

      {/* Locked 4:3 Optical Specimen Frame */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative aspect-[4/3] w-full border p-1.5 transition ${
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
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#181816]">
            {cameraError ? (
              <div className="p-6 text-center text-[#F4F1EA]">
                <p className="font-sans text-base font-semibold">Camera Feed Unavailable</p>
                <p className="mt-2 font-mono text-[11px] text-[#D9381E]">
                  {cameraError}
                </p>
                <button
                  type="button"
                  onClick={() => onChangePlateMode("static")}
                  className="mt-4 border-b border-[#F4F1EA] pb-0.5 font-mono text-[11px] uppercase tracking-[0.12em]"
                >
                  RETURN TO STATIC IMAGE ↗
                </button>
              </div>
            ) : (
              <div className="relative flex h-full w-full items-center justify-center">
                <div className="absolute left-2 top-2 z-10 flex items-center gap-2 border border-[#181816] bg-[#F4F1EA] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#181816]">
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
                  className="h-full w-full object-contain"
                />

                {hasAnyBoxes && overlayMode !== "off" && (
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    preserveAspectRatio="xMidYMid meet"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                    aria-label="Live webcam bounding boxes"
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
                              fontWeight="600"
                              fontFamily="Geist Mono, monospace"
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
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#181816]">
            <div className="relative flex h-full w-full items-center justify-center">
              <img
                src={previewUrl}
                alt={`Optical specimen ${imageFile.name}`}
                onLoad={(e) =>
                  setNaturalSize({
                    w: e.currentTarget.naturalWidth,
                    h: e.currentTarget.naturalHeight,
                  })
                }
                className="max-h-full max-w-full object-contain"
              />

              {hasAnyBoxes && overlayMode !== "off" && (
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  preserveAspectRatio="xMidYMid meet"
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
                            fontWeight="600"
                            fontFamily="Geist Mono, monospace"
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
          <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
            <p className="font-sans text-base font-medium text-[#181816]">
              No Optical Specimen Loaded
            </p>
            <p className="mt-1.5 max-w-xs text-xs text-[#6B6860]">
              Drop an image (.jpg, .png, .webp) here or switch to Live Webcam.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 border-b border-[#181816] pb-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
            >
              UPLOAD SPECIMEN ↗
            </button>
          </div>
        )}
      </div>

      {/* Live Webcam Cadence Bar */}
      {plateMode === "webcam" && streamActive && !cameraError && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-[#181816] bg-[#EBE7DD] px-3 py-2 font-mono text-[11px] uppercase tracking-[0.1em]">
          <div className="flex items-center gap-1.5">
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
              className="border-b border-[#181816] font-semibold text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
            >
              {streamPaused ? "RESUME" : "PAUSE"}
            </button>
            <button
              type="button"
              onClick={captureAndDispatchFrame}
              disabled={isSubmitting}
              className="border border-[#181816] bg-[#181816] px-2 py-0.5 font-semibold text-[#F4F1EA] hover:border-[#D9381E] hover:bg-[#D9381E] disabled:opacity-40"
            >
              MANUAL SNAP
            </button>
          </div>
        </div>
      )}

      {imageError && (
        <p role="alert" className="mt-2 font-mono text-xs text-[#D9381E]">
          [INPUT ERROR] {imageError}
        </p>
      )}

      {/* FIG. 01 Caption Bar */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[#181816]">
        <span className="tabular-nums">
          FIG. 01 — OPTICAL TELEMETRY
          {plateMode === "webcam" ? (
            <span className="ml-2 text-[#6B6860]">
              (LIVE · {liveFrameCount} FRAMES)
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
        </span>

        {plateMode === "static" && (
          <div className="flex items-center gap-3">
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
  );
};
