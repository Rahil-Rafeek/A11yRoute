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
          "Camera API unavailable in this browser context. Use localhost/HTTPS or switch to Upload Image."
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
    <div>
      {/* Clean Toggle: Upload Image | Live Webcam */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex rounded-xl border border-white/[0.08] bg-[#08090D] p-1"
          role="tablist"
          aria-label="Camera input source"
        >
          <button
            role="tab"
            type="button"
            aria-selected={plateMode === "static"}
            onClick={() => onChangePlateMode("static")}
            className={`rounded-lg px-3 py-1.5 font-sans text-xs font-semibold transition-all duration-150 active:scale-[0.98] ${
              plateMode === "static"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Upload Image
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={plateMode === "webcam"}
            onClick={() => onChangePlateMode("webcam")}
            className={`rounded-lg px-3 py-1.5 font-sans text-xs font-semibold transition-all duration-150 active:scale-[0.98] ${
              plateMode === "webcam"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Live Webcam
          </button>
        </div>

        {plateMode === "static" && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 font-sans text-xs font-medium text-slate-200 transition-all duration-150 hover:border-white/25 hover:bg-white/10 active:scale-[0.98]"
          >
            {imageFile ? "Change Image" : "Browse File"}
          </button>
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

      {/* Sharp Camera Preview Frame */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative aspect-[4/3] w-full overflow-hidden rounded-xl border transition ${
          isDragging
            ? "border-emerald-400 bg-emerald-500/10"
            : "border-white/10 bg-[#08090D]"
        }`}
      >
        {plateMode === "webcam" ? (
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#08090D]">
            {cameraError ? (
              <div className="p-6 text-center">
                <p className="font-sans text-sm font-semibold text-white">
                  Camera Feed Unavailable
                </p>
                <p className="mt-2 font-mono text-xs text-rose-400">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => onChangePlateMode("static")}
                  className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 font-sans text-xs font-semibold text-slate-950 transition-all duration-150 hover:bg-emerald-400 active:scale-[0.98]"
                >
                  Switch to Upload Image
                </button>
              </div>
            ) : (
              <div className="relative flex h-full w-full items-center justify-center">
                <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-full border border-white/10 bg-[#08090D]/85 px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-emerald-400 backdrop-blur-md">
                  <span
                    className={`inline-block h-2 w-2 rounded-full bg-rose-500 ${
                      streamActive && !streamPaused ? "animate-pulse" : ""
                    }`}
                  />
                  <span>
                    {streamPaused
                      ? "PAUSED"
                      : streamActive
                        ? `LIVE CAM · ${liveFrameCount} FRAMES`
                        : "STARTING CAMERA..."}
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
                        const fontSize = Math.max(12, Math.round(svgW * 0.025));
                        const tagW = Math.max(70, labelText.length * fontSize * 0.64);
                        const tagH = fontSize + 8;
                        const tagY = y1 - tagH > 0 ? y1 - tagH : y1;

                        return (
                          <g key={`cam-yolo-${idx}`}>
                            <rect
                              x={x1}
                              y={y1}
                              width={bw}
                              height={bh}
                              rx="4"
                              fill="rgba(244, 63, 94, 0.14)"
                              stroke="#F43F5E"
                              strokeWidth={Math.max(2.5, svgW * 0.004)}
                            />
                            <rect
                              x={x1}
                              y={tagY}
                              width={tagW}
                              height={tagH}
                              rx="3"
                              fill="#F43F5E"
                            />
                            <text
                              x={x1 + 5}
                              y={tagY + fontSize + 1}
                              fill="#FFFFFF"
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
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#08090D]">
            <img
              src={previewUrl}
              alt={`Camera preview: ${imageFile.name}`}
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
                aria-label="Detected hazards and text regions"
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
                    const tagW = Math.max(70, labelText.length * fontSize * 0.64);
                    const tagH = fontSize + 8;
                    const tagY = y1 - tagH > 0 ? y1 - tagH : y1;

                    return (
                      <g key={`yolo-${idx}`}>
                        <rect
                          x={x1}
                          y={y1}
                          width={bw}
                          height={bh}
                          rx="4"
                          fill="rgba(244, 63, 94, 0.14)"
                          stroke="#F43F5E"
                          strokeWidth={Math.max(2.5, svgW * 0.004)}
                        />
                        <rect
                          x={x1}
                          y={tagY}
                          width={tagW}
                          height={tagH}
                          rx="3"
                          fill="#F43F5E"
                        />
                        <text
                          x={x1 + 5}
                          y={tagY + fontSize + 1}
                          fill="#FFFFFF"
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
                          rx="3"
                          fill="rgba(245, 158, 11, 0.14)"
                          stroke="#F59E0B"
                          strokeWidth={Math.max(2, svgW * 0.0035)}
                        />
                      </g>
                    );
                  })}
              </svg>
            )}
          </div>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
            <p className="font-sans text-sm font-semibold text-white">
              Drop a camera frame or select a scenario below
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Supports JPG, PNG, WebP or live webcam feed.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 font-sans text-xs font-semibold text-slate-950 transition-all duration-150 hover:bg-emerald-400 active:scale-[0.98]"
            >
              Choose Image
            </button>
          </div>
        )}
      </div>

      {/* Bounding Box Legend & Filter */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-rose-400">
            <span className="inline-block h-2 w-2 rounded-full bg-rose-500" />
            Hazards / Objects
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-400">
            <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
            OCR Text
          </span>
        </div>

        {hasAnyBoxes && (
          <div className="flex items-center gap-1.5 uppercase text-slate-400">
            {(["all", "yolo", "ocr", "off"] as OverlayMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setOverlayMode(mode)}
                className={`rounded-md px-2 py-0.5 transition-all duration-150 active:scale-[0.98] ${
                  overlayMode === mode
                    ? "bg-white/10 font-semibold text-white"
                    : "hover:text-white"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Live Webcam Cadence Bar */}
      {plateMode === "webcam" && streamActive && !cameraError && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#08090D] px-3 py-2 font-mono text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">RATE:</span>
            {[
              { label: "1.5s", ms: 1500 },
              { label: "3.0s", ms: 3000 },
              { label: "Manual", ms: 0 },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setIntervalMs(opt.ms)}
                className={`rounded-lg px-2 py-1 transition-all duration-150 active:scale-[0.98] ${
                  intervalMs === opt.ms
                    ? "bg-emerald-500 font-semibold text-slate-950"
                    : "bg-white/5 text-slate-300 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStreamPaused((p) => !p)}
              className="rounded-lg bg-white/5 px-2.5 py-1 text-slate-300 transition-all duration-150 hover:text-white active:scale-[0.98]"
            >
              {streamPaused ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              onClick={captureAndDispatchFrame}
              disabled={isSubmitting}
              className="rounded-lg bg-emerald-500 px-3 py-1 font-semibold text-slate-950 transition-all duration-150 active:scale-[0.98] disabled:opacity-40"
            >
              Snap Now
            </button>
          </div>
        </div>
      )}

      {imageError && (
        <p
          role="alert"
          className="mt-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-300"
        >
          {imageError}
        </p>
      )}
    </div>
  );
};
