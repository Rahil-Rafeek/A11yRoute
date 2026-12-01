import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Boxes,
  Cpu,
  Eye,
  History,
  RefreshCw,
  ServerCrash,
  Volume2,
} from "lucide-react";
import { api, API_BASE_URL } from "./api/client";
import { A11yLogo } from "./components/A11yLogo";
import { AssistiveOutputPanel } from "./components/AssistiveOutputPanel";
import { BenchmarkLabPanel } from "./components/BenchmarkLabPanel";
import { HistoryMetricsPanel } from "./components/HistoryMetricsPanel";
import { ModelRegistryPanel } from "./components/ModelRegistryPanel";
import { RoutingSpinePanel } from "./components/RoutingSpinePanel";
import { TaskSubmitPanel } from "./components/TaskSubmitPanel";
import type {
  BenchmarkRunReport,
  HealthResponse,
  ModelComponent,
  SystemMetrics,
  TaskExecutionResponse,
  TaskRequestPayload,
} from "./types/a11yroute";

type ActiveTab = "studio" | "benchmark" | "registry" | "logs";

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("studio");
  const [highContrast, setHighContrast] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("a11yroute_high_contrast_swiss_v1") === "true";
  });
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>("");

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [models, setModels] = useState<ModelComponent[]>([]);
  const [history, setHistory] = useState<TaskExecutionResponse[]>([]);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [currentResult, setCurrentResult] = useState<TaskExecutionResponse | null>(null);
  const [benchmarkReport, setBenchmarkReport] = useState<BenchmarkRunReport | null>(null);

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
    localStorage.setItem("a11yroute_high_contrast_swiss_v1", String(highContrast));
  }, [highContrast]);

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

  const handleRouteTask = async (
    payload: TaskRequestPayload,
    imageFile: File | null
  ) => {
    try {
      setIsSubmitting(true);
      setError(null);
      const result = imageFile
        ? await api.routeTaskWithImage(payload, imageFile)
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
  };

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

  return (
    <div className="swiss-canvas min-h-screen text-[#141413]">
      {/* Screen-reader live region */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Keyboard skip link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#141413] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#FFFFFF]"
      >
        Skip to main content
      </a>

      {/* Top Architectural Header (56px height on desktop) */}
      <header className="sticky top-0 z-30 border-b border-[#E2DFD7] bg-[#FFFFFF]/90 backdrop-blur-md">
        <div className="mx-auto flex min-h-[56px] max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          {/* Left: Bespoke A11yLogo + Wordmark + RUNTIME v0.3 pill */}
          <div className="flex items-center gap-2.5">
            <A11yLogo className="h-8 w-8 shrink-0" />
            <div className="flex items-center gap-2">
              <h1 className="font-display text-base font-extrabold tracking-tight text-[#141413]">
                A11yRoute
              </h1>
              <span className="hidden rounded-md border border-[#DCD8CE] bg-[#EFECE6] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#575550] sm:inline-block">
                RUNTIME v0.3
              </span>
            </div>
            <span className="hidden border-l border-[#E2DFD7] pl-2.5 text-xs text-[#575550] xl:inline">
              Adaptive Multimodal Intelligence Runtime
            </span>
          </div>

          {/* Center: Tactile Pill-Segmented Navigation */}
          <nav
            role="tablist"
            aria-label="Studio navigation"
            className="recessed-well flex flex-wrap items-center gap-1 rounded-xl p-1"
          >
            {(
              [
                { id: "studio", label: "Studio Workbench", icon: Cpu },
                { id: "benchmark", label: "Benchmark Lab", icon: BarChart3 },
                { id: "registry", label: "Model Registry", icon: Boxes },
                { id: "logs", label: "Execution Logs", icon: History },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-all duration-200 ${
                    selected
                      ? "bg-[#FFFFFF] text-[#141413] shadow-sm"
                      : "text-[#575550] hover:text-[#141413]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Right: Live API Latency, Voice Ready, and High Contrast Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium lg:inline-flex ${
                isSpeaking
                  ? "border-[#FED7AA] bg-[#FFEDD5] text-[#E84A27]"
                  : "border-[#DCD8CE] bg-[#EFECE6] text-[#575550]"
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSpeaking ? "Speaking" : "Voice Ready"}</span>
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-[#DCD8CE] bg-[#EFECE6] px-2.5 py-1 font-mono text-[11px] font-medium text-[#141413]">
              <span className="relative flex h-2 w-2">
                {health?.status === "healthy" && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#15803D] opacity-75" />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    health?.status === "healthy" ? "bg-[#15803D]" : "bg-[#E84A27]"
                  }`}
                />
              </span>
              <span>{health ? "API Live" : "Offline"}</span>
              {currentResult && (
                <span className="hidden text-[#575550] sm:inline">
                  · {currentResult.actual_total_latency_ms.toFixed(0)}ms
                </span>
              )}
            </div>

            <button
              type="button"
              aria-pressed={highContrast}
              onClick={() => setHighContrast((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                highContrast
                  ? "border-[#FACC15] bg-[#000000] text-[#FACC15]"
                  : "border-[#DCD8CE] bg-[#FFFFFF] text-[#141413] hover:border-[#141413]"
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {highContrast ? "High Contrast: ON" : "High Contrast"}
              </span>
            </button>

            <button
              type="button"
              onClick={loadDashboardData}
              aria-label="Refresh runtime telemetry"
              className="inline-flex items-center justify-center rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-1.5 text-[#575550] transition hover:border-[#141413] hover:text-[#141413]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center gap-2.5 rounded-xl border border-[#FED7AA] bg-[#FFEDD5] px-4 py-3 text-xs font-medium text-[#141413]"
          >
            <ServerCrash
              className="h-4 w-4 shrink-0 text-[#E84A27]"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        )}

        {activeTab === "studio" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Column 1: Tactile Input & Budget Console */}
            <div className="lg:col-span-4">
              <TaskSubmitPanel
                onSubmit={handleRouteTask}
                isSubmitting={isSubmitting}
                activeResult={currentResult}
              />
            </div>

            {/* Column 2: Vertical Neural Routing Spine */}
            <div className="lg:col-span-4">
              <RoutingSpinePanel
                result={currentResult}
                isSubmitting={isSubmitting}
              />
            </div>

            {/* Column 3: Assistive Wearable Output & Telemetry */}
            <div className="lg:col-span-4">
              <AssistiveOutputPanel
                result={currentResult}
                isSubmitting={isSubmitting}
                onSpeechStateChange={setIsSpeaking}
              />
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
  );
}

export default App;
