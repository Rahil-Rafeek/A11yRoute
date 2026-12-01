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
import { BenchmarkLabPanel } from "./components/BenchmarkLabPanel";
import { ExecutionGraphPanel } from "./components/ExecutionGraphPanel";
import { HistoryMetricsPanel } from "./components/HistoryMetricsPanel";
import { ModelRegistryPanel } from "./components/ModelRegistryPanel";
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
    return localStorage.getItem("a11yroute_high_contrast_v2") === "true";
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
    localStorage.setItem("a11yroute_high_contrast_v2", String(highContrast));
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
        // No benchmark persisted yet
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `Backend unreachable at ${API_BASE_URL}: ${err.message}`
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
    <div className="studio-bg min-h-screen text-slate-100">
      {/* Screen-reader live region */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Keyboard skip link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-cyan-500 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-950"
      >
        Skip to main content
      </a>

      {/* Top Glass Header Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060911]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand Emblem + Wordmark */}
          <div className="flex items-center gap-3">
            <A11yLogo className="h-9 w-9 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">
                  A11yRoute
                </h1>
                <span className="hidden rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-cyan-300 sm:inline-block">
                  v{health?.version || "0.3.0"}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Adaptive Multimodal Intelligence Runtime for Assistive Wearables
              </p>
            </div>
          </div>

          {/* Segmented Navigation Tabs */}
          <nav
            role="tablist"
            aria-label="Command center views"
            className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800/90 bg-slate-950/80 p-1"
          >
            {(
              [
                { id: "studio", label: "Neural Studio", icon: Cpu },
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
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                    selected
                      ? "bg-gradient-to-r from-cyan-500/90 to-emerald-500/90 font-semibold text-slate-950 shadow"
                      : "text-slate-300 hover:bg-slate-900 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Right Runtime Indicators & Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Voice Status Indicator */}
            <div
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] xl:inline-flex ${
                isSpeaking
                  ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                  : "border-slate-800 bg-slate-950/80 text-slate-400"
              }`}
            >
              <Volume2 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              <span>{isSpeaking ? "Voice Active" : "Voice Ready"}</span>
            </div>

            {/* Live Runtime Status Pill */}
            <div className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-950/80 px-3 py-1 text-[11px]">
              <span className="relative flex h-2 w-2">
                {health?.status === "healthy" && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    health?.status === "healthy" ? "bg-emerald-400" : "bg-rose-500"
                  }`}
                />
              </span>
              <span className="font-medium text-slate-200">
                {health ? "Runtime Online" : "Offline"}
              </span>
              {currentResult && (
                <span className="hidden font-mono text-[10px] text-cyan-300 sm:inline">
                  {currentResult.actual_total_latency_ms.toFixed(0)} ms
                </span>
              )}
            </div>

            {/* Accessibility Mode Toggle */}
            <button
              type="button"
              aria-pressed={highContrast}
              onClick={() => setHighContrast((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                highContrast
                  ? "border-yellow-300 bg-yellow-300/20 text-yellow-200"
                  : "border-slate-800 bg-slate-950/80 text-slate-300 hover:border-cyan-500/50 hover:text-white"
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {highContrast ? "High Contrast: ON" : "Accessibility"}
              </span>
            </button>

            <button
              type="button"
              onClick={loadDashboardData}
              aria-label="Refresh runtime telemetry"
              className="inline-flex items-center justify-center rounded-xl border border-slate-800 bg-slate-950/80 p-1.5 text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-300"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6">
        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200"
          >
            <ServerCrash className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {activeTab === "studio" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Zone 1: Left ~38% (5/12 cols) Multimodal Input & Constraint Console */}
            <div className="lg:col-span-5 xl:col-span-4">
              <TaskSubmitPanel
                onSubmit={handleRouteTask}
                isSubmitting={isSubmitting}
                activeResult={currentResult}
              />
            </div>

            {/* Zone 2: Right ~62% (7/12 cols) Live Execution Pipeline & Assistive Output */}
            <div className="lg:col-span-7 xl:col-span-8">
              <ExecutionGraphPanel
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
