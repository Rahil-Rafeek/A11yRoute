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
    <div className="border-b border-signal/40 p-5">
      {/* Top Source Switch: Upload Image | Live Webcam */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div
          className="grid grid-cols-2 divide-x divide-signal border border-signal"
          role="tablist"
          aria-label="Camera input source"
        >
          <button
            role="tab"
            type="button"
            aria-selected={plateMode === "static"}
            onClick={() => onChangePlateMode("static")}
            className={`px-3 py-1.5 font-sans text-xs font-semibold transition ${
              plateMode === "static"
                ? "bg-signal text-signal-ink"
                : "bg-canvas text-ink hover:bg-surface"
            }`}
          >
            Upload Image
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={plateMode === "webcam"}
            onClick={() => onChangePlateMode("webcam")}
            className={`px-3 py-1.5 font-sans text-xs font-semibold transition ${
              plateMode === "webcam"
                ? "bg-signal text-signal-ink"
                : "bg-canvas text-ink hover:bg-surface"
            }`}
          >
            Live Webcam
          </button>
        </div>

        {plateMode === "static" && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="border border-signal/60 bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-signal transition hover:border-signal hover:bg-signal hover:text-signal-ink"
          >
            {imageFile ? "Replace Image" : "Browse File"}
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

      {/* Camera / Image Frame bordered in 1px solid #FACC15 */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative aspect-[4/3] w-full border transition ${
          isDragging
            ? "border-alert bg-alert/15"
            : "border-signal bg-surface"
        }`}
      >
        {plateMode === "webcam" ? (
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-canvas">
            {cameraError ? (
              <div className="p-6 text-center">
                <p className="font-sans text-sm font-semibold text-ink">
                  Camera Feed Unavailable
                </p>
                <p className="mt-2 font-mono text-xs text-alert">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => onChangePlateMode("static")}
                  className="mt-4 border border-signal bg-signal px-3 py-1.5 font-sans text-xs font-semibold text-signal-ink"
                >
                  Switch to Upload Image
                </button>
              </div>
            ) : (
              <div className="relative flex h-full w-full items-center justify-center">
                <div className="absolute left-2 top-2 z-10 flex items-center gap-2 border border-signal bg-canvas/90 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-signal">
                  <span
                    className={`inline-block h-2 w-2 bg-alert ${
                      streamActive && !streamPaused ? "animate-pulse-line" : ""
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
                              fill="rgba(239, 68, 68, 0.14)"
                              stroke="#EF4444"
                              strokeWidth={Math.max(2, svgW * 0.004)}
                            />
                            <rect
                              x={x1}
                              y={tagY}
                              width={tagW}
                              height={tagH}
                              fill="#EF4444"
                            />
                            <text
                              x={x1 + 5}
                              y={tagY + fontSize + 1}
                              fill="#FAFAFA"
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
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-canvas">
            <div className="relative flex h-full w-full items-center justify-center">
              <img
                src={previewUrl}
                alt={`Camera input preview: ${imageFile.name}`}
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
                  aria-label="Detected hazards and text boxes"
                >
                  {/* Safety hazards & detected objects in Alert Red (#EF4444) */}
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
                            fill="rgba(239, 68, 68, 0.14)"
                            stroke="#EF4444"
                            strokeWidth={Math.max(2, svgW * 0.004)}
                          />
                          <rect
                            x={x1}
                            y={tagY}
                            width={tagW}
                            height={tagH}
                            fill="#EF4444"
                          />
                          <text
                            x={x1 + 5}
                            y={tagY + fontSize + 1}
                            fill="#FAFAFA"
                            fontSize={fontSize}
                            fontWeight="600"
                            fontFamily="Geist Mono, monospace"
                          >
                            {labelText}
                          </text>
                        </g>
                      );
                    })}

                  {/* Detected OCR text regions in Signal Yellow (#FACC15) */}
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
                            fill="rgba(250, 204, 21, 0.14)"
                            stroke="#FACC15"
                            strokeWidth={Math.max(2, svgW * 0.0035)}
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
            <p className="font-sans text-sm font-semibold text-ink">
              Drop a photo here or pick a test scenario below
            </p>
            <p className="mt-1 text-xs text-muted">
              Supports JPG, PNG, WebP or live camera streaming.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 border border-signal bg-signal px-3.5 py-1.5 font-sans text-xs font-semibold text-signal-ink"
            >
              Choose Image
            </button>
          </div>
        )}
      </div>

      {/* Bounding Box Legend & Filter */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-alert">
            <span className="inline-block h-2.5 w-2.5 bg-alert" />
            Hazards / Objects
          </span>
          <span className="inline-flex items-center gap-1.5 text-signal">
            <span className="inline-block h-2.5 w-2.5 bg-signal" />
            OCR Text
          </span>
        </div>

        {hasAnyBoxes && (
          <div className="flex items-center gap-2 uppercase text-muted">
            {(["all", "yolo", "ocr", "off"] as OverlayMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setOverlayMode(mode)}
                className={`px-1 transition ${
                  overlayMode === mode
                    ? "border-b border-signal font-semibold text-signal"
                    : "hover:text-ink"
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
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-signal bg-surface px-3 py-2 font-mono text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-muted">RATE:</span>
            {[
              { label: "1.5s", ms: 1500 },
              { label: "3.0s", ms: 3000 },
              { label: "Manual", ms: 0 },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setIntervalMs(opt.ms)}
                className={`border px-2 py-0.5 transition ${
                  intervalMs === opt.ms
                    ? "border-signal bg-signal font-semibold text-signal-ink"
                    : "border-signal/30 text-ink hover:border-signal"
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
              className="border border-signal/50 px-2 py-0.5 text-ink hover:border-signal"
            >
              {streamPaused ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              onClick={captureAndDispatchFrame}
              disabled={isSubmitting}
              className="border border-signal bg-signal px-2.5 py-0.5 font-semibold text-signal-ink disabled:opacity-40"
            >
              Snap Now
            </button>
          </div>
        </div>
      )}

      {imageError && (
        <p role="alert" className="mt-2 font-mono text-xs text-alert">
          [Input Error] {imageError}
        </p>
      )}
    </div>
  );
};
