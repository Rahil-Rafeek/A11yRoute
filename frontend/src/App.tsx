import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Route, ServerCrash } from "lucide-react";
import { api, API_BASE_URL } from "./api/client";
import { ComplexityRiskPanel } from "./components/ComplexityRiskPanel";
import { ExecutionGraphPanel } from "./components/ExecutionGraphPanel";
import { HistoryMetricsPanel } from "./components/HistoryMetricsPanel";
import { ModelRegistryPanel } from "./components/ModelRegistryPanel";
import { TaskSubmitPanel } from "./components/TaskSubmitPanel";
import type {
  HealthResponse,
  ModelComponent,
  SystemMetrics,
  TaskExecutionResponse,
  TaskRequestPayload,
} from "./types/a11yroute";

export function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [models, setModels] = useState<ModelComponent[]>([]);
  const [history, setHistory] = useState<TaskExecutionResponse[]>([]);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [currentResult, setCurrentResult] = useState<TaskExecutionResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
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
                Adaptive AI Inference Orchestrator for Assistive Technology · Day 3 Closed-Loop VLM Escalation
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        {error && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200"
          >
            <ServerCrash className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Top Row: Task Input + Complexity/Risk Breakdown */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <TaskSubmitPanel onSubmit={handleRouteTask} isSubmitting={isSubmitting} />
          </div>
          <div className="lg:col-span-7">
            <ComplexityRiskPanel result={currentResult} />
          </div>
        </div>

        {/* Execution Plan DAG & Rationale */}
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
      </main>
    </div>
  );
}

export default App;
