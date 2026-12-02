import { useCallback, useEffect, useRef, useState } from "react";
import { api, API_BASE_URL } from "./api/client";
import { A11yLogo } from "./components/A11yLogo";
import { ArchitecturePipelineBar } from "./components/ArchitecturePipelineBar";
import { AudioSavingsPanel } from "./components/AudioSavingsPanel";
import { BenchmarkLabPanel } from "./components/BenchmarkLabPanel";
import { type AppSection, HeroShowcase } from "./components/HeroShowcase";
import { HistoryMetricsPanel } from "./components/HistoryMetricsPanel";
import { ModelRegistryPanel } from "./components/ModelRegistryPanel";
import {
  OpticalSpecimenViewport,
  type PlateMode,
  type WebcamLoopPhase,
} from "./components/OpticalSpecimenViewport";
import { RoutingLedgerPanel } from "./components/RoutingLedgerPanel";
import {
  JUDGE_SCENARIOS,
  type JudgeTestScenario,
  type SampleImageSpec,
  TaskSubmitPanel,
} from "./components/TaskSubmitPanel";
import type {
  BenchmarkRunReport,
  ModelComponent,
  SystemMetrics,
  TaskExecutionResponse,
  TaskRequestPayload,
} from "./types/a11yroute";
import { formatHumanSpokenGuidance } from "./utils/speechGuidance";

const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const NAV_ITEMS: Array<{ id: AppSection; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "router", label: "Live Router" },
  { id: "benchmarks", label: "Benchmark Proof" },
  { id: "architecture", label: "5-Model Architecture" },
];

export function App() {
  const [activeSection, setActiveSection] = useState<AppSection>("overview");
  const [activeScenarioId, setActiveScenarioId] = useState<string>("street_crosswalk");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const autoSpeakRef = useRef(autoSpeak);
  autoSpeakRef.current = autoSpeak;
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>("");

  const speechSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;

  const [models, setModels] = useState<ModelComponent[]>([]);
  const [history, setHistory] = useState<TaskExecutionResponse[]>([]);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [currentResult, setCurrentResult] = useState<TaskExecutionResponse | null>(null);
  const [benchmarkReport, setBenchmarkReport] = useState<BenchmarkRunReport | null>(null);

  const [taskPayload, setTaskPayload] = useState<TaskRequestPayload>(
    JUDGE_SCENARIOS[0].payload
  );
  const taskPayloadRef = useRef<TaskRequestPayload>(taskPayload);
  taskPayloadRef.current = taskPayload;

  const [plateMode, setPlateMode] = useState<PlateMode>("static");
  const [webcamPaused, setWebcamPaused] = useState(false);
  const [webcamPhase, setWebcamPhase] = useState<WebcamLoopPhase>("idle");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const manualSnapRef = useRef<(() => void) | null>(null);
  const activeRequestTokenRef = useRef(0);
  const lastSpokenSentenceRef = useRef<{ text: string; atMs: number }>({
    text: "",
    atMs: 0,
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRunningBenchmark, setIsRunningBenchmark] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const navigateToSection = useCallback((section: AppSection) => {
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const speakText = useCallback(
    (text: string, warnings: string[] = []) => {
      if (!speechSupported || !text) return;
      const spokenText =
        warnings.length > 0 ? `${text} ${warnings[0]}` : text;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.rate = 1.0;
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    },
    [speechSupported]
  );

  // Sequential speak helper that awaits full utterance.onend without interrupting ongoing speech
  const speakTextAsync = useCallback(
    (text: string, warnings: string[] = []): Promise<void> => {
      if (!speechSupported || !text) return Promise.resolve();
      const spokenText =
        warnings.length > 0 ? `${text} ${warnings[0]}` : text;
      return new Promise((resolve) => {
        const utterance = new SpeechSynthesisUtterance(spokenText);
        utterance.rate = 1.0;
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          setIsSpeaking(false);
          resolve();
        };
        utterance.onend = finish;
        utterance.onerror = finish;
        setIsSpeaking(true);
        window.speechSynthesis.speak(utterance);
        // Safety upper bound in case a browser speech engine stalls on a long pause
        window.setTimeout(finish, 12000);
      });
    },
    [speechSupported]
  );

  useEffect(() => {
    return () => {
      if (speechSupported) window.speechSynthesis.cancel();
    };
  }, [speechSupported]);

  const handleChangeAutoSpeak = useCallback(
    (next: boolean) => {
      setAutoSpeak(next);
      if (!next && speechSupported) {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
      }
    },
    [speechSupported]
  );

  const humanGuidance = currentResult
    ? formatHumanSpokenGuidance(currentResult)
    : null;

  const handleToggleSpeech = useCallback(() => {
    if (!speechSupported || !humanGuidance) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    speakText(humanGuidance, currentResult?.safety_warnings || []);
  }, [speechSupported, humanGuidance, isSpeaking, speakText, currentResult]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleSelectImage = useCallback(
    (file: File | null) => {
      setImageError(null);
      if (!file) {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setImageFile(null);
        setPreviewUrl(null);
        return;
      }

      const lowerName = file.name.toLowerCase();
      const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
      if (!hasValidExt && !file.type.startsWith("image/")) {
        setImageError("Unsupported file format. Use .jpg, .jpeg, .png, or .webp.");
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setImageError("Image exceeds 10 MB size limit.");
        return;
      }

      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setImageFile(file);
      setPreviewUrl(URL.createObjectURL(file));
    },
    [previewUrl]
  );

  const convertBlobToJpegFile = useCallback(
    async (blob: Blob, filename: string): Promise<File> => {
      const tempUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error(`Failed to decode scenario image ${filename}`));
          el.src = tempUrl;
        });

        const canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("Canvas 2D context unavailable for scenario JPEG export.");
        }
        ctx.drawImage(img, 0, 0, 640, 480);

        const jpegBlob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (out) =>
              out
                ? resolve(out)
                : reject(new Error("Canvas failed to export JPEG payload.")),
            "image/jpeg",
            0.9
          );
        });

        const jpegName = filename.replace(/\.[^.]+$/, "") + ".jpg";
        return new File([jpegBlob], jpegName, { type: "image/jpeg" });
      } finally {
        URL.revokeObjectURL(tempUrl);
      }
    },
    []
  );

  const fetchSampleFile = useCallback(
    async (sample: SampleImageSpec): Promise<File | null> => {
      try {
        setImageError(null);
        const resp = await fetch(sample.url, { cache: "no-store" });
        if (!resp.ok) {
          throw new Error(`Sample asset '${sample.url}' returned HTTP ${resp.status}`);
        }
        const blob = await resp.blob();
        if (!blob || blob.size === 0) {
          throw new Error(`Sample asset '${sample.url}' is empty.`);
        }
        const jpegFile = await convertBlobToJpegFile(blob, sample.filename);
        handleSelectImage(jpegFile);
        return jpegFile;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to prepare scenario image.";
        setImageError(msg);
        setError(msg);
        return null;
      }
    },
    [convertBlobToJpegFile, handleSelectImage]
  );

  useEffect(() => {
    if (!imageFile) {
      void fetchSampleFile(JUDGE_SCENARIOS[0].sampleImage);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadDashboardData = useCallback(async () => {
    try {
      setError(null);
      const [, m, hist, met] = await Promise.all([
        api.getHealth(),
        api.getModels(),
        api.getHistory(25),
        api.getMetrics(),
      ]);
      setModels(m);
      setHistory(hist);
      setMetrics(met);
      setCurrentResult((prev) => prev ?? (hist.length > 0 ? hist[0] : null));

      try {
        const latestBench = await api.getLatestBenchmark();
        setBenchmarkReport(latestBench);
      } catch {
        // No benchmark run persisted yet
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `Runtime unreachable at ${API_BASE_URL}: ${err.message}`
          : "Failed to connect to A11yRoute backend."
      );
    }
  }, []);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const executeRouteRequest = useCallback(
    async (payload: TaskRequestPayload, fileToSend: File | null) => {
      const reqToken = ++activeRequestTokenRef.current;
      try {
        setIsSubmitting(true);
        setError(null);
        const requestPayload: TaskRequestPayload = {
          ...payload,
          source: payload.source || "static",
        };
        const result = fileToSend
          ? await api.routeTaskWithImage(requestPayload, fileToSend)
          : await api.routeTask(requestPayload);
        if (activeRequestTokenRef.current !== reqToken) return;
        setCurrentResult(result);

        if (autoSpeakRef.current) {
          const guidance = formatHumanSpokenGuidance(result);
          lastSpokenSentenceRef.current = { text: guidance, atMs: Date.now() };
          speakText(guidance, result.safety_warnings || []);
        }

        const escalationNote = result.plan.escalated_at_runtime
          ? "Escalated to Cloud VLM due to low confidence."
          : result.plan.escalation_blocked_by_budget
            ? "Cloud VLM escalation paused by Battery Saver."
            : "Resolved locally without Cloud VLM.";
        setLiveAnnouncement(
          `Routed in ${result.actual_total_latency_ms.toFixed(0)} milliseconds. ${escalationNote}`
        );

        const [hist, met] = await Promise.all([
          api.getHistory(25),
          api.getMetrics(),
        ]);
        setHistory(hist);
        setMetrics(met);
      } catch (err) {
        if (activeRequestTokenRef.current === reqToken) {
          setError(err instanceof Error ? err.message : "Failed to analyze scene.");
        }
      } finally {
        if (activeRequestTokenRef.current === reqToken) {
          setIsSubmitting(false);
        }
      }
    },
    [speakText]
  );

  const handleUploadCustomFile = useCallback(
    async (file: File) => {
      setWebcamPaused(true);
      setPlateMode("static");
      setWebcamPhase("idle");
      setActiveScenarioId("");

      const lowerName = file.name.toLowerCase();
      const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
      if (!hasValidExt && !file.type.startsWith("image/")) {
        setImageError("Unsupported file format. Use .jpg, .jpeg, .png, or .webp.");
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setImageError("Image exceeds 10 MB size limit.");
        return;
      }

      handleSelectImage(file);
      const customPayload: TaskRequestPayload = {
        ...taskPayloadRef.current,
        modality:
          taskPayloadRef.current.modality === "text"
            ? "image"
            : taskPayloadRef.current.modality,
        source: "static",
      };
      setTaskPayload(customPayload);
      await executeRouteRequest(customPayload, file);
    },
    [handleSelectImage, executeRouteRequest]
  );

  const handleSubmitForm = async (payload: TaskRequestPayload) => {
    if (plateMode === "webcam" && manualSnapRef.current) {
      manualSnapRef.current();
      return;
    }
    await executeRouteRequest({ ...payload, source: "static" }, imageFile);
  };

  const handleChangePlateMode = useCallback((mode: PlateMode) => {
    activeRequestTokenRef.current += 1;
    setPlateMode(mode);
    if (mode === "webcam") {
      setWebcamPaused(false);
      setWebcamPhase("idle");
    } else {
      setWebcamPaused(true);
      setWebcamPhase("idle");
    }
  }, []);

  const handleToggleWebcamPause = useCallback(() => {
    setWebcamPaused((prev) => {
      const nextPaused = !prev;
      if (nextPaused) {
        activeRequestTokenRef.current += 1;
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }
        setIsSpeaking(false);
        setWebcamPhase("paused");
      } else {
        setWebcamPhase("idle");
      }
      return nextPaused;
    });
  }, []);

  const handleCooldownStateChange = useCallback((inCooldown: boolean) => {
    setWebcamPhase((prev) => {
      if (inCooldown) return "cooldown";
      return prev === "cooldown" ? "idle" : prev;
    });
  }, []);

  const handleRunScenario = useCallback(
    async (scenario: JudgeTestScenario) => {
      // Cancel any in-flight webcam/previous requests immediately on scenario click
      const clickToken = ++activeRequestTokenRef.current;
      setActiveScenarioId(scenario.id);
      setWebcamPaused(true);
      setPlateMode("static");
      setWebcamPhase("idle");
      setError(null);
      setImageError(null);
      setIsSubmitting(true);

      // Build explicit immutable payload & image file directly from scenario spec (zero stale React state)
      const explicitPayload: TaskRequestPayload = {
        task_description: scenario.payload.task_description,
        modality: scenario.payload.modality,
        environment: scenario.payload.environment,
        safety_critical: scenario.payload.safety_critical,
        budget_tier: scenario.payload.budget_tier,
        max_latency_ms: scenario.payload.max_latency_ms,
        max_cost_units: scenario.payload.max_cost_units,
        source: "static",
        image_metadata: {
          low_light: Boolean(scenario.payload.image_metadata?.low_light),
          motion_blur: Boolean(scenario.payload.image_metadata?.motion_blur),
          high_clutter: Boolean(scenario.payload.image_metadata?.high_clutter),
        },
      };
      setTaskPayload(explicitPayload);

      const explicitFile = await fetchSampleFile(scenario.sampleImage);
      if (clickToken !== activeRequestTokenRef.current) return;
      if (!explicitFile) {
        setIsSubmitting(false);
        return;
      }
      await executeRouteRequest(explicitPayload, explicitFile);
    },
    [fetchSampleFile, executeRouteRequest]
  );

  const handleCaptureWebcamFrame = useCallback(
    async (webcamFile: File, isCycleStillValid: () => boolean) => {
      const reqToken = ++activeRequestTokenRef.current;
      try {
        setWebcamPhase("scanning");
        setIsSubmitting(true);
        setError(null);
        const webcamPayload: TaskRequestPayload = {
          ...taskPayloadRef.current,
          modality: "video_frame",
          source: "webcam",
        };
        const result = await api.routeTaskWithImage(webcamPayload, webcamFile);

        // Guard: do not overwrite UI or speak if paused/cancelled or user ran a scenario mid-flight
        if (!isCycleStillValid() || activeRequestTokenRef.current !== reqToken) {
          return;
        }
        setCurrentResult(result);

        const [hist, met] = await Promise.all([
          api.getHistory(25),
          api.getMetrics(),
        ]);
        setHistory(hist);
        setMetrics(met);

        const spokenGuidance = formatHumanSpokenGuidance(result).trim();
        const now = Date.now();
        const textChanged = spokenGuidance !== lastSpokenSentenceRef.current.text;
        const tenSecsPassed = now - lastSpokenSentenceRef.current.atMs >= 10000;

        if (
          autoSpeakRef.current &&
          spokenGuidance.length > 0 &&
          (textChanged || tenSecsPassed)
        ) {
          lastSpokenSentenceRef.current = { text: spokenGuidance, atMs: now };
          setWebcamPhase("speaking");
          await speakTextAsync(spokenGuidance, result.safety_warnings || []);
        }
      } catch (err) {
        if (isCycleStillValid() && activeRequestTokenRef.current === reqToken) {
          setError(err instanceof Error ? err.message : "Failed to analyze frame.");
        }
      } finally {
        if (activeRequestTokenRef.current === reqToken) {
          setIsSubmitting(false);
          setWebcamPhase("idle");
        }
      }
    },
    [speakTextAsync]
  );

  const registerManualSnap = useCallback((snapFn: (() => void) | null) => {
    manualSnapRef.current = snapFn;
  }, []);

  const handleRunBenchmark = async () => {
    try {
      setIsRunningBenchmark(true);
      setError(null);
      setLiveAnnouncement("Running 8-scenario Adaptive vs Always-Cloud benchmark.");
      const report = await api.runBenchmarkSuite();
      setBenchmarkReport(report);
      setLiveAnnouncement(
        `Benchmark finished across ${report.aggregate.total_scenarios} scenarios. Saved ${report.aggregate.avg_cost_savings_pct}% cost and ${report.aggregate.avg_latency_savings_pct}% latency.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run benchmark.");
    } finally {
      setIsRunningBenchmark(false);
    }
  };

  const handleSelectLogEntry = (item: TaskExecutionResponse) => {
    setCurrentResult(item);
    navigateToSection("router");
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#08090D] text-[#F8FAFC]">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-emerald-500 focus:px-4 focus:py-2 focus:font-sans focus:text-xs focus:font-semibold focus:text-slate-950"
      >
        Skip to main content
      </a>

      {/* Sticky Glass Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#08090D]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => navigateToSection("overview")}
            className="flex items-center gap-3 text-left transition-all duration-150 active:scale-[0.98]"
          >
            <A11yLogo className="h-9 w-9 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-sans text-lg font-bold tracking-tight text-white">
                  A11yRoute
                </span>
                {isSpeaking && (
                  <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-rose-400">
                    Speaking
                  </span>
                )}
              </div>
              <p className="hidden text-xs text-slate-400 sm:block">
                Self-Optimizing AI Inference Runtime for Assistive Wearables
              </p>
            </div>
          </button>

          <nav
            role="tablist"
            aria-label="Presentation sections"
            className="flex flex-wrap items-center gap-1.5"
          >
            {NAV_ITEMS.map((item) => {
              const selected = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => navigateToSection(item.id)}
                  className={`rounded-xl border px-3.5 py-2 font-sans text-xs font-semibold transition-all duration-150 active:scale-[0.98] sm:text-sm ${
                    selected
                      ? "border-emerald-400/50 bg-emerald-500 text-slate-950"
                      : "border-transparent text-slate-300 hover:border-white/25 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {error && (
          <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 font-mono text-xs text-rose-300"
            >
              [Runtime Notice] {error}
            </div>
          </div>
        )}

        <div key={activeSection} className="animate-fade-slide-up">
          {activeSection === "overview" && (
            <>
              <HeroShowcase onNavigateSection={navigateToSection} />

              <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
                <div className="flex justify-end border-t border-white/[0.08] pt-6">
                  <button
                    type="button"
                    onClick={() => navigateToSection("router")}
                    className="rounded-xl border border-white/10 bg-[#11131A] px-5 py-3 font-sans text-sm font-semibold text-white transition-all duration-150 hover:border-white/25 hover:bg-white/5 active:scale-[0.98]"
                  >
                    Continue to Live Router →
                  </button>
                </div>
              </div>
            </>
          )}

          {activeSection === "router" && (
            <section
              aria-labelledby="live-router-heading"
              className="mx-auto max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:px-8"
            >
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <span className="font-mono text-xs font-medium uppercase tracking-wider text-emerald-400">
                    Section 01 · Interactive Live Router
                  </span>
                  <h2
                    id="live-router-heading"
                    className="mt-1 font-sans text-3xl font-bold tracking-tight text-white"
                  >
                    Watch Adaptive Routing &amp; Confidence Escalation in Real Time
                  </h2>
                </div>
                <span className="rounded-full border border-white/[0.08] bg-[#11131A] px-3.5 py-1.5 font-mono text-xs text-slate-300">
                  {currentResult
                    ? `Last Path: ${currentResult.plan.pathway_name}`
                    : "Upload a frame or pick a scenario"}
                </span>
              </div>

              {/* Clickable, Animated 6-Node Flowchart */}
              <ArchitecturePipelineBar result={currentResult} isSubmitting={isSubmitting} />

              <div className="perspective-[1200px] grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Column 1: Camera & Scenario Input */}
                <div className="spatial-card-3d flex min-w-0 flex-col rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-4">
                  <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
                    <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-white">
                      1. Camera &amp; Scenario Input
                    </h3>
                    <span className="font-mono text-[11px] text-emerald-400">Input</span>
                  </div>

                  <OpticalSpecimenViewport
                    result={currentResult}
                    isSubmitting={isSubmitting}
                    previewUrl={previewUrl}
                    imageFile={imageFile}
                    imageError={imageError}
                    backendError={error}
                    plateMode={plateMode}
                    isPaused={webcamPaused}
                    webcamPhase={webcamPhase}
                    onChangePlateMode={handleChangePlateMode}
                    onTogglePaused={handleToggleWebcamPause}
                    onUploadCustomFile={handleUploadCustomFile}
                    onCaptureWebcamFrame={handleCaptureWebcamFrame}
                    onCooldownStateChange={handleCooldownStateChange}
                    registerManualSnap={registerManualSnap}
                  />

                  <TaskSubmitPanel
                    payload={taskPayload}
                    activeScenarioId={activeScenarioId}
                    voicePriority={autoSpeak}
                    onToggleVoicePriority={() => handleChangeAutoSpeak(!autoSpeak)}
                    onChangePayload={setTaskPayload}
                    onSubmit={handleSubmitForm}
                    onRunScenario={handleRunScenario}
                    isWebcamMode={plateMode === "webcam"}
                    isSubmitting={isSubmitting}
                  />
                </div>

                {/* Column 2: Adaptive Decision Flow */}
                <div className="spatial-card-3d flex min-w-0 flex-col rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-4">
                  <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
                    <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-white">
                      2. Adaptive Decision Flow
                    </h3>
                    <span className="font-mono text-[11px] text-amber-400">Graph</span>
                  </div>

                  <RoutingLedgerPanel result={currentResult} isSubmitting={isSubmitting} />
                </div>

                {/* Column 3: Spoken Guidance & Savings */}
                <div className="spatial-card-3d flex min-w-0 flex-col rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-4">
                  <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
                    <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-white">
                      3. Spoken Guidance &amp; Savings
                    </h3>
                    <span className="font-mono text-[11px] text-emerald-400">Wearable</span>
                  </div>

                  <AudioSavingsPanel
                    result={currentResult}
                    metrics={metrics}
                    isSubmitting={isSubmitting}
                    isSpeaking={isSpeaking}
                    autoSpeak={autoSpeak}
                    speechSupported={speechSupported}
                    onChangeAutoSpeak={handleChangeAutoSpeak}
                    onToggleSpeak={handleToggleSpeech}
                  />
                </div>
              </div>

              <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-6">
                <button
                  type="button"
                  onClick={() => navigateToSection("overview")}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 font-sans text-xs font-semibold text-slate-300 transition-all duration-150 hover:border-white/25 hover:bg-white/10 hover:text-white active:scale-[0.98]"
                >
                  ← Back to Overview
                </button>
                <button
                  type="button"
                  onClick={() => navigateToSection("benchmarks")}
                  className="rounded-xl border border-white/10 bg-[#11131A] px-5 py-3 font-sans text-sm font-semibold text-white transition-all duration-150 hover:border-white/25 hover:bg-white/5 active:scale-[0.98]"
                >
                  Continue to Benchmark Proof →
                </button>
              </div>
            </section>
          )}

          {activeSection === "benchmarks" && (
            <>
              <BenchmarkLabPanel
                report={benchmarkReport}
                isRunning={isRunningBenchmark}
                onRunBenchmark={handleRunBenchmark}
                exportJsonUrl={api.getBenchmarkExportUrl("json")}
                exportCsvUrl={api.getBenchmarkExportUrl("csv")}
              />

              <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-6">
                  <button
                    type="button"
                    onClick={() => navigateToSection("router")}
                    className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 font-sans text-xs font-semibold text-slate-300 transition-all duration-150 hover:border-white/25 hover:bg-white/10 hover:text-white active:scale-[0.98]"
                  >
                    ← Back to Live Router
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection("architecture")}
                    className="rounded-xl border border-white/10 bg-[#11131A] px-5 py-3 font-sans text-sm font-semibold text-white transition-all duration-150 hover:border-white/25 hover:bg-white/5 active:scale-[0.98]"
                  >
                    Continue to 5-Model Architecture →
                  </button>
                </div>
              </div>
            </>
          )}

          {activeSection === "architecture" && (
            <>
              <ModelRegistryPanel models={models} />
              <HistoryMetricsPanel
                metrics={metrics}
                history={history}
                selectedTaskId={currentResult?.task_id}
                onSelectHistory={handleSelectLogEntry}
              />

              <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-6">
                  <button
                    type="button"
                    onClick={() => navigateToSection("benchmarks")}
                    className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 font-sans text-xs font-semibold text-slate-300 transition-all duration-150 hover:border-white/25 hover:bg-white/10 hover:text-white active:scale-[0.98]"
                  >
                    ← Back to Benchmark Proof
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection("overview")}
                    className="rounded-xl border border-white/10 bg-[#11131A] px-5 py-3 font-sans text-sm font-semibold text-white transition-all duration-150 hover:border-white/25 hover:bg-white/5 active:scale-[0.98]"
                  >
                    Return to Overview →
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
