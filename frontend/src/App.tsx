import { useCallback, useEffect, useRef, useState } from "react";
import { api, API_BASE_URL } from "./api/client";
import { A11yLogo } from "./components/A11yLogo";
import { BenchmarkLabPanel } from "./components/BenchmarkLabPanel";
import { HistoryMetricsPanel } from "./components/HistoryMetricsPanel";
import { ModelRegistryPanel } from "./components/ModelRegistryPanel";
import {
  OpticalSpecimenViewport,
  type PlateMode,
} from "./components/OpticalSpecimenViewport";
import { RoutingLedgerPanel } from "./components/RoutingLedgerPanel";
import {
  BROADSHEET_PRESETS,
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

type ActiveTab = "studio" | "benchmark" | "registry" | "logs";

const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALWAYS_VLM_LATENCY_MS = 1850;
const ALWAYS_VLM_HOURLY_USD = 14.2;

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("studio");
  const [highContrast, setHighContrast] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("a11yroute_high_contrast_print_v1") === "true";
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
    BROADSHEET_PRESETS[0].payload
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
    if (highContrast) {
      root.classList.add("a11y-high-contrast");
    } else {
      root.classList.remove("a11y-high-contrast");
    }
    localStorage.setItem("a11yroute_high_contrast_print_v1", String(highContrast));
  }, [highContrast]);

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

  const handleLoadSample = useCallback(
    async (sample: SampleImageSpec) => {
      try {
        setImageError(null);
        const resp = await fetch(sample.url);
        if (!resp.ok) throw new Error(`Sample fetch failed (${resp.status})`);
        const blob = await resp.blob();
        const file = new File([blob], sample.filename, { type: sample.mimeType });
        handleSelectImage(file);
      } catch (err) {
        setImageError(
          err instanceof Error ? err.message : "Failed to load optical specimen."
        );
      }
    },
    [handleSelectImage]
  );

  useEffect(() => {
    if (!imageFile) {
      handleLoadSample(BROADSHEET_PRESETS[0].sampleImage);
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
          : "Failed to connect to A11yRoute runtime."
      );
    }
  }, [currentResult]);

  useEffect(() => {
    loadDashboardData();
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
          ? "Runtime contextual escalation triggered."
          : result.plan.escalation_blocked_by_budget
            ? "Runtime escalation blocked by strict budget."
            : "Completed on adaptive fast pathway.";
        setLiveAnnouncement(
          `Routed to ${result.plan.pathway_name} in ${result.actual_total_latency_ms.toFixed(1)} milliseconds. ${escalationNote} ${result.assistive_response || ""}`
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
        setError(err instanceof Error ? err.message : "Failed to execute task.");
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
      setLiveAnnouncement("Running 8-scenario Fixed vs Adaptive benchmark suite.");
      const report = await api.runBenchmarkSuite();
      setBenchmarkReport(report);
      setLiveAnnouncement(
        `Benchmark complete across ${report.aggregate.total_scenarios} scenarios. Saved ${report.aggregate.avg_cost_savings_pct}% compute cost and ${report.aggregate.avg_latency_savings_pct}% latency.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run benchmark suite.");
    } finally {
      setIsRunningBenchmark(false);
    }
  };

  const handleSelectLogEntry = (item: TaskExecutionResponse) => {
    setCurrentResult(item);
    setActiveTab("studio");
  };

  // Economics Bar Telemetry
  const baseline = currentResult?.baseline_comparison;
  const adaptiveLatencyMs = currentResult
    ? currentResult.actual_total_latency_ms
    : metrics && metrics.total_tasks_routed > 0
      ? metrics.avg_actual_latency_ms
      : 0;
  const costRatio = baseline
    ? Math.max(0.03, baseline.adaptive_cost_units / baseline.fixed_pipeline_cost_units)
    : metrics && metrics.total_tasks_routed > 0
      ? Math.max(0.03, 1 - metrics.avg_estimated_cost_savings_pct / 100)
      : 0.14;
  const projectedHourlyUsd = (ALWAYS_VLM_HOURLY_USD * costRatio).toFixed(2);
  const latencySavedPct =
    baseline?.latency_savings_pct ??
    (metrics && metrics.total_tasks_routed > 0
      ? metrics.avg_estimated_latency_savings_pct
      : null);
  const costSavedPct =
    baseline?.cost_savings_pct ??
    (metrics && metrics.total_tasks_routed > 0
      ? metrics.avg_estimated_cost_savings_pct
      : null);
  const modelsPruned = baseline ? baseline.unnecessary_stages_avoided.length : null;
  const isEscalatedOrBlocked =
    Boolean(currentResult?.plan.escalated_at_runtime) ||
    Boolean(currentResult?.plan.escalation_blocked_by_budget);

  return (
    <div className="studio-surface min-h-screen bg-[#F4F1EA] text-[#181816]">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-[#181816] focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:text-[#F4F1EA]"
      >
        SKIP TO WORKBENCH
      </a>

      <div className="mx-auto min-h-screen max-w-[1440px] border-x border-[#181816]">
        {/* Fixed 56px Top Masthead */}
        <header className="flex h-14 items-center justify-between gap-4 border-b border-[#181816] px-6">
          {/* Left: A11yLogo + A11yRoute + v0.3 */}
          <div className="flex items-center gap-3">
            <A11yLogo className="h-7 w-7 shrink-0" />
            <div className="flex items-baseline gap-2">
              <h1 className="font-sans text-xl font-semibold tracking-[-0.02em] text-[#181816]">
                A11yRoute
              </h1>
              <span className="font-mono text-[11px] text-[#6B6860]">
                v{health?.version || "0.3.0"}
              </span>
            </div>
          </div>

          {/* Center: Clean Horizontal Navigation Tabs */}
          <nav
            role="tablist"
            aria-label="Workbench navigation"
            className="flex h-full items-center gap-6 overflow-x-auto"
          >
            {(
              [
                { id: "studio", label: "Studio" },
                { id: "benchmark", label: "Benchmark Lab" },
                { id: "registry", label: "Model Registry" },
                { id: "logs", label: "Execution Logs" },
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
                  className={`flex h-full shrink-0 items-center border-b-2 font-sans text-xs font-medium transition ${
                    selected
                      ? "border-[#D9381E] font-semibold text-[#181816]"
                      : "border-transparent text-[#6B6860] hover:text-[#181816]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Right: Compact Mono Status Strip */}
          <div className="hidden items-center gap-4 font-mono text-[11px] uppercase tracking-[0.1em] lg:flex">
            <span className="tabular-nums text-[#181816]">
              API {health ? "LIVE" : "OFFLINE"} ·{" "}
              {currentResult ? `${currentResult.actual_total_latency_ms.toFixed(0)}MS` : "0MS"}
            </span>
            <span className="text-[#6B6860]">|</span>
            <span className="text-[#6B6860]">ONNX 42.8MB</span>
            <span className="text-[#6B6860]">|</span>
            <span className={isSpeaking ? "font-semibold text-[#D9381E]" : "text-[#6B6860]"}>
              {isSpeaking ? "SPEAKING" : "VOICE"}
            </span>
            <button
              type="button"
              aria-pressed={highContrast}
              onClick={() => setHighContrast((prev) => !prev)}
              className={`border-b pb-0.5 transition ${
                highContrast
                  ? "border-[#D9381E] font-semibold text-[#D9381E]"
                  : "border-[#181816] text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
              }`}
            >
              CONTRAST
            </button>
          </div>
        </header>

        <main id="main-content">
          {error && (
            <div
              role="alert"
              className="border-b border-[#D9381E] bg-[#EBE7DD] px-6 py-2.5 font-mono text-xs text-[#D9381E]"
            >
              [RUNTIME ERROR] {error}
            </div>
          )}

          {activeTab === "studio" && (
            <div>
              {/* Row 1 — 4-Cell Comparative Economics Bar */}
              <section
                aria-label="Comparative economics telemetry"
                className="grid grid-cols-2 divide-y divide-[#181816] border-b border-[#181816] lg:grid-cols-4 lg:divide-x lg:divide-y-0"
              >
                <div className="border-r border-[#181816] p-5 lg:border-r-0">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
                    ALWAYS-VLM BASELINE
                  </div>
                  <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-[#181816]">
                    {ALWAYS_VLM_LATENCY_MS.toLocaleString()} ms · $
                    {ALWAYS_VLM_HOURLY_USD.toFixed(2)}/hr
                  </div>
                </div>

                <div className="p-5">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
                    A11YROUTE ADAPTIVE
                  </div>
                  <div
                    className={`mt-1.5 font-mono text-lg font-semibold tabular-nums ${
                      isEscalatedOrBlocked ? "text-[#D9381E]" : "text-[#181816]"
                    }`}
                  >
                    {adaptiveLatencyMs > 0 ? `${adaptiveLatencyMs.toFixed(0)} ms` : "—"} · $
                    {projectedHourlyUsd}/hr
                  </div>
                </div>

                <div className="border-r border-[#181816] p-5 lg:border-r-0">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
                    LATENCY &amp; COST SAVED
                  </div>
                  <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-[#181816]">
                    {latencySavedPct !== null ? `${latencySavedPct}%` : "—"} ·{" "}
                    {costSavedPct !== null ? `${costSavedPct}%` : "—"}
                  </div>
                </div>

                <div className="p-5">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
                    EDGE COMPUTE BUDGET
                  </div>
                  <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-[#181816]">
                    {modelsPruned !== null ? `${modelsPruned} Models Pruned` : "—"} · ONNX CPU
                  </div>
                </div>
              </section>

              {/* Row 2 — Primary Workspace Split (5 / 7 Columns) */}
              <div className="grid grid-cols-1 border-b border-[#181816] lg:grid-cols-12">
                {/* Left 5 Columns: Optical Specimen Viewport + Compact Controls */}
                <div className="flex flex-col justify-between border-b border-[#181816] lg:col-span-5 lg:border-b-0 lg:border-r">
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
                    onLoadSample={handleLoadSample}
                    isWebcamMode={plateMode === "webcam"}
                    isSubmitting={isSubmitting}
                    activeResult={currentResult}
                  />
                </div>

                {/* Right 7 Columns: Assistive Output + Neural Routing Ledger */}
                <div className="flex flex-col lg:col-span-7">
                  <RoutingLedgerPanel
                    result={currentResult}
                    isSubmitting={isSubmitting}
                    onSpeechStateChange={setIsSpeaking}
                  />
                </div>
              </div>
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

          {activeTab === "registry" && <ModelRegistryPanel models={models} />}

          {activeTab === "logs" && (
            <HistoryMetricsPanel
              metrics={metrics}
              history={history}
              selectedTaskId={currentResult?.task_id}
              onSelectHistory={handleSelectLogEntry}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
