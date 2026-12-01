import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Eye,
  RefreshCw,
  Route,
  ServerCrash,
  SlidersHorizontal,
} from "lucide-react";
import { api, API_BASE_URL } from "./api/client";
import { BenchmarkLabPanel } from "./components/BenchmarkLabPanel";
import { ComplexityRiskPanel } from "./components/ComplexityRiskPanel";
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

type ActiveTab = "workspace" | "benchmark";

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("workspace");
  const [highContrast, setHighContrast] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("a11yroute_high_contrast") === "true";
  });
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
    localStorage.setItem("a11yroute_high_contrast", String(highContrast));
  }, [highContrast]);

  const loadDashboardData = useCallback(async () => {
    try {
      setError(null);
      const [h, m, hist, met] = await Promise.all([
        api.getHealth(),
        api.getModels(),
        api.getHistory(20),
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
        // Ignore 404 when no benchmark suite has been run yet
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `Backend unreachable at ${API_BASE_URL}: ${err.message}`
          : "Failed to connect to A11yRoute backend."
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
        ? "Runtime VLM escalation triggered."
        : result.plan.escalation_blocked_by_budget
          ? "Runtime escalation blocked by strict budget."
          : "Completed on adaptive pathway.";
      setLiveAnnouncement(
        `Routed to ${result.plan.pathway_name} in ${result.actual_total_latency_ms.toFixed(1)} milliseconds. ${escalationNote} ${result.assistive_response || ""}`
      );

      const [h, hist, met] = await Promise.all([
        api.getHealth(),
        api.getHistory(20),
        api.getMetrics(),
      ]);
      setHealth(h);
      setHistory(hist);
      setMetrics(met);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to route submitted task."
      );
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
        `Benchmark suite complete across ${report.aggregate.total_scenarios} scenarios. Adaptive pipeline saved ${report.aggregate.avg_cost_savings_pct}% compute cost and ${report.aggregate.avg_latency_savings_pct}% latency with ${report.aggregate.safety_gate_compliance_rate_pct}% safety gate compliance.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to run benchmark suite."
      );
    } finally {
      setIsRunningBenchmark(false);
    }
  };

  return (
    <div className={`min-h-screen bg-slate-950 text-slate-100 ${highContrast ? "a11y-high-contrast" : ""}`}>
      {/* Screen-reader live region for routing & assistive announcements */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Skip Link for Keyboard Navigation */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-cyan-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Top Infrastructure Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
              <Route className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">
                  A11yRoute
                </h1>
                <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                  SNH-AI-02 · NeuroRoute
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Adaptive AI Inference Orchestrator for Assistive Technology · Day 4 Benchmark &amp; A11y Polish
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Tab Switcher */}
            <nav
              role="tablist"
              aria-label="Dashboard sections"
              className="flex items-center rounded-lg border border-slate-800 bg-slate-900 p-1"
            >
              <button
                role="tab"
                type="button"
                aria-selected={activeTab === "workspace"}
                onClick={() => setActiveTab("workspace")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                  activeTab === "workspace"
                    ? "bg-cyan-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Live Routing
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={activeTab === "benchmark"}
                onClick={() => setActiveTab("benchmark")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                  activeTab === "benchmark"
                    ? "bg-cyan-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                Benchmark Lab
              </button>
            </nav>

            {/* High-Contrast / Large-Text Accessibility Toggle */}
            <button
              type="button"
              aria-pressed={highContrast}
              onClick={() => setHighContrast((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                highContrast
                  ? "border-yellow-300 bg-yellow-300/20 text-yellow-200"
                  : "border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-500/50"
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              {highContrast ? "High Contrast: ON" : "High Contrast"}
            </button>

            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  health?.status === "healthy" ? "bg-emerald-400" : "bg-rose-500"
                }`}
              />
              <span className="font-medium text-slate-200">
                {health
                  ? `API Healthy · v${health.version}`
                  : "Backend Disconnected"}
              </span>
              {health && (
                <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">
                  ({health.executable_components} exec / {health.configured_components} cfg)
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={loadDashboardData}
              aria-label="Refresh dashboard telemetry"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        {error && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200"
          >
            <ServerCrash className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {activeTab === "benchmark" ? (
          <BenchmarkLabPanel
            report={benchmarkReport}
            isRunning={isRunningBenchmark}
            onRunBenchmark={handleRunBenchmark}
            exportJsonUrl={api.getBenchmarkExportUrl("json")}
            exportCsvUrl={api.getBenchmarkExportUrl("csv")}
          />
        ) : (
          <>
            {/* Top Row: Task Input + Complexity/Risk Breakdown */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <TaskSubmitPanel onSubmit={handleRouteTask} isSubmitting={isSubmitting} />
              </div>
              <div className="lg:col-span-7">
                <ComplexityRiskPanel result={currentResult} />
              </div>
            </div>

            {/* Execution Plan DAG, Assistive Card & Rationale */}
            <ExecutionGraphPanel result={currentResult} />

            {/* Model Registry */}
            <ModelRegistryPanel models={models} />

            {/* Live Metrics & History */}
            <HistoryMetricsPanel
              metrics={metrics}
              history={history}
              selectedTaskId={currentResult?.task_id}
              onSelectHistory={(item) => setCurrentResult(item)}
            />
          </>
        )}
      </main>
    </div>
  );
}

export default App;
