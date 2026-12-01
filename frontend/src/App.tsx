import { useCallback, useEffect, useRef, useState } from "react";
import { api, API_BASE_URL } from "./api/client";
import { A11yLogo } from "./components/A11yLogo";
import { ArchitecturePipelineBar } from "./components/ArchitecturePipelineBar";
import { AudioSavingsPanel } from "./components/AudioSavingsPanel";
import { BenchmarkLabPanel } from "./components/BenchmarkLabPanel";
import { HeroShowcase } from "./components/HeroShowcase";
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

const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export function App() {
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
          ? "Escalated to Cloud VLM due to low confidence."
          : result.plan.escalation_blocked_by_budget
            ? "Cloud VLM escalation paused by Battery Saver."
            : "Resolved locally without Cloud VLM.";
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
    document.getElementById("live-router")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-[#090A0F] text-[#F8FAFC]">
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
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#090A0F]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <a href="#overview" className="flex items-center gap-3">
            <A11yLogo className="h-9 w-9 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-sans text-lg font-bold tracking-tight text-white">
                  A11yRoute
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-emerald-400">
                  {health ? "API Live" : "Offline"}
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
          </a>

          <nav
            aria-label="Section navigation"
            className="flex flex-wrap items-center gap-1 sm:gap-2"
          >
            {[
              { href: "#overview", label: "Overview" },
              { href: "#live-router", label: "Live Router" },
              { href: "#benchmarks", label: "Benchmark Proof" },
              { href: "#models", label: "5-Model Architecture" },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-xl px-3 py-1.5 font-sans text-xs font-medium text-slate-300 transition hover:bg-white/5 hover:text-white sm:text-sm"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main id="main-content">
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

        {/* HERO SHOWCASE */}
        <HeroShowcase />

        <div className="mx-auto max-w-7xl border-t border-white/[0.08]" />

        {/* SECTION 1: INTERACTIVE LIVE ROUTER */}
        <section
          id="live-router"
          aria-labelledby="live-router-heading"
          className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8"
        >
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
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

          {/* 6-Step Architecture Flow Bar */}
          <ArchitecturePipelineBar result={currentResult} isSubmitting={isSubmitting} />

          {/* Clean 3-Card Workspace */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Card 1: Camera & Scenario Input */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-4">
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
            </div>

            {/* Card 2: Adaptive Decision Flow */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-4">
              <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-white">
                  2. Adaptive Decision Flow
                </h3>
                <span className="font-mono text-[11px] text-amber-400">Graph</span>
              </div>

              <RoutingLedgerPanel result={currentResult} isSubmitting={isSubmitting} />
            </div>

            {/* Card 3: Spoken Guidance & Savings */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-4">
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
                onSpeechStateChange={setIsSpeaking}
              />
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-7xl border-t border-white/[0.08]" />

        {/* SECTION 2: BENCHMARK PROOF VS. FIXED PIPELINE */}
        <BenchmarkLabPanel
          report={benchmarkReport}
          isRunning={isRunningBenchmark}
          onRunBenchmark={handleRunBenchmark}
          exportJsonUrl={api.getBenchmarkExportUrl("json")}
          exportCsvUrl={api.getBenchmarkExportUrl("csv")}
        />

        <div className="mx-auto max-w-7xl border-t border-white/[0.08]" />

        {/* SECTION 3: 5-COMPONENT SYSTEM ARCHITECTURE + SQLITE LOGS */}
        <ModelRegistryPanel models={models} />
        <HistoryMetricsPanel
          metrics={metrics}
          history={history}
          selectedTaskId={currentResult?.task_id}
          onSelectHistory={handleSelectLogEntry}
        />
      </main>
    </div>
  );
}

export default App;
