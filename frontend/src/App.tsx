import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, API_BASE_URL } from "./api/client";
import { A11yLogo } from "./components/A11yLogo";
import { BenchmarkLabPanel } from "./components/BenchmarkLabPanel";
import {
  BroadsheetLeadSpread,
  type PlateMode,
} from "./components/BroadsheetLeadSpread";
import { HistoryMetricsPanel } from "./components/HistoryMetricsPanel";
import { ModelRegistryPanel } from "./components/ModelRegistryPanel";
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

type ActiveTab = "broadsheet" | "benchmark" | "registry" | "logs";

const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("broadsheet");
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
    setActiveTab("broadsheet");
  };

  return (
    <div className="broadsheet-surface min-h-screen bg-[#F4F1EA] text-[#181816]">
      {/* Screen-reader live region */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Keyboard skip link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-[#181816] focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:text-[#F4F1EA]"
      >
        SKIP TO BROADSHEET
      </a>

      <div className="mx-auto min-h-screen max-w-[1440px] border-x border-[#181816]">
        {/* Newspaper Masthead Header */}
        <header className="border-b-2 border-[#181816]">
          {/* Top Monospace Telemetry & Edge Footprint Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#181816] bg-[#EBE7DD] px-6 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860] sm:px-8">
            <span>
              EDGE RUNTIME: ONNX CPU · FOOTPRINT: 42.8 MB · JETSON / PI READY
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <span className="text-[#181816]">
                API: {health ? "LIVE" : "OFFLINE"} ·{" "}
                {currentResult
                  ? `${currentResult.actual_total_latency_ms.toFixed(0)}MS`
                  : "0MS"}{" "}
                · VOICE: {isSpeaking ? "ACTIVE" : "READY"}
              </span>
              <button
                type="button"
                aria-pressed={highContrast}
                onClick={() => setHighContrast((prev) => !prev)}
                className={`border-b pb-0.5 transition ${
                  highContrast
                    ? "border-[#D9381E] font-bold text-[#D9381E]"
                    : "border-[#181816] text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
                }`}
              >
                {highContrast ? "HIGH CONTRAST: ON" : "HIGH CONTRAST"}
              </button>
              <button
                type="button"
                onClick={loadDashboardData}
                className="border-b border-[#181816] pb-0.5 text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
              >
                REFRESH
              </button>
            </div>
          </div>

          {/* Main Masthead Row */}
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#181816] px-6 py-5 sm:px-8">
            <div className="flex items-center gap-4">
              <A11yLogo className="h-11 w-11 shrink-0" />
              <div>
                <h1 className="font-serif text-4xl leading-none tracking-[-0.03em] text-[#181816] sm:text-5xl">
                  A11yRoute
                </h1>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6860]">
                  ADAPTIVE MULTIMODAL INTELLIGENCE RUNTIME · V{health?.version || "0.3.0"}
                </p>
              </div>
            </div>

            {/* Inline Editorial Slash Navigation */}
            <nav
              role="tablist"
              aria-label="Broadsheet sections"
              className="flex flex-wrap items-center gap-3 font-mono text-[11px] uppercase tracking-[0.14em]"
            >
              {(
                [
                  { id: "broadsheet", label: "Studio" },
                  { id: "benchmark", label: "Benchmark Lab" },
                  { id: "registry", label: "Model Registry" },
                  { id: "logs", label: "Execution Logs" },
                ] as const
              ).map((tab, idx) => {
                const selected = activeTab === tab.id;
                return (
                  <React.Fragment key={tab.id}>
                    {idx > 0 && <span className="text-[#6B6860]">/</span>}
                    <button
                      role="tab"
                      type="button"
                      aria-selected={selected}
                      onClick={() => setActiveTab(tab.id)}
                      className={`pb-1 transition ${
                        selected
                          ? "border-b-2 border-[#D9381E] font-bold text-[#181816]"
                          : "border-b-2 border-transparent text-[#6B6860] hover:text-[#181816]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  </React.Fragment>
                );
              })}
            </nav>
          </div>
          <div className="h-1 bg-[#F4F1EA]" />
        </header>

        <main id="main-content">
          {error && (
            <div
              role="alert"
              className="border-b border-[#D9381E] bg-[#EBE7DD] px-6 py-3 font-mono text-xs text-[#D9381E] sm:px-8"
            >
              [RUNTIME ERROR] {error}
            </div>
          )}

          {activeTab === "broadsheet" && (
            <div>
              {/* Top Asymmetric 7/5 Hero Lead Spread */}
              <BroadsheetLeadSpread
                result={currentResult}
                metrics={metrics}
                isSubmitting={isSubmitting}
                previewUrl={previewUrl}
                imageFile={imageFile}
                imageError={imageError}
                plateMode={plateMode}
                onChangePlateMode={setPlateMode}
                onSelectFile={handleSelectImage}
                onCaptureWebcamFrame={handleCaptureWebcamFrame}
                registerManualSnap={registerManualSnap}
                onSpeechStateChange={setIsSpeaking}
              />

              {/* Full-Width Double Rule */}
              <div className="h-1.5 border-t-2 border-b border-[#181816]" />

              {/* Bottom Asymmetric 4/8 Interactive Ledger & Routing Timetable */}
              <div className="grid grid-cols-1 divide-y divide-[#181816] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                <div className="lg:col-span-4">
                  <TaskSubmitPanel
                    payload={taskPayload}
                    onChangePayload={setTaskPayload}
                    onSubmit={handleSubmitForm}
                    onLoadSample={handleLoadSample}
                    hasVisualInput={Boolean(imageFile) || plateMode === "webcam"}
                    isWebcamMode={plateMode === "webcam"}
                    isSubmitting={isSubmitting}
                    activeResult={currentResult}
                  />
                </div>
                <div className="lg:col-span-8">
                  <RoutingLedgerPanel
                    result={currentResult}
                    isSubmitting={isSubmitting}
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
