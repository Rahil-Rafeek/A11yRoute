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
  backendError?: string | null;
  plateMode: PlateMode;
  isPaused: boolean;
  webcamPhase: WebcamLoopPhase;
  onChangePlateMode: (mode: PlateMode) => void;
  onTogglePaused: () => void;
  onUploadCustomFile: (file: File) => void;
  onCaptureWebcamFrame: (
    file: File,
    isCycleStillValid: () => boolean
  ) => Promise<void>;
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
  backendError,
  plateMode,
  isPaused,
  webcamPhase,
  onChangePlateMode,
  onTogglePaused,
  onUploadCustomFile,
  onCaptureWebcamFrame,
  onCooldownStateChange,
  registerManualSnap,
}) => {
  const [overlayMode, setOverlayMode] = useState<OverlayMode>("all");
  const [isDragging, setIsDragging] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);

  const [streamReady, setStreamReady] = useState(false);
  const [inCooldown, setInCooldown] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [liveFrameCount, setLiveFrameCount] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loopTokenRef = useRef(0);

  // Store parent callbacks in refs so MediaStream lifecycle strictly depends on [plateMode]
  const isSubmittingRef = useRef(isSubmitting);
  isSubmittingRef.current = isSubmitting;
  const onCaptureRef = useRef(onCaptureWebcamFrame);
  onCaptureRef.current = onCaptureWebcamFrame;
  const onCooldownRef = useRef(onCooldownStateChange);
  onCooldownRef.current = onCooldownStateChange;

  // 1. Stable MediaStream Lifecycle: acquired ONLY once when plateMode === 'webcam'
  useEffect(() => {
    if (plateMode !== "webcam") {
      loopTokenRef.current += 1;
      setInCooldown(false);
      onCooldownRef.current?.(false);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      setStreamReady(false);
      setCameraError(null);
      return;
    }

    let cancelled = false;
    async function acquireStreamOnce() {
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
        setStreamReady(true);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Camera permission denied or device busy.";
        setCameraError(`Camera unavailable: ${msg}`);
        setStreamReady(false);
      }
    }

    void acquireStreamOnce();

    return () => {
      cancelled = true;
      loopTokenRef.current += 1;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      setStreamReady(false);
    };
  }, [plateMode]);

  // Draw un-mirrored native HD pixels onto capture canvas at 0.92 JPEG quality
  const captureUnmirroredFrameFile = useCallback((): File | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 3 || video.videoWidth < 320) {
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

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    return dataUrlToJpegFile(dataUrl, "webcam_frame.jpg");
  }, []);

  // Manual Snap Now: works cleanly even while paused so judges can test frozen frames
  const handleManualSnap = useCallback(() => {
    if (plateMode !== "webcam" || !streamReady || isSubmittingRef.current) {
      return;
    }
    const frameFile = captureUnmirroredFrameFile();
    if (!frameFile) return;
    const snapToken = ++loopTokenRef.current;
    setLiveFrameCount((c) => c + 1);
    void onCaptureRef.current(frameFile, () => loopTokenRef.current === snapToken);
  }, [plateMode, streamReady, captureUnmirroredFrameFile]);

  useEffect(() => {
    if (!registerManualSnap) return;
    if (plateMode === "webcam" && streamReady) {
      registerManualSnap(handleManualSnap);
    } else {
      registerManualSnap(null);
    }
    return () => registerManualSnap(null);
  }, [plateMode, streamReady, handleManualSnap, registerManualSnap]);

  // 2. Single Sequential Async Loop controlled strictly by (plateMode === 'webcam' && !isPaused && streamReady)
  useEffect(() => {
    if (plateMode !== "webcam" || isPaused || !streamReady) {
      loopTokenRef.current += 1;
      setInCooldown(false);
      onCooldownRef.current?.(false);
      return;
    }

    const myToken = ++loopTokenRef.current;

    const runSequentialCycle = async () => {
      while (loopTokenRef.current === myToken) {
        const video = videoRef.current;
        if (!video || video.readyState < 3 || video.videoWidth < 320) {
          await new Promise((r) => setTimeout(r, 150));
          continue;
        }

        const frameFile = captureUnmirroredFrameFile();
        if (!frameFile) {
          await new Promise((r) => setTimeout(r, 150));
          continue;
        }

        if (loopTokenRef.current !== myToken) break;

        setLiveFrameCount((c) => c + 1);
        setInCooldown(false);
        onCooldownRef.current?.(false);

        await onCaptureRef.current(frameFile, () => loopTokenRef.current === myToken);

        if (loopTokenRef.current !== myToken) break;

        setInCooldown(true);
        onCooldownRef.current?.(true);
        await new Promise((r) => setTimeout(r, 4000));
        if (loopTokenRef.current !== myToken) break;
        setInCooldown(false);
        onCooldownRef.current?.(false);
      }
    };

    void runSequentialCycle();

    return () => {
      loopTokenRef.current += 1;
      setInCooldown(false);
      onCooldownRef.current?.(false);
    };
  }, [plateMode, isPaused, streamReady, captureUnmirroredFrameFile]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadCustomFile(file);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadCustomFile(file);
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

  let statusLabel = "STANDBY";
  if (isPaused) {
    statusLabel = "PAUSED · PREVIEW LIVE";
  } else if (webcamPhase === "scanning") {
    statusLabel = "SCANNING";
  } else if (webcamPhase === "speaking") {
    statusLabel = "SPEAKING";
  } else if (inCooldown || webcamPhase === "cooldown") {
    statusLabel = "COOLDOWN · NEXT SCAN IN 4S";
  } else if (streamReady) {
    statusLabel = `ACTIVE · ${liveFrameCount} FRAMES`;
  } else {
    statusLabel = "STARTING HD CAMERA...";
  }

  return (
    <div>
      {/* Top Toggle: Upload Image | Live Webcam */}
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
            onClick={() => {
              if (plateMode === "static") {
                fileInputRef.current?.click();
              } else {
                onChangePlateMode("static");
              }
            }}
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

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 font-sans text-xs font-medium text-slate-200 transition-all duration-150 hover:border-white/25 hover:bg-white/10 active:scale-[0.98]"
        >
          {imageFile ? "Change Image" : "Upload Image"}
        </button>
      </div>

      <input
        ref={fileInputRef}
        id="specimen-upload-input"
        type="file"
        accept="image/*"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* Camera / Static Image Preview Frame */}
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
                <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-full border border-white/10 bg-[#08090D]/90 px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-slate-200 backdrop-blur-md">
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${
                      isPaused
                        ? "bg-amber-400"
                        : webcamPhase === "speaking"
                          ? "bg-amber-400 animate-pulse"
                          : webcamPhase === "scanning"
                            ? "bg-emerald-400 animate-ping"
                            : "bg-emerald-500"
                    }`}
                  />
                  <span>{statusLabel}</span>
                </div>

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

                    {(overlayMode === "all" || overlayMode === "ocr") &&
                      ocrBoxes.map((line, idx) => {
                        const [x1, y1, x2, y2] = line.bbox;
                        const bw = Math.max(2, x2 - x1);
                        const bh = Math.max(2, y2 - y1);
                        const drawX1 = Math.max(0, svgW - x2);
                        return (
                          <g key={`cam-ocr-${idx}`}>
                            <rect
                              x={drawX1}
                              y={y1}
                              width={bw}
                              height={bh}
                              rx="3"
                              fill="rgba(245, 158, 11, 0.16)"
                              stroke="#F59E0B"
                              strokeWidth={Math.max(2, svgW * 0.003)}
                            />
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
              Upload Image
            </button>
          </div>
        )}
      </div>

      {/* Prominent Live Webcam Pause/Resume + Snap Now Controls */}
      {plateMode === "webcam" && !cameraError && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#08090D] p-2.5">
          <button
            type="button"
            onClick={onTogglePaused}
            className={`flex-1 rounded-xl border px-3 py-2 font-sans text-xs font-semibold transition-all duration-150 active:scale-[0.98] ${
              isPaused
                ? "border-amber-400/60 bg-amber-500 text-slate-950 hover:bg-amber-400"
                : "border-emerald-400/50 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
            }`}
          >
            {isPaused ? "Resume Detection" : "Pause Detection"}
          </button>

          <button
            type="button"
            onClick={handleManualSnap}
            disabled={!streamReady || isSubmitting}
            className="rounded-xl border border-white/15 bg-white/10 px-4 py-2 font-sans text-xs font-semibold text-white transition-all duration-150 hover:border-white/30 hover:bg-white/15 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Snap Now
          </button>
        </div>
      )}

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

      {imageError && (
        <p
          role="alert"
          className="mt-2 break-words rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-300"
        >
          {imageError}
        </p>
      )}

      {backendError && (
        <p
          role="alert"
          className="mt-2 break-words rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 font-mono text-xs text-rose-300"
        >
          Backend error: {backendError}
        </p>
      )}
    </div>
  );
};
