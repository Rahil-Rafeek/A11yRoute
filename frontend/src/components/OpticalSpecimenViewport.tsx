import React, { useCallback, useEffect, useRef, useState } from "react";
import type { TaskExecutionResponse } from "../types/a11yroute";
import { SpatialMiniRadar } from "./SpatialMiniRadar";

export type OverlayMode = "all" | "yolo" | "ocr" | "off";
export type PlateMode = "static" | "webcam";
export type WebcamLoopPhase = "idle" | "scanning" | "speaking" | "cooldown" | "paused";

interface OpticalSpecimenViewportProps {
  result: TaskExecutionResponse | null;
  isSubmitting: boolean;
  previewUrl: string | null;
  imageFile: File | null;
  imageError: string | null;
  plateMode: PlateMode;
  webcamPhase: WebcamLoopPhase;
  onChangePlateMode: (mode: PlateMode) => void;
  onSelectFile: (file: File | null) => void;
  onCaptureWebcamFrame: (file: File) => Promise<void>;
  onCooldownStateChange?: (inCooldown: boolean) => void;
  registerManualSnap?: (snapFn: (() => void) | null) => void;
}

function dataUrlToJpegFile(dataUrl: string, filename: string): File {
  const parts = dataUrl.split(",");
  const byteString = atob(parts[1] || "");
  const buf = new Uint8Array(byteString.length);
  for (let i = 0; i < byteString.length; i++) {
    buf[i] = byteString.charCodeAt(i);
  }
  return new File([buf], filename, { type: "image/jpeg" });
}

export const OpticalSpecimenViewport: React.FC<OpticalSpecimenViewportProps> = ({
  result,
  isSubmitting,
  previewUrl,
  imageFile,
  imageError,
  plateMode,
  webcamPhase,
  onChangePlateMode,
  onSelectFile,
  onCaptureWebcamFrame,
  onCooldownStateChange,
  registerManualSnap,
}) => {
  const [overlayMode, setOverlayMode] = useState<OverlayMode>("all");
  const [isDragging, setIsDragging] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);

  const [streamActive, setStreamActive] = useState(false);
  const [streamPaused, setStreamPaused] = useState(false);
  const [localCooldown, setLocalCooldown] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [liveFrameCount, setLiveFrameCount] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isLoopActiveRef = useRef(false);
  const isSubmittingRef = useRef(isSubmitting);
  isSubmittingRef.current = isSubmitting;
  const onCaptureRef = useRef(onCaptureWebcamFrame);
  onCaptureRef.current = onCaptureWebcamFrame;

  const stopCamera = useCallback(() => {
    isLoopActiveRef.current = false;
    setLocalCooldown(false);
    onCooldownStateChange?.(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreamActive(false);
  }, [onCooldownStateChange]);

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
            video: {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              facingMode: "environment",
            },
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

  // Capture un-mirrored HD frame from native video dimensions at 0.92 JPEG quality
  const captureUnmirroredFrameFile = useCallback((): File | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth <= 0) {
      return null;
    }
    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
    }
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Draw un-mirrored true pixels so OCR reads text forward cleanly
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    return dataUrlToJpegFile(dataUrl, "webcam_frame.jpg");
  }, []);

  const handleManualSnap = useCallback(() => {
    if (plateMode !== "webcam" || !streamActive || isSubmittingRef.current) {
      return;
    }
    const frameFile = captureUnmirroredFrameFile();
    if (!frameFile) return;
    setLiveFrameCount((c) => c + 1);
    void onCaptureRef.current(frameFile);
  }, [plateMode, streamActive, captureUnmirroredFrameFile]);

  useEffect(() => {
    if (!registerManualSnap) return;
    if (plateMode === "webcam" && streamActive) {
      registerManualSnap(handleManualSnap);
    } else {
      registerManualSnap(null);
    }
    return () => registerManualSnap(null);
  }, [plateMode, streamActive, handleManualSnap, registerManualSnap]);

  // Sequential Speak-Then-Capture Async Loop (ZERO blind setInterval)
  useEffect(() => {
    if (plateMode !== "webcam" || !streamActive || streamPaused) {
      isLoopActiveRef.current = false;
      setLocalCooldown(false);
      onCooldownStateChange?.(false);
      return;
    }

    isLoopActiveRef.current = true;

    const runSequentialLoop = async () => {
      while (isLoopActiveRef.current) {
        // Wait until video frame buffer is ready
        const video = videoRef.current;
        if (!video || video.readyState < 2 || video.videoWidth <= 0) {
          await new Promise((r) => setTimeout(r, 150));
          continue;
        }

        const frameFile = captureUnmirroredFrameFile();
        if (!frameFile) {
          await new Promise((r) => setTimeout(r, 150));
          continue;
        }

        setLiveFrameCount((c) => c + 1);
        setLocalCooldown(false);
        onCooldownStateChange?.(false);

        // Awaits both /api/v1/tasks/route-with-image AND full utterance.onend speech completion
        await onCaptureRef.current(frameFile);

        if (!isLoopActiveRef.current) break;

        // Wait 1.5s cooldown after speech completes before scanning next frame
        setLocalCooldown(true);
        onCooldownStateChange?.(true);
        await new Promise((r) => setTimeout(r, 1500));
        setLocalCooldown(false);
        onCooldownStateChange?.(false);
      }
    };

    void runSequentialLoop();

    return () => {
      isLoopActiveRef.current = false;
      setLocalCooldown(false);
      onCooldownStateChange?.(false);
    };
  }, [
    plateMode,
    streamActive,
    streamPaused,
    captureUnmirroredFrameFile,
    onCooldownStateChange,
  ]);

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

  let statusLabel = `LIVE · ${liveFrameCount} FRAMES`;
  if (streamPaused) {
    statusLabel = "PAUSED";
  } else if (webcamPhase === "scanning") {
    statusLabel = "SCANNING FRAME...";
  } else if (webcamPhase === "speaking") {
    statusLabel = "SPEAKING GUIDANCE...";
  } else if (localCooldown || webcamPhase === "cooldown") {
    statusLabel = "NEXT SCAN IN 1.5S";
  } else if (!streamActive) {
    statusLabel = "STARTING HD CAMERA...";
  }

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
                <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-full border border-white/10 bg-[#08090D]/90 px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-emerald-400 backdrop-blur-md">
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${
                      webcamPhase === "speaking"
                        ? "bg-amber-400 animate-pulse"
                        : webcamPhase === "scanning"
                          ? "bg-emerald-400 animate-ping"
                          : "bg-rose-500"
                    }`}
                  />
                  <span>{statusLabel}</span>
                </div>

                {/* Natural mirrored preview while capture canvas stays un-mirrored */}
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full scale-x-[-1] object-contain"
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
                        // Mirror X position to align cleanly with visually mirrored <video>
                        const drawX1 = Math.max(0, svgW - x2);
                        const labelText = `${det.label.toUpperCase()} ${Math.round(
                          det.confidence * 100
                        )}%`;
                        const fontSize = Math.max(14, Math.round(svgW * 0.022));
                        const tagW = Math.max(76, labelText.length * fontSize * 0.64);
                        const tagH = fontSize + 10;
                        const tagY = y1 - tagH > 0 ? y1 - tagH : y1;

                        return (
                          <g key={`cam-yolo-${idx}`}>
                            <rect
                              x={drawX1}
                              y={y1}
                              width={bw}
                              height={bh}
                              rx="4"
                              fill="rgba(244, 63, 94, 0.14)"
                              stroke="#F43F5E"
                              strokeWidth={Math.max(2.5, svgW * 0.0035)}
                            />
                            <rect
                              x={drawX1}
                              y={tagY}
                              width={tagW}
                              height={tagH}
                              rx="3"
                              fill="#F43F5E"
                            />
                            <text
                              x={drawX1 + 6}
                              y={tagY + fontSize + 2}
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
              Supports JPG, PNG, WebP or live HD webcam feed.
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

      {/* 3D Spatial Mini-Radar / Vision Cone Indicator */}
      <SpatialMiniRadar
        result={result}
        isScanning={isSubmitting || webcamPhase === "scanning"}
      />

      {/* Sequential Speak-Then-Capture Loop Controls */}
      {plateMode === "webcam" && streamActive && !cameraError && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#08090D] px-3 py-2 font-mono text-[11px]">
          <span className="text-slate-300">
            {statusLabel} <span className="text-slate-500">({liveFrameCount})</span>
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStreamPaused((p) => !p)}
              className="rounded-lg bg-white/5 px-2.5 py-1 text-slate-300 transition-all duration-150 hover:text-white active:scale-[0.98]"
            >
              {streamPaused ? "Resume Loop" : "Pause Loop"}
            </button>
            <button
              type="button"
              onClick={handleManualSnap}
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
