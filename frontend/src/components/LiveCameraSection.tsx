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
import { ArchitecturePipelineBar } from "./ArchitecturePipelineBar";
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

  const [budgetTier, setBudgetTier] = useState<BudgetTier>("balanced");
  const [customQuery, setCustomQuery] = useState(
    "Scan live wearable camera view for nearby obstacles, hazards, and readable signs"
  );
  const [overlayMode, setOverlayMode] = useState<OverlayMode>("all");

  const [cameraResult, setCameraResult] = useState<TaskExecutionResponse | null>(null);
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
  const [lastVoiceHint, setLastVoiceHint] = useState<string | null>(null);

  const speechSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;
  const speechRecognitionSupported =
    typeof window !== "undefined" &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedPreviewUrlRef = useRef<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const scanSessionIdRef = useRef(0);
  const scanTimerRef = useRef<number | null>(null);
  const reqTokenRef = useRef(0);
  const isSpeakingRef = useRef(false);
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const isWebcamActive = inputMode === "webcam" && streamReady;
  const isWebcamActiveRef = useRef(isWebcamActive);
  isWebcamActiveRef.current = isWebcamActive;
  const lastSpokenKeyRef = useRef<string>("");
  const lastSpokenTextRef = useRef<string>("");
  const prevLumaGridRef = useRef<Uint8Array | null>(null);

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
      const scale = maxDim > 640 ? 640 / maxDim : 1;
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

      const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      return {
        file: dataUrlToJpegFile(dataUrl, "webcam_frame.jpg"),
        blurryMotion: false,
      };
    },
    []
  );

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
      try {
        setLoopStatus("scanning");
        setIsSubmitting(true);
        setBackendError(null);
        const result = await api.routeTaskWithImage(
          buildActivePayload("webcam", customLatencyMs, taskOverride),
          frameFile
        );

        if (sessionId !== scanSessionIdRef.current || reqTokenRef.current !== reqToken) {
          return;
        }

        const verifiedObjects = (result.vision_output?.detections || []).filter(
          (d) => d.verified_local !== false
        ).length;
        const uncertainObjects = result.vision_output?.uncertain_count ?? 0;
        const detectedLines = result.ocr_output?.line_count ?? 0;
        const providerMode = result.vlm_output?.provider_mode;
        const hasRemoteVlm = Boolean(
          providerMode &&
            providerMode !== "local_evidence_synthesizer" &&
            providerMode !== "local_offline_fallback"
        );
        const hasOfflineFinding =
          providerMode === "local_offline_fallback" &&
          (verifiedObjects > 0 || detectedLines > 0 || uncertainObjects > 0);
        const hasRealDetection =
          verifiedObjects > 0 || detectedLines > 0 || hasRemoteVlm || hasOfflineFinding;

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

        // Flush DOM result synchronously BEFORE starting speech so UI text & audio align cleanly
        flushSync(() => {
          setCameraResult(result);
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
          setIsSubmitting(false);
        }
      }
    },
    [buildActivePayload, speakUtteranceWithTimeout]
  );

  // Ref-stable single-session sequential state machine: scanning -> speak once -> 1000ms cooldown -> scanning
  const startScanCycleRef = useRef<(sessionId: number, delayMs: number) => void>(() => undefined);
  startScanCycleRef.current = (sessionId: number, delayMs: number) => {
    clearScheduledScan();
    if (
      sessionId !== scanSessionIdRef.current ||
      !isWebcamActiveRef.current ||
      isPausedRef.current
    ) {
      return;
    }

    scanTimerRef.current = window.setTimeout(async () => {
      scanTimerRef.current = null;
      if (
        sessionId !== scanSessionIdRef.current ||
        !isWebcamActiveRef.current ||
        isPausedRef.current
      ) {
        return;
      }

      if (
        isSpeakingRef.current ||
        (speechSupported && window.speechSynthesis.speaking)
      ) {
        startScanCycleRef.current(sessionId, 150);
        return;
      }

      const video = videoRef.current;
      if (!video || video.readyState < 3 || video.videoWidth < 320) {
        startScanCycleRef.current(sessionId, 150);
        return;
      }

      const capture = captureUnmirroredFrameFile(true);
      if (capture.blurryMotion) {
        setLoopStatus("steadying");
        startScanCycleRef.current(sessionId, 250);
        return;
      }
      if (!capture.file) {
        startScanCycleRef.current(sessionId, 150);
        return;
      }

      await captureAndAnalyze(sessionId, capture.file, false);

      if (
        sessionId !== scanSessionIdRef.current ||
        !isWebcamActiveRef.current ||
        isPausedRef.current
      ) {
        return;
      }

      // Single static status update + single 1000ms setTimeout ONLY after speech finishes (or skipped)
      setLoopStatus("cooldown");
      startScanCycleRef.current(sessionId, 1000);
    }, delayMs);
  };

  useEffect(() => {
    scanSessionIdRef.current += 1;
    clearScheduledScan();

    if (!isWebcamActive || isPaused) {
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
  }, [isWebcamActive, isPaused]);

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
      if (!isWebcamActiveRef.current || isSubmittingRef.current) return;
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
        setLoopStatus("cooldown");
        startScanCycleRef.current(sessionId, 1000);
      })();
    },
    [captureAndAnalyze, captureUnmirroredFrameFile, clearScheduledScan]
  );

  const handleSnapFrameNow = () => {
    triggerCommandScan(3500);
  };

  // Hands-Free Voice Intent Commands ("Identify", "What is this", "Read text", "Battery saver", "Balanced", "Repeat")
  const handleVoiceTranscriptRef = useRef<(transcript: string) => void>(() => undefined);
  handleVoiceTranscriptRef.current = (rawTranscript: string) => {
    const cmd = rawTranscript.toLowerCase().trim();
    if (!cmd) return;

    if (cmd.includes("identify") || cmd.includes("what is this")) {
      setLastVoiceHint("Heard: Identify");
      triggerCommandScan(2500);
      return;
    }
    if (cmd.includes("read text")) {
      setLastVoiceHint("Heard: Read text");
      triggerCommandScan(
        2500,
        "Read all printed text, medication dosage instructions, labels, and warning signs"
      );
      return;
    }
    if (cmd.includes("battery saver")) {
      setLastVoiceHint("Heard: Battery saver");
      setBudgetTier("low");
      void speakUtteranceWithTimeout("Switched to Battery Saver mode.");
      return;
    }
    if (cmd.includes("balanced")) {
      setLastVoiceHint("Heard: Balanced");
      setBudgetTier("balanced");
      void speakUtteranceWithTimeout("Switched to Balanced mode.");
      return;
    }
    if (cmd.includes("repeat")) {
      setLastVoiceHint("Heard: Repeat");
      const replayText =
        lastSpokenTextRef.current ||
        (cameraResult ? formatHumanSpokenGuidance(cameraResult) : "") ||
        "No prior guidance available yet.";
      void speakUtteranceWithTimeout(replayText);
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
      const cleanGuidance = sanitizeForSpeech(formatHumanSpokenGuidance(result));
      flushSync(() => {
        setCameraResult(result);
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

  const humanGuidance = cameraResult
    ? formatHumanSpokenGuidance(cameraResult)
    : null;

  const detectedObjCount = (cameraResult?.vision_output?.detections || []).filter(
    (d) => d.verified_local !== false
  ).length;
  const detectedOcrCount = cameraResult?.ocr_output?.line_count ?? 0;
  const hasRemoteVlmFinding = Boolean(
    cameraResult?.vlm_output &&
      cameraResult.vlm_output.provider_mode !== "local_evidence_synthesizer" &&
      cameraResult.vlm_output.provider_mode !== "local_offline_fallback"
  );
  const hasOfflineWarningFinding = Boolean(
    cameraResult?.vlm_output?.provider_mode === "local_offline_fallback" &&
      (cameraResult.vision_output?.uncertain_count ?? 0) > 0
  );
  const riskLevel = cameraResult?.risk.risk_level ?? "low";
  const showHazardCard = Boolean(
    cameraResult &&
      (detectedObjCount > 0 ||
        detectedOcrCount > 0 ||
        hasRemoteVlmFinding ||
        hasOfflineWarningFinding ||
        riskLevel === "moderate" ||
        riskLevel === "high" ||
        riskLevel === "critical")
  );
  const isPathClear = Boolean(
    cameraResult &&
      detectedObjCount === 0 &&
      detectedOcrCount === 0 &&
      !hasRemoteVlmFinding &&
      !hasOfflineWarningFinding &&
      riskLevel === "low"
  );

  const baseline = cameraResult?.baseline_comparison;
  const responseMs = cameraResult
    ? cameraResult.actual_total_latency_ms
    : metrics && metrics.total_tasks_routed > 0
      ? metrics.avg_actual_latency_ms
      : null;
  const fixedBaselineMs = baseline?.fixed_pipeline_latency_ms || 1850;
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
    ? Math.max(
        0.03,
        baseline.adaptive_cost_units / baseline.fixed_pipeline_cost_units
      )
    : costSavedPct !== null
      ? Math.max(0.03, 1 - costSavedPct / 100)
      : 0.14;
  const adaptiveHourlyUsd = (14.2 * costRatio).toFixed(2);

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
  } else if (loopStatus === "steadying") {
    statusBadge = "STEADYING CAMERA...";
  } else if (loopStatus === "scanning") {
    statusBadge = "SCANNING...";
  } else if (loopStatus === "speaking") {
    statusBadge = "SPEAKING NOTICE";
  } else if (loopStatus === "cooldown") {
    statusBadge = "NEXT SCAN IN 1S...";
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
          <span className="font-mono text-xs font-medium uppercase tracking-wider text-emerald-400">
            Section 01 · Real-Time Wearable Vision
          </span>
          <h2
            id="live-camera-heading"
            className="mt-1 font-sans text-3xl font-bold tracking-tight text-white"
          >
            Live Camera &amp; System Image Inference
          </h2>
        </div>
        <span className="rounded-full border border-white/[0.08] bg-[#11131A] px-3.5 py-1.5 font-mono text-xs text-slate-300">
          {cameraResult
            ? `Last Path: ${cameraResult.plan.pathway_name}`
            : "Live webcam stream active"}
        </span>
      </div>

      <ArchitecturePipelineBar result={cameraResult} isSubmitting={isSubmitting} />

      <div className="perspective-[1200px] grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Column 1: Camera Feed, Controls, Budget Pills & 3D Vision Cone */}
        <div className="spatial-card-3d flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-4">
          <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
            <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-white">
              1. LIVE OPTICAL FEED
            </h3>
            <span
              className={`font-mono text-[11px] font-semibold uppercase ${
                loopStatus === "cooldown"
                  ? "text-amber-400"
                  : loopStatus === "steadying"
                    ? "text-amber-300"
                    : isPaused
                      ? "text-amber-300"
                      : "text-emerald-400"
              }`}
            >
              {inputMode === "webcam" ? statusBadge : "UPLOAD"}
            </span>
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
                Upload System Image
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
                    <p className="mt-2 font-mono text-xs text-rose-400">
                      {cameraError}
                    </p>
                    <button
                      type="button"
                      onClick={handleUploadSystemImageClick}
                      className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 font-sans text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                    >
                      Upload System Image
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-full border border-white/10 bg-[#08090D]/90 px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-slate-200 backdrop-blur-md">
                      <span
                        className={`inline-block h-2 w-2 rounded-full ${
                          isPaused
                            ? "bg-amber-400"
                            : loopStatus === "speaking"
                              ? "animate-pulse bg-amber-400"
                              : loopStatus === "scanning"
                                ? "animate-ping bg-emerald-400"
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
                  Upload System Image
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
                    setVoiceCommandsEnabled((prev) => !prev);
                  }
                }}
                disabled={!speechRecognitionSupported}
                title={
                  speechRecognitionSupported
                    ? 'Voice intents: "Identify", "What is this", "Read text", "Battery saver", "Balanced", "Repeat"'
                    : "Web SpeechRecognition unavailable in this browser"
                }
                aria-pressed={voiceCommandsEnabled}
                className={`flex-1 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-medium transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${
                  voiceCommandsEnabled
                    ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-300"
                    : "border-white/10 bg-[#11131A] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {!speechRecognitionSupported
                  ? "Voice Commands: N/A"
                  : voiceCommandsEnabled
                    ? lastVoiceHint || "Voice Commands: ON"
                    : "Voice Commands"}
              </button>

              <button
                type="button"
                onClick={() => setOfflineMode((prev) => !prev)}
                aria-pressed={offlineMode}
                className={`flex-1 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-medium transition-all duration-150 active:scale-[0.98] ${
                  offlineMode
                    ? "border-amber-400/60 bg-amber-500/20 text-amber-300"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400/50"
                }`}
              >
                Connectivity: {offlineMode ? "Offline" : "Online"}
              </button>
            </div>
          </div>

          {/* Legend & Overlay Toggle */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-rose-400">
                <span className="inline-block h-2 w-2 rounded-full bg-rose-500" />
                Objects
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
            isScanning={isSubmitting || loopStatus === "scanning"}
          />

          {/* Compute Budget Pills */}
          <div className="mt-4">
            <span className="mb-2 block font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Compute Budget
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
                    <div className="font-sans text-xs font-semibold">{mode.label}</div>
                    <div
                      className={`font-mono text-[10px] ${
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
              className="mb-1.5 block font-mono text-[10px] uppercase tracking-wider text-slate-400"
            >
              Assistive Instruction Focus
            </label>
            <input
              id="live-camera-query"
              type="text"
              value={customQuery}
              onChange={(e) => setCustomQuery(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#11131A] px-2.5 py-2 font-sans text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {imageError && (
            <p
              role="alert"
              className="mt-3 break-words rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-300"
            >
              {imageError}
            </p>
          )}
          {backendError && (
            <p
              role="alert"
              className="mt-3 break-words rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 font-mono text-xs text-rose-300"
            >
              Backend error: {backendError}
            </p>
          )}
        </div>

        {/* Column 2: Adaptive Decision Flow */}
        <div className="spatial-card-3d flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-4">
          <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
            <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-white">
              2. Adaptive Decision Flow
            </h3>
            <span className="font-mono text-[11px] text-amber-400">Graph</span>
          </div>
          <RoutingLedgerPanel result={cameraResult} isSubmitting={isSubmitting} />
        </div>

        {/* Column 3: Spoken Guidance & Savings */}
        <div className="spatial-card-3d flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-4 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between border-b border-white/[0.08] pb-2.5">
            <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-white">
              3. Spoken Guidance &amp; Savings
            </h3>
            <span className="font-mono text-[11px] text-emerald-400">Wearable</span>
          </div>

          <div className="flex min-h-0 flex-1 flex-col justify-between gap-3">
            {/* Spoken Audio Guidance Card */}
            <div
              className={`min-w-0 break-words rounded-xl border p-4 ${
                cameraResult === null
                  ? "border-white/[0.08] bg-[#08090D]"
                  : showHazardCard
                    ? "border-rose-500/35 bg-rose-500/10"
                    : "border-emerald-500/35 bg-emerald-500/10"
              }`}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                {cameraResult === null ? (
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Camera Standby
                  </span>
                ) : isPathClear ? (
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                    PATH CLEAR
                  </span>
                ) : (
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-rose-400">
                    HAZARD / SAFETY NOTICE
                  </span>
                )}

                <div className="flex items-center gap-2.5">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px] text-slate-300">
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
                      isSpeaking ? "Stop audio guidance" : "Listen to audio guidance"
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500 px-3 py-1.5 font-sans text-xs font-semibold text-slate-950 transition-all duration-150 hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isSpeaking ? "Stop Audio" : "Listen / Read Aloud"}
                  </button>
                </div>
              </div>

              <p
                className={`break-words font-sans text-base font-medium leading-snug ${
                  cameraResult === null
                    ? "text-slate-300"
                    : "text-white"
                } ${isSubmitting ? "animate-pulse-line" : ""}`}
              >
                {cameraResult === null
                  ? "Initializing camera scan — guidance will appear once an object or hazard is detected"
                  : `“${humanGuidance || "Path clear directly ahead."}”`}
              </p>
            </div>

            {/* Compact Metric Cards + Footer (guaranteed zero bottom clipping) */}
            <div className="space-y-3">
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0 break-words rounded-xl border border-white/[0.08] bg-[#08090D] p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Response Speed
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-white">
                    {responseMs !== null ? `${Math.round(responseMs)} ms` : "—"}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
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

                <div className="min-w-0 break-words rounded-xl border border-white/[0.08] bg-[#08090D] p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Battery / Cost Saved
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-white">
                    {costSavedPct !== null ? `${costSavedPct}%` : "—"}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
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

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5 font-mono text-[11px] text-slate-400">
                <span>
                  Always-Cloud: <strong className="text-white">$14.20/hr</strong>
                </span>
                <span>
                  A11yRoute: <strong className="text-emerald-400">${adaptiveHourlyUsd}/hr</strong>
                </span>
                <span>ONNX Edge · 42.8 MB</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
