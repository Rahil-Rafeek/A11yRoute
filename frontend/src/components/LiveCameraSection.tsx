import React, { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api } from "../api/client";
import type {
  BudgetTier,
  SystemMetrics,
  TaskExecutionResponse,
  TaskRequestPayload,
} from "../types/a11yroute";
import { dataUrlToJpegFile } from "../utils/mediaUtils";
import {
  formatHumanSpokenGuidance,
  sanitizeForSpeech,
} from "../utils/speechGuidance";
import { ArchitecturePipelineBar, hasResultDetection } from "./ArchitecturePipelineBar";
import { RoutingLedgerPanel } from "./RoutingLedgerPanel";
import { SpatialMiniRadar } from "./SpatialMiniRadar";

type CameraInputMode = "webcam" | "upload";
type CameraLoopStatus =
  | "idle"
  | "scanning"
  | "steadying"
  | "speaking"
  | "cooldown"
  | "paused";
type OverlayMode = "all" | "yolo" | "ocr" | "off";

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

interface LiveCameraSectionProps {
  metrics: SystemMetrics | null;
  onTelemetryUpdated?: () => void;
  onSpeakingChange?: (speaking: boolean) => void;
}

const BUDGET_PRESETS: Array<{
  tier: BudgetTier;
  label: string;
  note: string;
  maxLatencyMs: number;
  maxCostUnits: number;
}> = [
  {
    tier: "low",
    label: "Battery Saver",
    note: "250ms",
    maxLatencyMs: 250,
    maxCostUnits: 2.0,
  },
  {
    tier: "balanced",
    label: "Balanced",
    note: "800ms",
    maxLatencyMs: 800,
    maxCostUnits: 5.0,
  },
  {
    tier: "high",
    label: "Max Detail",
    note: "2500ms",
    maxLatencyMs: 2500,
    maxCostUnits: 12.0,
  },
];

const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MOTION_CELL_DIFF_THRESHOLD = 18;
const MOTION_CHANGED_CELL_RATIO = 0.08;
const MOTION_AVG_DELTA_THRESHOLD = 7.5;

const VOICE_COMMAND_MANUAL: Array<{
  phrase: string;
  aliases?: string;
  description: string;
}> = [
  {
    phrase: "Any custom question",
    aliases: 'e.g. "Is there a bottle ahead?"',
    description: "Speak any instruction directly — scans the live camera strictly for what you asked.",
  },
  {
    phrase: '"Identify"',
    aliases: 'or "What is this"',
    description: "Scans immediately and tells you what object or hazard is ahead.",
  },
  {
    phrase: '"Read text"',
    description: "Reads visible signs, labels, packaging, or medicine dosages aloud.",
  },
  {
    phrase: '"Describe scene"',
    aliases: 'or "Max detail"',
    description: "Gives a detailed overview of obstacles and surroundings.",
  },
  {
    phrase: '"Repeat"',
    description: "Repeats the most recent spoken response aloud.",
  },
  {
    phrase: '"Battery saver"',
    description: "Switches to ultra-fast low-power local scanning.",
  },
  {
    phrase: '"Balanced"',
    description: "Restores standard adaptive speed and accuracy.",
  },
  {
    phrase: '"Offline mode"',
    aliases: 'or "Online mode"',
    description: "Switches between on-device offline obstacle vision and cloud assistance.",
  },
  {
    phrase: '"Stop voice"',
    aliases: 'or "Resume auto scan"',
    description: "Exits voice listening and resumes automatic 2-second scanning.",
  },
];

function computeLumaGridDiff(
  prev: Uint8Array | null,
  curr: Uint8Array
): { avgDelta: number; changedRatio: number; hasSignificantChange: boolean } {
  if (!prev || prev.length !== curr.length || curr.length === 0) {
    return { avgDelta: 0, changedRatio: 0, hasSignificantChange: false };
  }
  let diffSum = 0;
  let changedCells = 0;
  for (let i = 0; i < curr.length; i++) {
    const diff = Math.abs(curr[i] - prev[i]);
    diffSum += diff;
    if (diff >= MOTION_CELL_DIFF_THRESHOLD) {
      changedCells += 1;
    }
  }
  const avgDelta = diffSum / curr.length;
  const changedRatio = changedCells / curr.length;
  return {
    avgDelta,
    changedRatio,
    hasSignificantChange:
      changedRatio >= MOTION_CHANGED_CELL_RATIO ||
      avgDelta >= MOTION_AVG_DELTA_THRESHOLD,
  };
}

interface GuidanceSavingsSummary {
  guidance: string | null;
  showHazardCard: boolean;
  isPathClear: boolean;
  responseMs: number | null;
  fixedBaselineMs: number;
  speedupRatio: number | null;
  costSavedPct: number | null;
  adaptiveHourlyUsd: string;
}

function buildGuidanceSavingsSummary(
  result: TaskExecutionResponse | null,
  fallbackMetrics?: SystemMetrics | null
): GuidanceSavingsSummary {
  const guidance = result ? formatHumanSpokenGuidance(result) : null;
  const detectedObjCount = (result?.vision_output?.detections || []).filter(
    (d) => d.verified_local !== false
  ).length;
  const detectedOcrCount = result?.ocr_output?.line_count ?? 0;
  const hasRemoteVlmFinding = Boolean(
    result?.vlm_output &&
      result.vlm_output.provider_mode !== "local_evidence_synthesizer" &&
      result.vlm_output.provider_mode !== "local_offline_fallback"
  );
  const hasOfflineWarningFinding = Boolean(
    result?.vlm_output?.provider_mode === "local_offline_fallback" &&
      (result.vision_output?.uncertain_count ?? 0) > 0
  );
  const riskLevel = result?.risk.risk_level ?? "low";
  const showHazardCard = Boolean(
    result &&
      (detectedObjCount > 0 ||
        detectedOcrCount > 0 ||
        hasRemoteVlmFinding ||
        hasOfflineWarningFinding ||
        riskLevel === "moderate" ||
        riskLevel === "high" ||
        riskLevel === "critical")
  );
  const isPathClear = Boolean(
    result &&
      detectedObjCount === 0 &&
      detectedOcrCount === 0 &&
      !hasRemoteVlmFinding &&
      !hasOfflineWarningFinding &&
      riskLevel === "low"
  );

  const baseline = result?.baseline_comparison;
  const responseMs = result
    ? result.actual_total_latency_ms
    : fallbackMetrics && fallbackMetrics.total_tasks_routed > 0
      ? fallbackMetrics.avg_actual_latency_ms
      : null;
  const fixedBaselineMs = baseline?.fixed_pipeline_latency_ms || 1850;
  const speedupRatio =
    responseMs && responseMs > 0
      ? Math.max(1, Math.round(fixedBaselineMs / responseMs))
      : null;
  const costSavedPct =
    baseline?.cost_savings_pct ??
    (fallbackMetrics && fallbackMetrics.total_tasks_routed > 0
      ? fallbackMetrics.avg_estimated_cost_savings_pct
      : null);
  const costRatio = baseline
    ? Math.max(
        0.03,
        baseline.adaptive_cost_units / baseline.fixed_pipeline_cost_units
      )
    : costSavedPct !== null
      ? Math.max(0.03, 1 - costSavedPct / 100)
      : 0.14;
  const adaptiveHourlyUsd = (14.2 * costRatio).toFixed(2);

  return {
    guidance,
    showHazardCard,
    isPathClear,
    responseMs,
    fixedBaselineMs,
    speedupRatio,
    costSavedPct,
    adaptiveHourlyUsd,
  };
}

function buildDetectionSignature(result: TaskExecutionResponse): string {
  const w = Math.max(1, result.image_width || 640);
  const h = Math.max(1, result.image_height || 480);
  const objs = (result.vision_output?.detections || [])
    .filter((d) => d.verified_local !== false)
    .map((d) => {
      const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = d.bbox || [];
      const cx = Math.round(((x1 + x2) / 2 / w) * 12);
      const cy = Math.round(((y1 + y2) / 2 / h) * 12);
      return `${d.label}@${cx},${cy}`;
    })
    .sort()
    .join("|");
  const ocr = (result.ocr_output?.full_text || "").trim().toLowerCase();
  const provider = result.vlm_output?.provider_mode || "";
  const vlmObjs =
    provider !== "local_evidence_synthesizer"
      ? (result.vlm_output?.primary_objects || []).slice().sort().join(",")
      : "";
  const uncertain =
    provider === "local_offline_fallback"
      ? String(result.vision_output?.uncertain_count ?? 0)
      : "0";
  return `${objs}#${ocr}#${vlmObjs}#${uncertain}`;
}

export const LiveCameraSection: React.FC<LiveCameraSectionProps> = ({
  metrics,
  onTelemetryUpdated,
  onSpeakingChange,
}) => {
  const [inputMode, setInputMode] = useState<CameraInputMode>("webcam");
  const [isPaused, setIsPaused] = useState(false);
  const [streamReady, setStreamReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [loopStatus, setLoopStatus] = useState<CameraLoopStatus>("idle");
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(2);

  const [budgetTier, setBudgetTier] = useState<BudgetTier>("balanced");
  const [customQuery, setCustomQuery] = useState(
    "Scan live wearable camera view for nearby obstacles, hazards, and readable signs"
  );
  const [overlayMode, setOverlayMode] = useState<OverlayMode>("all");

  const [cameraResult, setCameraResult] = useState<TaskExecutionResponse | null>(null);
  const [flowchartTransitionKey, setFlowchartTransitionKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);

  const [autoSpeak, setAutoSpeak] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [voiceCommandsEnabled, setVoiceCommandsEnabled] = useState(false);
  const [showVoiceGuide, setShowVoiceGuide] = useState(false);
  const [lastVoiceHint, setLastVoiceHint] = useState<string | null>(null);
  const [voiceCommandStatus, setVoiceCommandStatus] = useState<
    "idle" | "analyzing" | "done"
  >("idle");
  const [voiceCommandReply, setVoiceCommandReply] = useState<string | null>(null);
  const [voiceCommandResult, setVoiceCommandResult] =
    useState<TaskExecutionResponse | null>(null);
  const voiceReqTokenRef = useRef(0);

  const speechSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;
  const speechRecognitionSupported =
    typeof window !== "undefined" &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const motionProbeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedPreviewUrlRef = useRef<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const scanSessionIdRef = useRef(0);
  const scanTimerRef = useRef<number | null>(null);
  const cooldownTickRef = useRef<number | null>(null);
  const cooldownMotionWatchRef = useRef<number | null>(null);
  const motionSettleTimerRef = useRef<number | null>(null);
  const reqTokenRef = useRef(0);
  const isSpeakingRef = useRef(false);
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const isWebcamActive = inputMode === "webcam" && streamReady;
  const isWebcamActiveRef = useRef(isWebcamActive);
  isWebcamActiveRef.current = isWebcamActive;
  const lastSpokenKeyRef = useRef<string>("");
  const lastSpokenTextRef = useRef<string>("");
  const lastDetectionSignatureRef = useRef<string>("");
  const lastCameraResultRef = useRef<TaskExecutionResponse | null>(null);
  const lastScanConfigKeyRef = useRef<string>("");
  const isScanInFlightRef = useRef(false);
  const prevLumaGridRef = useRef<Uint8Array | null>(null);
  const lastCapturedLumaGridRef = useRef<Uint8Array | null>(null);
  const motionTriggeredScanRef = useRef(false);

  const autoSpeakRef = useRef(autoSpeak);
  autoSpeakRef.current = autoSpeak;
  const offlineModeRef = useRef(offlineMode);
  offlineModeRef.current = offlineMode;
  const voiceCommandsEnabledRef = useRef(voiceCommandsEnabled);
  voiceCommandsEnabledRef.current = voiceCommandsEnabled;
  const budgetTierRef = useRef(budgetTier);
  budgetTierRef.current = budgetTier;
  const customQueryRef = useRef(customQuery);
  customQueryRef.current = customQuery;
  const isSubmittingRef = useRef(isSubmitting);
  isSubmittingRef.current = isSubmitting;
  const onTelemetryRef = useRef(onTelemetryUpdated);
  onTelemetryRef.current = onTelemetryUpdated;
  const onSpeakingRef = useRef(onSpeakingChange);
  onSpeakingRef.current = onSpeakingChange;

  const clearScheduledScan = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (cooldownTickRef.current !== null) {
      window.clearTimeout(cooldownTickRef.current);
      cooldownTickRef.current = null;
    }
    if (cooldownMotionWatchRef.current !== null) {
      window.clearInterval(cooldownMotionWatchRef.current);
      cooldownMotionWatchRef.current = null;
    }
    if (motionSettleTimerRef.current !== null) {
      window.clearTimeout(motionSettleTimerRef.current);
      motionSettleTimerRef.current = null;
    }
  }, []);

  const updateSpeakingState = useCallback((next: boolean) => {
    isSpeakingRef.current = next;
    setIsSpeaking(next);
    onSpeakingRef.current?.(next);
    // Pause voice listener while TTS speaks so the app never triggers on its own voice
    if (next && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if already idle
      }
    }
  }, []);

  // Unmount cleanup: release MediaStream tracks, preview URLs, voice recognition, and speech synthesis
  useEffect(() => {
    return () => {
      scanSessionIdRef.current += 1;
      reqTokenRef.current += 1;
      clearScheduledScan();
      if (recognitionRef.current) {
        recognitionRef.current.onend = null;
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore stop errors on unmount
        }
        recognitionRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (uploadedPreviewUrlRef.current) {
        URL.revokeObjectURL(uploadedPreviewUrlRef.current);
        uploadedPreviewUrlRef.current = null;
      }
      if (speechSupported) {
        window.speechSynthesis.cancel();
      }
      onSpeakingRef.current?.(false);
    };
  }, [clearScheduledScan, speechSupported]);

  // Isolated MediaStream lifecycle: acquired ONCE when inputMode === "webcam"
  useEffect(() => {
    if (inputMode !== "webcam") {
      scanSessionIdRef.current += 1;
      clearScheduledScan();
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
    async function startCameraOnce() {
      setCameraError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          "Camera API unavailable in this browser context. Use localhost or switch to Upload System Image."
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
          media.getTracks().forEach((track) => track.stop());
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
          err instanceof Error
            ? err.message
            : "Camera permission denied or device unavailable.";
        setCameraError(`Camera unavailable: ${msg}`);
        setStreamReady(false);
      }
    }

    void startCameraOnce();

    return () => {
      cancelled = true;
      scanSessionIdRef.current += 1;
      clearScheduledScan();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      setStreamReady(false);
    };
  }, [inputMode]);

  const speakUtteranceWithTimeout = useCallback(
    (text: string): Promise<void> => {
      const clean = sanitizeForSpeech(text);
      if (!speechSupported || !clean) return Promise.resolve();
      return new Promise((resolve) => {
        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.rate = 1.0;
        let settled = false;
        let safetyTimer: number | null = null;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (safetyTimer !== null) {
            window.clearTimeout(safetyTimer);
            safetyTimer = null;
          }
          updateSpeakingState(false);
          resolve();
        };
        utterance.onstart = () => updateSpeakingState(true);
        utterance.onend = finish;
        utterance.onerror = finish;
        window.speechSynthesis.cancel();
        updateSpeakingState(true);
        window.speechSynthesis.speak(utterance);
        // Max 6s safety fallback so speech stalls cannot freeze the loop
        safetyTimer = window.setTimeout(finish, 6000);
      });
    },
    [speechSupported, updateSpeakingState]
  );

  const captureUnmirroredFrameFile = useCallback(
    (
      requireSteadyMotion = false
    ): { file: File | null; blurryMotion: boolean } => {
      const video = videoRef.current;
      if (!video || video.readyState < 3 || video.videoWidth < 320) {
        return { file: null, blurryMotion: false };
      }
      if (!canvasRef.current) {
        canvasRef.current = document.createElement("canvas");
      }
      const maxDim = Math.max(video.videoWidth, video.videoHeight);
      const scale = maxDim > 512 ? 512 / maxDim : 1;
      const targetW = Math.max(1, Math.round(video.videoWidth * scale));
      const targetH = Math.max(1, Math.round(video.videoHeight * scale));
      const canvas = canvasRef.current;
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return { file: null, blurryMotion: false };

      ctx.drawImage(video, 0, 0, targetW, targetH);

      // Lightweight 32x24 contrast/motion sharpness check for webcam auto-scan loop
      const sampleW = 32;
      const sampleH = 24;
      const stepX = Math.max(1, Math.floor(targetW / sampleW));
      const stepY = Math.max(1, Math.floor(targetH / sampleH));
      const imgData = ctx.getImageData(0, 0, targetW, targetH).data;
      const currGrid = new Uint8Array(sampleW * sampleH);
      let idx = 0;
      let motionDiffSum = 0;
      let edgeSum = 0;
      const prevGrid = prevLumaGridRef.current;

      for (let sy = 0; sy < sampleH; sy++) {
        const py = Math.min(targetH - 1, sy * stepY);
        for (let sx = 0; sx < sampleW; sx++) {
          const px = Math.min(targetW - 1, sx * stepX);
          const off = (py * targetW + px) * 4;
          const luma = Math.round(
            0.299 * imgData[off] + 0.587 * imgData[off + 1] + 0.114 * imgData[off + 2]
          );
          currGrid[idx] = luma;
          if (prevGrid && prevGrid.length === currGrid.length) {
            motionDiffSum += Math.abs(luma - prevGrid[idx]);
          }
          if (sx > 0) {
            edgeSum += Math.abs(luma - currGrid[idx - 1]);
          }
          idx += 1;
        }
      }

      const avgMotionDelta = prevGrid ? motionDiffSum / currGrid.length : 0;
      const avgEdgeContrast = edgeSum / currGrid.length;
      prevLumaGridRef.current = currGrid;

      // Skip frame during fast camera panning motion blur until view steadies
      if (requireSteadyMotion && prevGrid && avgMotionDelta > 26 && avgEdgeContrast < 18) {
        return { file: null, blurryMotion: true };
      }

      lastCapturedLumaGridRef.current = currGrid;
      const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
      return {
        file: dataUrlToJpegFile(dataUrl, "webcam_frame.jpg"),
        blurryMotion: false,
      };
    },
    []
  );

  const sampleLiveVideoLumaGrid = useCallback((): Uint8Array | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 3 || video.videoWidth < 320) {
      return null;
    }
    if (!motionProbeCanvasRef.current) {
      motionProbeCanvasRef.current = document.createElement("canvas");
      motionProbeCanvasRef.current.width = 32;
      motionProbeCanvasRef.current.height = 24;
    }
    const probeCanvas = motionProbeCanvasRef.current;
    const ctx = probeCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, 32, 24);
    const data = ctx.getImageData(0, 0, 32, 24).data;
    const grid = new Uint8Array(32 * 24);
    for (let i = 0; i < grid.length; i++) {
      const off = i * 4;
      grid[i] = Math.round(
        0.299 * data[off] + 0.587 * data[off + 1] + 0.114 * data[off + 2]
      );
    }
    return grid;
  }, []);

  const buildActivePayload = useCallback(
    (
      source: "webcam" | "static",
      customLatencyMs?: number,
      taskOverride?: string
    ): TaskRequestPayload => {
      const tier = customLatencyMs ? "high" : budgetTierRef.current;
      const resolvedLatencyMs =
        customLatencyMs ??
        (source === "webcam"
          ? tier === "low"
            ? 250
            : 2500
          : 2500);
      const resolvedCostUnits = tier === "low" && !customLatencyMs ? 2.0 : 12.0;
      const trimmed = (taskOverride ?? customQueryRef.current).trim();
      return {
        task_description:
          trimmed.length >= 3
            ? trimmed
            : "Scan scene for obstacles, hazards, and readable text",
        modality: source === "webcam" ? "video_frame" : "image",
        environment: "outdoor",
        safety_critical: false,
        budget_tier: tier,
        max_latency_ms: resolvedLatencyMs,
        max_cost_units: resolvedCostUnits,
        source,
        offline_mode: offlineModeRef.current,
        image_metadata: {
          low_light: false,
          motion_blur: false,
          high_clutter: false,
        },
      };
    },
    []
  );

  const captureAndAnalyze = useCallback(
    async (
      sessionId: number,
      frameFile: File,
      forceSpeakImmediate = false,
      customLatencyMs?: number,
      taskOverride?: string
    ): Promise<void> => {
      const reqToken = ++reqTokenRef.current;
      const scanConfigKey = `${budgetTierRef.current}|${customQueryRef.current.trim()}|${offlineModeRef.current}|${taskOverride || ""}`;
      const isSilentBackgroundScan =
        !forceSpeakImmediate && Boolean(lastCameraResultRef.current);

      isScanInFlightRef.current = true;
      try {
        setLoopStatus("scanning");
        if (!isSilentBackgroundScan) {
          setIsSubmitting(true);
        }
        setBackendError(null);
        const result = await api.routeTaskWithImage(
          buildActivePayload("webcam", customLatencyMs, taskOverride),
          frameFile
        );

        if (sessionId !== scanSessionIdRef.current || reqTokenRef.current !== reqToken) {
          return;
        }

        const hasRealDetection = hasResultDetection(result);
        const prevSig = lastDetectionSignatureRef.current;
        const detectionSig = hasRealDetection ? buildDetectionSignature(result) : "";
        const configChanged = scanConfigKey !== lastScanConfigKeyRef.current;
        const detectionChanged = hasRealDetection
          ? detectionSig !== prevSig
          : Boolean(prevSig);

        // If a silent background scan sees the exact same stationary object or empty scene,
        // keep all UI boxes completely still without re-rendering or shaking them.
        if (isSilentBackgroundScan && !detectionChanged && !configChanged) {
          return;
        }

        const guidanceText = sanitizeForSpeech(formatHumanSpokenGuidance(result));
        const speechKey = guidanceText
          .toLowerCase()
          .replace(/\d+(\.\d+)?\s*m\b/g, "")
          .replace(/[^a-z\s]/g, "")
          .replace(/\s+/g, " ")
          .trim();

        const isNewGuidance =
          speechKey.length > 0 && speechKey !== lastSpokenKeyRef.current;
        const shouldSpeak =
          hasRealDetection &&
          autoSpeakRef.current &&
          speechKey.length > 0 &&
          (forceSpeakImmediate || isNewGuidance);

        const shouldAnimateFlowchart =
          hasRealDetection && (forceSpeakImmediate || detectionSig !== prevSig);

        lastDetectionSignatureRef.current = detectionSig;
        lastCameraResultRef.current = result;
        lastScanConfigKeyRef.current = scanConfigKey;

        // Flush DOM result synchronously BEFORE starting speech so UI text & audio align cleanly
        flushSync(() => {
          setCameraResult(result);
          if (shouldAnimateFlowchart) {
            setFlowchartTransitionKey((prev) => prev + 1);
          }
          setIsSubmitting(false);
          if (shouldSpeak) {
            setLoopStatus("speaking");
          }
        });
        onTelemetryRef.current?.();

        if (shouldSpeak) {
          lastSpokenKeyRef.current = speechKey;
          lastSpokenTextRef.current = guidanceText;
          await speakUtteranceWithTimeout(guidanceText);
        }
      } catch (err) {
        if (sessionId === scanSessionIdRef.current && reqTokenRef.current === reqToken) {
          setBackendError(
            err instanceof Error ? err.message : "Failed to analyze camera frame."
          );
        }
      } finally {
        if (reqTokenRef.current === reqToken) {
          isScanInFlightRef.current = false;
          setIsSubmitting(false);
        }
      }
    },
    [buildActivePayload, speakUtteranceWithTimeout]
  );

  // Ref-stable single-session sequential state machine: scanning -> speak once -> 2s (2->1) cooldown -> scanning
  const startScanCycleRef = useRef<(sessionId: number, delayMs: number) => void>(() => undefined);
  const beginCooldownRef = useRef<(sessionId: number) => void>(() => undefined);

  beginCooldownRef.current = (sessionId: number) => {
    clearScheduledScan();
    if (
      sessionId !== scanSessionIdRef.current ||
      !isWebcamActiveRef.current ||
      isPausedRef.current ||
      voiceCommandsEnabledRef.current
    ) {
      return;
    }
    setCooldownSeconds(2);
    setLoopStatus("cooldown");
    cooldownTickRef.current = window.setTimeout(() => {
      cooldownTickRef.current = null;
      if (
        sessionId !== scanSessionIdRef.current ||
        !isWebcamActiveRef.current ||
        isPausedRef.current ||
        voiceCommandsEnabledRef.current
      ) {
        return;
      }
      setCooldownSeconds(1);
    }, 1000);

    // Watch for sudden scene changes during cooldown so new objects trigger immediate scan & guidance
    cooldownMotionWatchRef.current = window.setInterval(() => {
      if (
        sessionId !== scanSessionIdRef.current ||
        !isWebcamActiveRef.current ||
        isPausedRef.current ||
        voiceCommandsEnabledRef.current ||
        isScanInFlightRef.current ||
        isSpeakingRef.current
      ) {
        return;
      }
      const baselineGrid = lastCapturedLumaGridRef.current;
      if (!baselineGrid) return;
      const liveGrid = sampleLiveVideoLumaGrid();
      if (!liveGrid) return;
      const diff = computeLumaGridDiff(baselineGrid, liveGrid);
      if (diff.hasSignificantChange) {
        if (cooldownMotionWatchRef.current !== null) {
          window.clearInterval(cooldownMotionWatchRef.current);
          cooldownMotionWatchRef.current = null;
        }
        motionTriggeredScanRef.current = true;
        motionSettleTimerRef.current = window.setTimeout(() => {
          motionSettleTimerRef.current = null;
          if (
            sessionId !== scanSessionIdRef.current ||
            !isWebcamActiveRef.current ||
            isPausedRef.current ||
            voiceCommandsEnabledRef.current
          ) {
            return;
          }
          clearScheduledScan();
          startScanCycleRef.current(sessionId, 30);
        }, 120);
      }
    }, 140);

    startScanCycleRef.current(sessionId, 2000);
  };

  startScanCycleRef.current = (sessionId: number, delayMs: number) => {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (
      sessionId !== scanSessionIdRef.current ||
      !isWebcamActiveRef.current ||
      isPausedRef.current ||
      voiceCommandsEnabledRef.current
    ) {
      return;
    }

    scanTimerRef.current = window.setTimeout(async () => {
      scanTimerRef.current = null;
      if (
        sessionId !== scanSessionIdRef.current ||
        !isWebcamActiveRef.current ||
        isPausedRef.current ||
        voiceCommandsEnabledRef.current
      ) {
        return;
      }

      if (
        isSpeakingRef.current ||
        (speechSupported && window.speechSynthesis.speaking)
      ) {
        startScanCycleRef.current(sessionId, 200);
        return;
      }

      const video = videoRef.current;
      if (!video || video.readyState < 3 || video.videoWidth < 320) {
        startScanCycleRef.current(sessionId, 200);
        return;
      }

      const capture = captureUnmirroredFrameFile(true);
      if (capture.blurryMotion) {
        setLoopStatus("steadying");
        startScanCycleRef.current(sessionId, 250);
        return;
      }
      if (!capture.file) {
        startScanCycleRef.current(sessionId, 200);
        return;
      }

      motionTriggeredScanRef.current = false;
      await captureAndAnalyze(sessionId, capture.file, false);

      if (
        sessionId !== scanSessionIdRef.current ||
        !isWebcamActiveRef.current ||
        isPausedRef.current ||
        voiceCommandsEnabledRef.current
      ) {
        return;
      }

      // If scene already changed while the scan or speech was running, immediately scan the new frame
      const liveGridAfterScan = sampleLiveVideoLumaGrid();
      const capturedGrid = lastCapturedLumaGridRef.current;
      if (liveGridAfterScan && capturedGrid) {
        const postScanDiff = computeLumaGridDiff(capturedGrid, liveGridAfterScan);
        if (postScanDiff.hasSignificantChange) {
          motionTriggeredScanRef.current = true;
          startScanCycleRef.current(sessionId, 80);
          return;
        }
      }

      beginCooldownRef.current(sessionId);
    }, delayMs);
  };

  useEffect(() => {
    scanSessionIdRef.current += 1;
    clearScheduledScan();

    // Separate mode: when Voice Commands is ON, suspend automatic 2s scanning & audio spam completely
    if (!isWebcamActive || isPaused || voiceCommandsEnabled) {
      setLoopStatus(isPaused ? "paused" : "idle");
      return () => {
        scanSessionIdRef.current += 1;
        clearScheduledScan();
      };
    }

    const sessionId = scanSessionIdRef.current;
    startScanCycleRef.current(sessionId, 300);

    return () => {
      scanSessionIdRef.current += 1;
      clearScheduledScan();
    };
  }, [isWebcamActive, isPaused, voiceCommandsEnabled, clearScheduledScan]);

  const handleTogglePaused = () => {
    setIsPaused((prev) => {
      const next = !prev;
      if (next) {
        scanSessionIdRef.current += 1;
        reqTokenRef.current += 1;
        clearScheduledScan();
        if (speechSupported) window.speechSynthesis.cancel();
        updateSpeakingState(false);
        setLoopStatus("paused");
      } else {
        setLoopStatus("idle");
      }
      return next;
    });
  };

  const triggerCommandScan = useCallback(
    (latencyMs: number, taskOverride?: string) => {
      if (!isWebcamActiveRef.current || isScanInFlightRef.current) return;
      const capture = captureUnmirroredFrameFile(false);
      if (!capture.file) return;

      const sessionId = ++scanSessionIdRef.current;
      clearScheduledScan();
      void (async () => {
        await captureAndAnalyze(
          sessionId,
          capture.file!,
          true,
          latencyMs,
          taskOverride
        );
        if (
          sessionId !== scanSessionIdRef.current ||
          !isWebcamActiveRef.current ||
          isPausedRef.current
        ) {
          return;
        }
        beginCooldownRef.current(sessionId);
      })();
    },
    [captureAndAnalyze, captureUnmirroredFrameFile, clearScheduledScan]
  );

  const handleSnapFrameNow = () => {
    triggerCommandScan(3500);
  };

  // Dedicated Voice Command runner: executes strictly the user's spoken instruction
  // without interfering with the Spoken Guidance & Savings panel or restarting auto-scan spam.
  const runVoiceInstructionScan = useCallback(
    (latencyMs: number, taskOverride?: string) => {
      if (!isWebcamActiveRef.current) {
        const msg = "Start the live camera first so I can answer your instruction.";
        setVoiceCommandReply(msg);
        setVoiceCommandStatus("done");
        void speakUtteranceWithTimeout(msg);
        return;
      }
      const capture = captureUnmirroredFrameFile(false);
      if (!capture.file) {
        const msg = "Camera frame is not ready yet. Please try again.";
        setVoiceCommandReply(msg);
        setVoiceCommandStatus("done");
        void speakUtteranceWithTimeout(msg);
        return;
      }

      const voiceToken = ++voiceReqTokenRef.current;
      setVoiceCommandStatus("analyzing");
      void (async () => {
        try {
          const result = await api.routeTaskWithImage(
            buildActivePayload("webcam", latencyMs, taskOverride),
            capture.file!
          );
          if (voiceReqTokenRef.current !== voiceToken) return;
          const reply = sanitizeForSpeech(formatHumanSpokenGuidance(result));
          setVoiceCommandResult(result);
          setVoiceCommandReply(reply);
          setVoiceCommandStatus("done");
          lastSpokenTextRef.current = reply;
          onTelemetryRef.current?.();
          await speakUtteranceWithTimeout(reply);
        } catch (err) {
          if (voiceReqTokenRef.current === voiceToken) {
            const msg =
              err instanceof Error ? err.message : "Could not process voice instruction.";
            setVoiceCommandReply(msg);
            setVoiceCommandStatus("done");
          }
        }
      })();
    },
    [buildActivePayload, captureUnmirroredFrameFile, speakUtteranceWithTimeout]
  );

  // Hands-Free Voice Intent Commands (isolated from auto-scan & Spoken Guidance & Savings)
  const handleVoiceTranscriptRef = useRef<(transcript: string) => void>(() => undefined);
  handleVoiceTranscriptRef.current = (rawTranscript: string) => {
    const cleanedOriginal = rawTranscript.trim();
    const cmd = cleanedOriginal.toLowerCase();
    if (!cmd) return;

    if (
      cmd.includes("stop voice") ||
      cmd.includes("exit voice") ||
      cmd.includes("voice off") ||
      cmd.includes("resume auto scan")
    ) {
      setLastVoiceHint("Voice Commands: OFF");
      setVoiceCommandsEnabled(false);
      return;
    }
    if (cmd.includes("identify") || cmd.includes("what is this")) {
      setLastVoiceHint("Heard: Identify");
      runVoiceInstructionScan(2500);
      return;
    }
    if (cmd.includes("read text")) {
      setLastVoiceHint("Heard: Read text");
      runVoiceInstructionScan(
        2500,
        "Read all printed text, medication dosage instructions, labels, and warning signs"
      );
      return;
    }
    if (cmd.includes("describe scene") || cmd.includes("max detail")) {
      setLastVoiceHint("Heard: Describe scene");
      setBudgetTier("high");
      runVoiceInstructionScan(
        3500,
        "Describe all obstacles, objects, people, and safety details in this scene"
      );
      return;
    }
    if (cmd.includes("battery saver")) {
      setLastVoiceHint("Heard: Battery saver");
      setBudgetTier("low");
      setVoiceCommandReply("Switched to Battery Saver mode.");
      setVoiceCommandStatus("done");
      void speakUtteranceWithTimeout("Switched to Battery Saver mode.");
      return;
    }
    if (cmd.includes("balanced")) {
      setLastVoiceHint("Heard: Balanced");
      setBudgetTier("balanced");
      setVoiceCommandReply("Switched to Balanced mode.");
      setVoiceCommandStatus("done");
      void speakUtteranceWithTimeout("Switched to Balanced mode.");
      return;
    }
    if (cmd.includes("offline mode")) {
      setLastVoiceHint("Heard: Offline mode");
      setOfflineMode(true);
      setVoiceCommandReply("Offline vision mode enabled.");
      setVoiceCommandStatus("done");
      void speakUtteranceWithTimeout("Offline vision mode enabled.");
      return;
    }
    if (cmd.includes("online mode")) {
      setLastVoiceHint("Heard: Online mode");
      setOfflineMode(false);
      setVoiceCommandReply("Online assistance mode enabled.");
      setVoiceCommandStatus("done");
      void speakUtteranceWithTimeout("Online assistance mode enabled.");
      return;
    }
    if (cmd.includes("pause")) {
      setLastVoiceHint("Heard: Pause");
      if (!isPausedRef.current) {
        handleTogglePaused();
      }
      setVoiceCommandReply("Camera auto-scanning paused.");
      setVoiceCommandStatus("done");
      void speakUtteranceWithTimeout("Camera auto-scanning paused.");
      return;
    }
    if (cmd.includes("resume")) {
      setLastVoiceHint("Heard: Resume");
      if (isPausedRef.current) {
        handleTogglePaused();
      }
      setVoiceCommandReply("Camera auto-scanning resumed.");
      setVoiceCommandStatus("done");
      void speakUtteranceWithTimeout("Camera auto-scanning resumed.");
      return;
    }
    if (cmd.includes("repeat")) {
      setLastVoiceHint("Heard: Repeat");
      const replayText =
        voiceCommandReply ||
        lastSpokenTextRef.current ||
        (cameraResult ? formatHumanSpokenGuidance(cameraResult) : "") ||
        "No prior guidance available yet.";
      void speakUtteranceWithTimeout(replayText);
      return;
    }

    // Any custom spoken question or instruction runs directly for what the user asked
    if (cleanedOriginal.length >= 3) {
      setLastVoiceHint(`Instruction: "${cleanedOriginal}"`);
      runVoiceInstructionScan(3500, cleanedOriginal);
    }
  };

  useEffect(() => {
    if (!voiceCommandsEnabled || !speechRecognitionSupported) {
      if (recognitionRef.current) {
        recognitionRef.current.onend = null;
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore stop errors
        }
        recognitionRef.current = null;
      }
      if (!voiceCommandsEnabled) setLastVoiceHint(null);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const RecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!RecognitionCtor) return;

    let active = true;
    const recognition = new RecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = "en-US";

    recognition.onresult = (event) => {
      if (
        !active ||
        isSpeakingRef.current ||
        (speechSupported && window.speechSynthesis.speaking)
      ) {
        return;
      }
      const res = event.results[event.resultIndex];
      const transcript = res?.[0]?.transcript || "";
      if (transcript) {
        handleVoiceTranscriptRef.current(transcript);
      }
    };

    recognition.onerror = () => {
      // Silently tolerate transient browser microphone timeouts
    };

    recognition.onend = () => {
      if (!active || !voiceCommandsEnabledRef.current) return;
      window.setTimeout(() => {
        if (!active || !voiceCommandsEnabledRef.current) return;
        if (isSpeakingRef.current || (speechSupported && window.speechSynthesis.speaking)) {
          return;
        }
        try {
          recognition.start();
        } catch {
          // Ignore start collisions
        }
      }, 250);
    };

    recognitionRef.current = recognition;
    if (!(isSpeakingRef.current || (speechSupported && window.speechSynthesis.speaking))) {
      try {
        recognition.start();
      } catch {
        // Ignore initial start collisions
      }
    }

    return () => {
      active = false;
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        // Ignore cleanup stop errors
      }
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
    };
  }, [voiceCommandsEnabled, speechRecognitionSupported, speechSupported]);

  // Resume SpeechRecognition cleanly right after TTS finishes speaking
  useEffect(() => {
    if (
      !isSpeaking &&
      voiceCommandsEnabled &&
      speechRecognitionSupported &&
      recognitionRef.current
    ) {
      const resumeTimer = window.setTimeout(() => {
        if (
          voiceCommandsEnabledRef.current &&
          !isSpeakingRef.current &&
          recognitionRef.current
        ) {
          try {
            recognitionRef.current.start();
          } catch {
            // Already started
          }
        }
      }, 200);
      return () => window.clearTimeout(resumeTimer);
    }
  }, [isSpeaking, voiceCommandsEnabled, speechRecognitionSupported]);

  const processSystemImageUpload = async (file: File) => {
    setImageError(null);
    setBackendError(null);

    const lower = file.name.toLowerCase();
    const validExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!validExt && !file.type.startsWith("image/")) {
      setImageError("Unsupported file format. Use JPG, PNG, or WebP.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError("Image exceeds 10 MB size limit.");
      return;
    }

    // Stop live camera loop cleanly before analyzing uploaded image
    scanSessionIdRef.current += 1;
    clearScheduledScan();
    const reqToken = ++reqTokenRef.current;
    if (speechSupported) window.speechSynthesis.cancel();
    updateSpeakingState(false);
    setIsPaused(true);
    setInputMode("upload");
    setLoopStatus("idle");

    if (uploadedPreviewUrlRef.current) {
      URL.revokeObjectURL(uploadedPreviewUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(file);
    uploadedPreviewUrlRef.current = nextUrl;
    setUploadedFile(file);
    setUploadedPreviewUrl(nextUrl);

    try {
      setIsSubmitting(true);
      const result = await api.routeTaskWithImage(
        buildActivePayload("static", 2500),
        file
      );
      if (reqTokenRef.current !== reqToken) return;

      const hasRealDetection = hasResultDetection(result);

      if (hasRealDetection) {
        lastDetectionSignatureRef.current = buildDetectionSignature(result);
      } else {
        lastDetectionSignatureRef.current = "";
      }
      lastCameraResultRef.current = result;

      const cleanGuidance = sanitizeForSpeech(formatHumanSpokenGuidance(result));
      flushSync(() => {
        setCameraResult(result);
        if (hasRealDetection) {
          setFlowchartTransitionKey((prev) => prev + 1);
        }
        setIsSubmitting(false);
      });
      onTelemetryRef.current?.();

      if (autoSpeakRef.current && cleanGuidance.length > 0) {
        lastSpokenKeyRef.current = cleanGuidance
          .toLowerCase()
          .replace(/\d+(\.\d+)?\s*m\b/g, "")
          .replace(/[^a-z\s]/g, "")
          .replace(/\s+/g, " ")
          .trim();
        lastSpokenTextRef.current = cleanGuidance;
        void speakUtteranceWithTimeout(cleanGuidance);
      }
    } catch (err) {
      if (reqTokenRef.current === reqToken) {
        setBackendError(
          err instanceof Error ? err.message : "Failed to analyze uploaded image."
        );
      }
    } finally {
      if (reqTokenRef.current === reqToken) {
        setIsSubmitting(false);
      }
    }
  };

  const handleUploadSystemImageClick = () => {
    // Stop active webcam session, timers, speech, and camera stream immediately on click
    scanSessionIdRef.current += 1;
    reqTokenRef.current += 1;
    isScanInFlightRef.current = false;
    lastDetectionSignatureRef.current = "";
    lastCameraResultRef.current = null;
    clearScheduledScan();

    if (speechSupported) {
      window.speechSynthesis.cancel();
    }
    updateSpeakingState(false);

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setStreamReady(false);
    setIsSubmitting(false);
    setIsPaused(true);
    setLoopStatus("idle");
    setInputMode("upload");

    fileInputRef.current?.click();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processSystemImageUpload(file);
    }
    e.target.value = "";
  };

  const handleChangeAutoSpeak = (next: boolean) => {
    setAutoSpeak(next);
    if (!next && speechSupported) {
      window.speechSynthesis.cancel();
      updateSpeakingState(false);
    }
  };

  const cameraSummary = buildGuidanceSavingsSummary(cameraResult, metrics);
  const voiceSummary = buildGuidanceSavingsSummary(voiceCommandResult, null);
  const humanGuidance = cameraSummary.guidance;
  const showHazardCard = cameraSummary.showHazardCard;
  const isPathClear = cameraSummary.isPathClear;
  const responseMs = cameraSummary.responseMs;
  const fixedBaselineMs = cameraSummary.fixedBaselineMs;
  const speedupRatio = cameraSummary.speedupRatio;
  const costSavedPct = cameraSummary.costSavedPct;
  const adaptiveHourlyUsd = cameraSummary.adaptiveHourlyUsd;

  const handleToggleSpeak = () => {
    if (!speechSupported) return;
    if (isSpeakingRef.current || window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      updateSpeakingState(false);
      return;
    }
    if (!humanGuidance) return;
    void speakUtteranceWithTimeout(humanGuidance);
  };

  const handleToggleSpeakVoice = () => {
    if (!speechSupported) return;
    if (isSpeakingRef.current || window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      updateSpeakingState(false);
      return;
    }
    const textToRead = voiceCommandReply || voiceSummary.guidance;
    if (!textToRead) return;
    void speakUtteranceWithTimeout(textToRead);
  };

  const overlayMatchesActive =
    Boolean(cameraResult?.has_image) &&
    ((inputMode === "webcam" && cameraResult?.image_filename === "webcam_frame.jpg") ||
      (inputMode === "upload" &&
        Boolean(uploadedFile) &&
        cameraResult?.image_filename === uploadedFile?.name));

  const yoloBoxes = overlayMatchesActive
    ? (cameraResult?.vision_output?.detections || []).filter(
        (d) => d.verified_local !== false
      )
    : [];
  const ocrBoxes = overlayMatchesActive
    ? cameraResult?.ocr_output?.lines || []
    : [];
  const hasAnyBoxes = yoloBoxes.length > 0 || ocrBoxes.length > 0;
  const svgW =
    cameraResult?.image_width ||
    (inputMode === "webcam" ? videoRef.current?.videoWidth : naturalSize?.w) ||
    640;
  const svgH =
    cameraResult?.image_height ||
    (inputMode === "webcam" ? videoRef.current?.videoHeight : naturalSize?.h) ||
    480;

  let statusBadge = "LIVE WEBCAM";
  if (inputMode === "upload") {
    statusBadge = isSubmitting ? "ANALYZING UPLOAD..." : "UPLOAD";
  } else if (isPaused) {
    statusBadge = "PAUSED · PREVIEW LIVE";
  } else if (voiceCommandsEnabled && voiceCommandStatus === "analyzing") {
    statusBadge = "ANALYZING VOICE INSTRUCTION...";
  } else if (voiceCommandsEnabled && streamReady) {
    statusBadge = "VOICE COMMANDS · LISTENING";
  } else if (loopStatus === "steadying") {
    statusBadge = "STEADYING CAMERA...";
  } else if (loopStatus === "scanning") {
    statusBadge = "SCANNING...";
  } else if (loopStatus === "speaking") {
    statusBadge = "SPEAKING NOTICE";
  } else if (loopStatus === "cooldown") {
    statusBadge = `NEXT SCAN IN ${cooldownSeconds}S...`;
  } else if (streamReady) {
    statusBadge = "LIVE WEBCAM";
  } else {
    statusBadge = "STARTING HD CAMERA...";
  }

  return (
    <section
      aria-labelledby="live-camera-heading"
      className="mx-auto max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:px-8"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-sans text-xs font-medium text-emerald-400">
            Real-Time Vision
          </span>
          <h2
            id="live-camera-heading"
            className="mt-1 font-sans text-3xl font-bold tracking-tight text-white"
          >
            Live Camera &amp; Image Assistance
          </h2>
        </div>
        <span className="rounded-full border border-white/[0.08] bg-[#11131A] px-3.5 py-1.5 font-sans text-xs text-slate-300">
          {cameraResult
            ? `Active Mode: ${cameraResult.plan.pathway_name}`
            : "Live camera active"}
        </span>
      </div>

      <ArchitecturePipelineBar
        result={cameraResult}
        isSubmitting={isSubmitting}
        transitionKey={flowchartTransitionKey}
      />

      <div className="perspective-[1200px] grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Column 1: Camera Feed, Controls, Budget Pills & 3D Vision Cone */}
        <div className="spatial-card-3d flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-4">
          <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
            <h3 className="font-sans text-sm font-semibold text-white">
              Camera Feed
            </h3>
          </div>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Camera source mode"
              className="inline-flex rounded-xl border border-white/[0.08] bg-[#08090D] p-1"
            >
              <button
                role="tab"
                type="button"
                aria-selected={inputMode === "webcam"}
                onClick={() => {
                  lastDetectionSignatureRef.current = "";
                  lastCameraResultRef.current = null;
                  lastScanConfigKeyRef.current = "";
                  setInputMode("webcam");
                  setIsPaused(false);
                }}
                className={`rounded-lg px-3 py-1.5 font-sans text-xs font-semibold transition-all duration-150 active:scale-[0.98] ${
                  inputMode === "webcam"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Live Webcam
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={inputMode === "upload"}
                onClick={handleUploadSystemImageClick}
                className={`rounded-lg px-3 py-1.5 font-sans text-xs font-semibold transition-all duration-150 active:scale-[0.98] ${
                  inputMode === "upload"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Upload Image
              </button>
            </div>

            {inputMode === "upload" && uploadedFile && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 font-sans text-xs font-medium text-slate-200 transition hover:border-white/25 hover:bg-white/10"
              >
                Change Image
              </button>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileInputChange}
            className="hidden"
          />

          {/* Video / Uploaded Image Frame */}
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[#08090D]">
            {inputMode === "webcam" ? (
              <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#08090D]">
                {cameraError ? (
                  <div className="p-5 text-center">
                    <p className="font-sans text-sm font-semibold text-white">
                      Camera Feed Unavailable
                    </p>
                    <p className="mt-2 font-sans text-xs text-rose-400">
                      {cameraError}
                    </p>
                    <button
                      type="button"
                      onClick={handleUploadSystemImageClick}
                      className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 font-sans text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                    >
                      Upload Image
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-full border border-white/10 bg-[#08090D]/90 px-3 py-1 font-sans text-xs font-medium text-slate-200 backdrop-blur-md">
                      <span
                        className={`inline-block h-2 w-2 rounded-full ${
                          isPaused
                            ? "bg-amber-400"
                            : loopStatus === "speaking"
                              ? "animate-pulse bg-amber-400"
                              : loopStatus === "scanning"
                                ? "bg-emerald-400"
                                : "bg-emerald-500"
                        }`}
                      />
                      <span>{statusBadge}</span>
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
                                  fontFamily="'IBM Plex Sans', sans-serif"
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
                  </>
                )}
              </div>
            ) : uploadedPreviewUrl && uploadedFile ? (
              <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#08090D]">
                <img
                  src={uploadedPreviewUrl}
                  alt={`Uploaded frame: ${uploadedFile.name}`}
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
                    aria-label="Uploaded image bounding boxes"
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
                          <g key={`up-yolo-${idx}`}>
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
                              fontFamily="'IBM Plex Sans', sans-serif"
                            >
                              {labelText}
                            </text>
                          </g>
                        );
                      })}

                    {(overlayMode === "all" || overlayMode === "ocr") &&
                      ocrBoxes.map((line, idx) => {
                        const [x1, y1, x2, y2] = line.bbox;
                        return (
                          <rect
                            key={`up-ocr-${idx}`}
                            x={x1}
                            y={y1}
                            width={Math.max(2, x2 - x1)}
                            height={Math.max(2, y2 - y1)}
                            rx="3"
                            fill="rgba(245, 158, 11, 0.14)"
                            stroke="#F59E0B"
                            strokeWidth={Math.max(2, svgW * 0.0035)}
                          />
                        );
                      })}
                  </svg>
                )}
              </div>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
                <p className="font-sans text-sm font-semibold text-white">
                  Upload any scene image to inspect
                </p>
                <button
                  type="button"
                  onClick={handleUploadSystemImageClick}
                  className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 font-sans text-xs font-semibold text-slate-950"
                >
                  Upload Image
                </button>
              </div>
            )}
          </div>

          {/* Visible Pause / Resume + Snap Frame Now + Voice Commands & Offline Simulator */}
          <div className="mt-3 space-y-2 rounded-xl border border-white/15 bg-[#08090D] p-2.5">
            {inputMode === "webcam" && !cameraError && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePaused}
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
                  onClick={handleSnapFrameNow}
                  disabled={!streamReady || isSubmitting}
                  className="rounded-xl border border-white/15 bg-white/10 px-4 py-2 font-sans text-xs font-semibold text-white transition-all duration-150 hover:border-white/30 hover:bg-white/15 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Snap Frame Now
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (speechRecognitionSupported) {
                    setVoiceCommandsEnabled((prev) => {
                      const next = !prev;
                      if (next) {
                        setShowVoiceGuide(true);
                      }
                      return next;
                    });
                  }
                }}
                disabled={!speechRecognitionSupported}
                title={
                  speechRecognitionSupported
                    ? "Enable hands-free voice commands and open command manual"
                    : "Web SpeechRecognition unavailable in this browser"
                }
                aria-pressed={voiceCommandsEnabled}
                className={`flex-1 rounded-lg border px-2.5 py-1.5 font-sans text-[11px] font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${
                  voiceCommandsEnabled
                    ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-300"
                    : "border-white/10 bg-[#11131A] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {!speechRecognitionSupported
                  ? "Voice Commands: N/A"
                  : voiceCommandsEnabled
                    ? lastVoiceHint || "Voice Commands: ON"
                    : "Voice Commands: OFF"}
              </button>

              <button
                type="button"
                onClick={() => setOfflineMode((prev) => !prev)}
                aria-pressed={offlineMode}
                className={`flex-1 rounded-lg border px-2.5 py-1.5 font-sans text-[11px] font-semibold transition-all duration-150 active:scale-[0.98] ${
                  offlineMode
                    ? "border-amber-400/60 bg-amber-500/20 text-amber-300"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400/50"
                }`}
              >
                Connectivity: {offlineMode ? "Offline" : "Online"}
              </button>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <span className="font-sans text-xs text-slate-400">
                {voiceCommandsEnabled
                  ? "Auto-scan paused while listening — speak your instruction."
                  : "View spoken voice command phrases"}
              </span>
              <button
                type="button"
                onClick={() => setShowVoiceGuide((prev) => !prev)}
                aria-expanded={showVoiceGuide}
                className="rounded-md border border-white/15 bg-white/5 px-2.5 py-0.5 font-sans text-xs font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/10"
              >
                {showVoiceGuide ? "Hide Guide" : "Command Guide"}
              </button>
            </div>

            {showVoiceGuide && (
              <div className="rounded-xl border border-emerald-400/25 bg-[#10161D] p-3">
                <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                  <span className="font-sans text-xs font-semibold text-emerald-300">
                    Voice Command Manual
                  </span>
                  <span className="font-sans text-xs text-slate-400">
                    Speak clearly to trigger audio guidance
                  </span>
                </div>
                <ul className="space-y-1.5">
                  {VOICE_COMMAND_MANUAL.map((item) => (
                    <li
                      key={item.phrase}
                      className="flex flex-col gap-0.5 rounded-lg border border-white/5 bg-white/[0.03] px-2.5 py-1.5"
                    >
                      <div className="flex flex-wrap items-baseline gap-1.5">
                        <span className="font-sans text-xs font-semibold text-white">
                          {item.phrase}
                        </span>
                        {item.aliases && (
                          <span className="font-sans text-xs text-emerald-300/90">
                            {item.aliases}
                          </span>
                        )}
                      </div>
                      <p className="font-sans text-xs leading-relaxed text-slate-300">
                        {item.description}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Legend & Overlay Toggle */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-sans text-xs">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-rose-400">
                <span className="inline-block h-2 w-2 rounded-full bg-rose-500" />
                Objects
              </span>
              <span className="inline-flex items-center gap-1.5 text-amber-400">
                <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
                Text
              </span>
            </div>

            {hasAnyBoxes && (
              <div className="flex items-center gap-1.5 capitalize text-slate-400">
                {(["all", "yolo", "ocr", "off"] as OverlayMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setOverlayMode(mode)}
                    className={`rounded-md px-2 py-0.5 transition ${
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

          <SpatialMiniRadar
            result={cameraResult}
            isScanning={isSubmitting}
          />

          {/* Compute Budget Pills */}
          <div className="mt-4">
            <span className="mb-2 block font-sans text-xs font-medium text-slate-400">
              Power &amp; Speed Mode
            </span>
            <div
              className="grid grid-cols-3 gap-2"
              role="radiogroup"
              aria-label="Compute Budget"
            >
              {BUDGET_PRESETS.map((mode) => {
                const active = budgetTier === mode.tier;
                return (
                  <button
                    key={mode.tier}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setBudgetTier(mode.tier)}
                    className={`rounded-xl border px-2 py-2 text-center transition-all duration-150 hover:border-white/25 active:scale-[0.98] ${
                      active
                        ? "border-emerald-500/50 bg-emerald-500 text-slate-950"
                        : "border-white/[0.08] bg-[#08090D] text-slate-300 hover:text-white"
                    }`}
                  >
                    <div className="font-sans text-xs font-medium">{mode.label}</div>
                    <div
                      className={`font-sans text-xs tabular-nums ${
                        active ? "text-slate-900" : "text-slate-400"
                      }`}
                    >
                      {mode.note}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Wearable Instruction Focus */}
          <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#08090D] p-3">
            <label
              htmlFor="live-camera-query"
              className="mb-1.5 block font-sans text-xs font-medium text-slate-400"
            >
              What to Look For
            </label>
            <input
              id="live-camera-query"
              type="text"
              value={customQuery}
              onChange={(e) => setCustomQuery(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#11131A] px-2.5 py-2 font-sans text-xs leading-relaxed text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {imageError && (
            <p
              role="alert"
              className="mt-3 break-words rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-sans text-xs text-rose-300"
            >
              {imageError}
            </p>
          )}
          {backendError && (
            <p
              role="alert"
              className="mt-3 break-words rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 font-sans text-xs text-rose-300"
            >
              Connection issue: {backendError}
            </p>
          )}
        </div>

        {/* Column 2: Adaptive Decision Flow */}
        <div className="spatial-card-3d flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-4">
          <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
            <h3 className="font-sans text-sm font-semibold text-white">
              Smart Decision Flow
            </h3>
            <span className="font-sans text-xs font-medium text-amber-400">Live</span>
          </div>
          <RoutingLedgerPanel
            result={
              voiceCommandsEnabled && voiceCommandResult
                ? voiceCommandResult
                : cameraResult
            }
            isSubmitting={
              voiceCommandsEnabled
                ? voiceCommandStatus === "analyzing"
                : isSubmitting
            }
          />
        </div>

        {/* Column 3: Separate Spoken Guidance & Savings Boxes (Camera Detection vs Voice Commands) */}
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
          {/* Box 1: Camera Detection — Spoken Guidance & Savings (Active when Voice Commands is OFF) */}
          <div
            className={`spatial-card-3d flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-[#11131A] p-4 transition-opacity duration-150 ${
              voiceCommandsEnabled
                ? "border-white/[0.06] opacity-70"
                : "border-emerald-500/30"
            }`}
          >
            <div className="mb-3 flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <h3 className="font-sans text-sm font-semibold text-white">
                Camera — Spoken Guidance &amp; Savings
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 font-sans text-xs font-medium ${
                  voiceCommandsEnabled
                    ? "bg-white/5 text-slate-400"
                    : "bg-emerald-500/15 text-emerald-400"
                }`}
              >
                {voiceCommandsEnabled ? "Standby (Voice ON)" : "Active"}
              </span>
            </div>

            <div className="flex min-h-0 flex-col gap-3">
              {/* Camera Spoken Audio Guidance Card */}
              <div
                className={`min-w-0 break-words rounded-xl border p-3.5 ${
                  cameraResult === null
                    ? "border-white/[0.08] bg-[#08090D]"
                    : showHazardCard
                      ? "border-rose-500/35 bg-rose-500/10"
                      : "border-emerald-500/35 bg-emerald-500/10"
                }`}
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  {cameraResult === null ? (
                    <span className="font-sans text-xs font-semibold text-slate-400">
                      Camera Standby
                    </span>
                  ) : isPathClear ? (
                    <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-sans text-xs font-medium text-emerald-300">
                      Path Clear
                    </span>
                  ) : (
                    <span className="font-sans text-xs font-semibold text-rose-400">
                      Hazard &amp; Safety Notice
                    </span>
                  )}

                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-sans text-xs font-medium text-slate-300">
                      <input
                        type="checkbox"
                        checked={autoSpeak}
                        onChange={(e) => handleChangeAutoSpeak(e.target.checked)}
                        disabled={!speechSupported}
                        className="h-3.5 w-3.5 accent-emerald-500"
                      />
                      Auto-Speak
                    </label>

                    <button
                      type="button"
                      onClick={handleToggleSpeak}
                      disabled={!speechSupported || !humanGuidance}
                      aria-label={
                        isSpeaking ? "Stop audio guidance" : "Listen to camera audio guidance"
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500 px-2.5 py-1 font-sans text-xs font-medium text-slate-950 transition-all duration-150 hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {isSpeaking ? "Stop Audio" : "Listen / Read Aloud"}
                    </button>
                  </div>
                </div>

                <p
                  className={`break-words font-sans text-sm font-medium leading-relaxed ${
                    cameraResult === null ? "text-slate-300" : "text-white"
                  } ${isSubmitting ? "animate-pulse-line" : ""}`}
                >
                  {cameraResult === null
                    ? "Initializing camera scan — guidance will appear once an object or hazard is detected"
                    : `“${humanGuidance || "Path clear directly ahead."}”`}
                </p>
              </div>

              <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="min-w-0 break-words rounded-xl border border-white/[0.08] bg-[#08090D] p-3">
                  <div className="font-sans text-xs font-medium text-slate-400">
                    Response Speed
                  </div>
                  <div className="mt-1 font-sans text-xl font-semibold tabular-nums text-white">
                    {responseMs !== null ? `${Math.round(responseMs)} ms` : "—"}
                  </div>
                  <p className="mt-0.5 font-sans text-xs text-slate-400">
                    {speedupRatio !== null ? (
                      <>
                        vs. {Math.round(fixedBaselineMs).toLocaleString()} ms Cloud{" "}
                        <span className="font-medium text-emerald-400">
                          ({speedupRatio}x faster)
                        </span>
                      </>
                    ) : (
                      "vs. 1,850 ms standard cloud"
                    )}
                  </p>
                </div>

                <div className="min-w-0 break-words rounded-xl border border-white/[0.08] bg-[#08090D] p-3">
                  <div className="font-sans text-xs font-medium text-slate-400">
                    Battery Saved
                  </div>
                  <div className="mt-1 font-sans text-xl font-semibold tabular-nums text-white">
                    {costSavedPct !== null ? `${costSavedPct}%` : "—"}
                  </div>
                  <p className="mt-0.5 font-sans text-xs text-slate-400">
                    {costSavedPct !== null ? (
                      <span className="font-medium text-emerald-400">
                        Saved vs. Standard Cloud
                      </span>
                    ) : (
                      "Energy saved per frame"
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2 font-sans text-xs text-slate-400">
                <span>
                  Standard Cloud: <strong className="font-semibold text-white">$14.20/hr</strong>
                </span>
                <span>
                  A11yRoute: <strong className="font-semibold text-emerald-400">${adaptiveHourlyUsd}/hr</strong>
                </span>
                <span>Camera Mode</span>
              </div>
            </div>
          </div>

          {/* Box 2: Voice Commands — Spoken Guidance & Savings (Active when Voice Commands is ON) */}
          <div
            className={`spatial-card-3d flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-[#11131A] p-4 transition-opacity duration-150 ${
              voiceCommandsEnabled
                ? "border-emerald-400/45"
                : "border-white/[0.06] opacity-70"
            }`}
          >
            <div className="mb-3 flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <h3 className="font-sans text-sm font-semibold text-white">
                Voice Commands — Spoken Guidance &amp; Savings
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 font-sans text-xs font-medium ${
                  voiceCommandsEnabled
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-white/5 text-slate-400"
                }`}
              >
                {voiceCommandsEnabled ? "Voice ON" : "Voice OFF"}
              </span>
            </div>

            <div className="flex min-h-0 flex-col gap-3">
              {/* Voice Command Spoken Guidance Card */}
              <div
                className={`min-w-0 break-words rounded-xl border p-3.5 ${
                  !voiceCommandsEnabled
                    ? "border-white/[0.08] bg-[#08090D]"
                    : voiceCommandStatus === "analyzing"
                      ? "border-amber-400/35 bg-amber-500/10"
                      : voiceCommandResult && voiceSummary.showHazardCard
                        ? "border-rose-500/35 bg-rose-500/10"
                        : voiceCommandReply
                          ? "border-emerald-500/35 bg-emerald-500/10"
                          : "border-white/[0.08] bg-[#08090D]"
                }`}
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-sans text-xs font-semibold text-emerald-300">
                    {!voiceCommandsEnabled
                      ? "Voice Standby (OFF)"
                      : voiceCommandStatus === "analyzing"
                        ? "Analyzing Instruction..."
                        : lastVoiceHint || "Listening for Command"}
                  </span>

                  <button
                    type="button"
                    onClick={handleToggleSpeakVoice}
                    disabled={!speechSupported || !voiceCommandReply}
                    aria-label="Listen to voice command guidance"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500 px-2.5 py-1 font-sans text-xs font-medium text-slate-950 transition-all duration-150 hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isSpeaking ? "Stop Audio" : "Listen / Read Aloud"}
                  </button>
                </div>

                <p className="break-words font-sans text-sm font-medium leading-relaxed text-white">
                  {voiceCommandStatus === "analyzing"
                    ? "Processing your spoken instruction on the current camera frame..."
                    : voiceCommandReply
                      ? `“${voiceCommandReply}”`
                      : voiceCommandsEnabled
                        ? "Microphone active — speak any instruction from the guide to view spoken guidance and savings here."
                        : "Turn Voice Commands ON to speak custom instructions into this dedicated guidance panel."}
                </p>
              </div>

              <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="min-w-0 break-words rounded-xl border border-white/[0.08] bg-[#08090D] p-3">
                  <div className="font-sans text-xs font-medium text-slate-400">
                    Response Speed
                  </div>
                  <div className="mt-1 font-sans text-xl font-semibold tabular-nums text-white">
                    {voiceSummary.responseMs !== null
                      ? `${Math.round(voiceSummary.responseMs)} ms`
                      : "—"}
                  </div>
                  <p className="mt-0.5 font-sans text-xs text-slate-400">
                    {voiceSummary.speedupRatio !== null ? (
                      <>
                        vs. {Math.round(voiceSummary.fixedBaselineMs).toLocaleString()} ms Cloud{" "}
                        <span className="font-medium text-emerald-400">
                          ({voiceSummary.speedupRatio}x faster)
                        </span>
                      </>
                    ) : (
                      "Voice instruction latency"
                    )}
                  </p>
                </div>

                <div className="min-w-0 break-words rounded-xl border border-white/[0.08] bg-[#08090D] p-3">
                  <div className="font-sans text-xs font-medium text-slate-400">
                    Battery Saved
                  </div>
                  <div className="mt-1 font-sans text-xl font-semibold tabular-nums text-white">
                    {voiceSummary.costSavedPct !== null
                      ? `${voiceSummary.costSavedPct}%`
                      : "—"}
                  </div>
                  <p className="mt-0.5 font-sans text-xs text-slate-400">
                    {voiceSummary.costSavedPct !== null ? (
                      <span className="font-medium text-emerald-400">
                        Saved vs. Standard Cloud
                      </span>
                    ) : (
                      "Voice instruction savings"
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2 font-sans text-xs text-slate-400">
                <span>
                  Standard Cloud: <strong className="font-semibold text-white">$14.20/hr</strong>
                </span>
                <span>
                  A11yRoute:{" "}
                  <strong className="font-semibold text-emerald-400">
                    ${voiceCommandResult ? voiceSummary.adaptiveHourlyUsd : "—"}
                    {voiceCommandResult ? "/hr" : ""}
                  </strong>
                </span>
                <span>Voice Mode</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
