import { useCallback, useEffect, useRef, useState } from "react";
import { api, API_BASE_URL } from "./api/client";
import { A11yLogo } from "./components/A11yLogo";
import { AudioSavingsPanel } from "./components/AudioSavingsPanel";
import { BenchmarkLabPanel } from "./components/BenchmarkLabPanel";
import { HistoryMetricsPanel } from "./components/HistoryMetricsPanel";
import { ModelRegistryPanel } from "./components/ModelRegistryPanel";
import {
  OpticalSpecimenViewport,
  type PlateMode,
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
  HealthResponse,
  ModelComponent,
  SystemMetrics,
  TaskExecutionResponse,
  TaskRequestPayload,
} from "./types/a11yroute";

type ActiveTab = "demo" | "benchmark" | "models_logs";

const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const THEME_STORAGE_KEY = "a11yroute_theme_high_contrast_v2";

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("demo");
  // Default strictly to High-Contrast Black + Yellow (`true`)
  const [highContrastBlack, setHighContrastBlack] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === null ? true : saved === "true";
  });
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>("");

  const [health, setHealth] = useState<HealthResponse | null>(null);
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
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const manualSnapRef = useRef<(() => void) | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRunningBenchmark, setIsRunningBenchmark] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (highContrastBlack) {
      root.classList.remove("a11y-light-theme");
    } else {
      root.classList.add("a11y-light-theme");
    }
    localStorage.setItem(THEME_STORAGE_KEY, String(highContrastBlack));
  }, [highContrastBlack]);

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

  const fetchSampleFile = useCallback(
    async (sample: SampleImageSpec): Promise<File | null> => {
      try {
        setImageError(null);
        const resp = await fetch(sample.url);
        if (!resp.ok) throw new Error(`Sample fetch failed (${resp.status})`);
        const blob = await resp.blob();
        const file = new File([blob], sample.filename, { type: sample.mimeType });
        handleSelectImage(file);
        return file;
      } catch (err) {
        setImageError(
          err instanceof Error ? err.message : "Failed to load sample image."
        );
        return null;
      }
    },
    [handleSelectImage]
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
      const [h, m, hist, met] = await Promise.all([
        api.getHealth(),
        api.getModels(),
        api.getHistory(25),
        api.getMetrics(),
      ]);
      setHealth(h);
      setModels(m);
      setHistory(hist);
      setMetrics(met);
      if (hist.length > 0 && !currentResult) {
        setCurrentResult(hist[0]);
      }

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
  }, [currentResult]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const executeRouteRequest = useCallback(
    async (payload: TaskRequestPayload, fileToSend: File | null) => {
      try {
        setIsSubmitting(true);
        setError(null);
        const result = fileToSend
          ? await api.routeTaskWithImage(payload, fileToSend)
          : await api.routeTask(payload);
        setCurrentResult(result);

        const escalationNote = result.plan.escalated_at_runtime
          ? "Escalated to Cloud AI due to low confidence."
          : result.plan.escalation_blocked_by_budget
            ? "Cloud AI escalation paused by Battery Saver."
            : "Handled locally without Cloud AI.";
        setLiveAnnouncement(
          `Routed in ${result.actual_total_latency_ms.toFixed(0)} milliseconds. ${escalationNote}`
        );

        const [h, hist, met] = await Promise.all([
          api.getHealth(),
          api.getHistory(25),
          api.getMetrics(),
        ]);
        setHealth(h);
        setHistory(hist);
        setMetrics(met);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to analyze scene.");
      } finally {
        setIsSubmitting(false);
      }
    },
    []
  );

  const handleSubmitForm = async (payload: TaskRequestPayload) => {
    if (plateMode === "webcam" && manualSnapRef.current) {
      manualSnapRef.current();
      return;
    }
    await executeRouteRequest(payload, imageFile);
  };

  const handleRunScenario = async (scenario: JudgeTestScenario) => {
    if (plateMode !== "webcam") {
      const loadedFile = await fetchSampleFile(scenario.sampleImage);
      await executeRouteRequest(scenario.payload, loadedFile);
      return;
    }
    if (manualSnapRef.current) {
      manualSnapRef.current();
    } else {
      await executeRouteRequest(scenario.payload, null);
    }
  };

  const handleCaptureWebcamFrame = useCallback(
    async (webcamFile: File) => {
      await executeRouteRequest(taskPayloadRef.current, webcamFile);
    },
    [executeRouteRequest]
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
    setActiveTab("demo");
  };

  return (
    <div className="theme-shell min-h-screen bg-[#09090B] text-[#FAFAFA]">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-[#FACC15] focus:px-4 focus:py-2 focus:font-sans focus:text-xs focus:font-semibold focus:text-black"
      >
        Skip to main content
      </a>

      <div className="mx-auto min-h-screen max-w-[1440px] border-x-2 border-[#FACC15]">
        {/* Sticky Top Masthead with extra top padding so logo & title never clip */}
        <header className="sticky top-0 z-30 border-b-2 border-[#FACC15] bg-[#121215] px-5 pt-4 pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Brand + Plain-English Subtitle */}
            <div className="flex items-center gap-3.5">
              <A11yLogo className="h-9 w-9 shrink-0" />
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="font-sans text-xl font-bold leading-none tracking-[-0.02em] text-[#FAFAFA]">
                    A11yRoute
                  </h1>
                  <span className="bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-medium uppercase text-[#FACC15]">
                    {health ? "API LIVE" : "OFFLINE"}
                  </span>
                  {isSpeaking && (
                    <span className="bg-[#EF4444]/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#EF4444]">
                      SPEAKING
                    </span>
                  )}
                </div>
                <p className="mt-1 font-sans text-xs text-[#A1A1AA] md:text-sm">
                  Adaptive AI Vision for Assistive Wearables &mdash; Instant Local
                  Safety, Cloud AI Only When Needed.
                </p>
              </div>
            </div>

            {/* Right Controls: Simple Tabs + Contrast Mode Toggle */}
            <div className="flex flex-wrap items-center gap-4">
              <nav
                role="tablist"
                aria-label="Primary navigation"
                className="flex items-center gap-2"
              >
                {(
                  [
                    { id: "demo", label: "Live Demo" },
                    { id: "benchmark", label: "Benchmark Proof" },
                    { id: "models_logs", label: "Models & Logs" },
                  ] as const
                ).map((tab) => {
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      type="button"
                      aria-selected={selected}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-1.5 font-sans text-xs font-semibold transition ${
                        selected
                          ? "bg-[#FACC15] text-black"
                          : "bg-zinc-900 text-zinc-300 hover:text-[#FAFAFA]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>

              <button
                type="button"
                aria-pressed={highContrastBlack}
                onClick={() => setHighContrastBlack((prev) => !prev)}
                className={`px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-wider transition ${
                  highContrastBlack
                    ? "bg-zinc-900 text-[#FACC15] hover:bg-[#FACC15] hover:text-black"
                    : "bg-[#FACC15] font-semibold text-black"
                }`}
              >
                {highContrastBlack ? "High Contrast: ON" : "Light Mode"}
              </button>
            </div>
          </div>
        </header>

        <main id="main-content">
          {error && (
            <div
              role="alert"
              className="border-b-2 border-[#EF4444] bg-[#EF4444]/15 px-5 py-2.5 font-mono text-xs font-medium text-[#EF4444]"
            >
              [Notice] {error}
            </div>
          )}

          {activeTab === "demo" && (
            <div className="grid grid-cols-1 border-b-2 border-[#FACC15] lg:grid-cols-12">
              {/* STEP 1: WHAT THE CAMERA SEES */}
              <section
                aria-labelledby="step1-heading"
                className="flex flex-col border-b-2 border-[#FACC15] lg:col-span-4 lg:border-b-0 lg:border-r-2"
              >
                <div className="border-b-2 border-[#FACC15] bg-[#121215] px-5 py-3">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FACC15]">
                    Step 1 of 3
                  </div>
                  <h2
                    id="step1-heading"
                    className="font-sans text-base font-bold uppercase tracking-tight text-[#FAFAFA]"
                  >
                    What the Camera Sees
                  </h2>
                </div>

                <OpticalSpecimenViewport
                  result={currentResult}
                  isSubmitting={isSubmitting}
                  previewUrl={previewUrl}
                  imageFile={imageFile}
                  imageError={imageError}
                  plateMode={plateMode}
                  onChangePlateMode={setPlateMode}
                  onSelectFile={handleSelectImage}
                  onCaptureWebcamFrame={handleCaptureWebcamFrame}
                  registerManualSnap={registerManualSnap}
                />

                <TaskSubmitPanel
                  payload={taskPayload}
                  onChangePayload={setTaskPayload}
                  onSubmit={handleSubmitForm}
                  onRunScenario={handleRunScenario}
                  isWebcamMode={plateMode === "webcam"}
                  isSubmitting={isSubmitting}
                />
              </section>

              {/* STEP 2: HOW A11YROUTE DECIDED */}
              <section
                aria-labelledby="step2-heading"
                className="flex flex-col border-b-2 border-[#FACC15] lg:col-span-4 lg:border-b-0 lg:border-r-2"
              >
                <div className="border-b-2 border-[#FACC15] bg-[#121215] px-5 py-3">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FACC15]">
                    Step 2 of 3
                  </div>
                  <h2
                    id="step2-heading"
                    className="font-sans text-base font-bold uppercase tracking-tight text-[#FAFAFA]"
                  >
                    How A11yRoute Decided
                  </h2>
                </div>

                <div className="flex-1">
                  <RoutingLedgerPanel
                    result={currentResult}
                    isSubmitting={isSubmitting}
                  />
                </div>
              </section>

              {/* STEP 3: WHAT THE USER HEARS & SAVINGS */}
              <section
                aria-labelledby="step3-heading"
                className="flex flex-col lg:col-span-4"
              >
                <div className="border-b-2 border-[#FACC15] bg-[#121215] px-5 py-3">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FACC15]">
                    Step 3 of 3
                  </div>
                  <h2
                    id="step3-heading"
                    className="font-sans text-base font-bold uppercase tracking-tight text-[#FAFAFA]"
                  >
                    What the User Hears &amp; Savings
                  </h2>
                </div>

                <div className="flex-1">
                  <AudioSavingsPanel
                    result={currentResult}
                    metrics={metrics}
                    isSubmitting={isSubmitting}
                    onSpeechStateChange={setIsSpeaking}
                  />
                </div>
              </section>
            </div>
          )}

          {activeTab === "benchmark" && (
            <BenchmarkLabPanel
              report={benchmarkReport}
              isRunning={isRunningBenchmark}
              onRunBenchmark={handleRunBenchmark}
              exportJsonUrl={api.getBenchmarkExportUrl("json")}
              exportCsvUrl={api.getBenchmarkExportUrl("csv")}
            />
          )}

          {activeTab === "models_logs" && (
            <div className="divide-y-2 divide-[#FACC15]">
              <ModelRegistryPanel models={models} />
              <HistoryMetricsPanel
                metrics={metrics}
                history={history}
                selectedTaskId={currentResult?.task_id}
                onSelectHistory={handleSelectLogEntry}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
