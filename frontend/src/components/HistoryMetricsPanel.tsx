import React from "react";
import { Activity, Database, History } from "lucide-react";
import type { SystemMetrics, TaskExecutionResponse } from "../types/a11yroute";

interface HistoryMetricsPanelProps {
  metrics: SystemMetrics | null;
  history: TaskExecutionResponse[];
  selectedTaskId?: string;
  onSelectHistory: (item: TaskExecutionResponse) => void;
}

export const HistoryMetricsPanel: React.FC<HistoryMetricsPanelProps> = ({
  metrics,
  history,
  selectedTaskId,
  onSelectHistory,
}) => {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      {/* Live Performance Telemetry */}
      <section
        aria-labelledby="metrics-heading"
        className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h2 id="metrics-heading" className="text-base font-semibold text-white">
              Live Routing Metrics
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
            <Database className="h-3 w-3" aria-hidden="true" />
            SQLite
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-[11px] text-slate-400">Tasks Routed</div>
            <div className="mt-1 font-mono text-xl font-bold text-white">
              {metrics?.total_tasks_routed ?? 0}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              {metrics?.total_images_processed ?? 0} imgs ·{" "}
              {metrics?.total_escalations ?? 0} escalated
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-[11px] text-slate-400">Avg Actual Latency</div>
            <div className="mt-1 font-mono text-xl font-bold text-cyan-300">
              {metrics ? `${metrics.avg_actual_latency_ms} ms` : "0 ms"}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              orch: {metrics?.avg_orchestration_latency_ms ?? 0} ms
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-[11px] text-slate-400">Avg Est. Latency Saved</div>
            <div className="mt-1 font-mono text-xl font-bold text-emerald-400">
              {metrics ? `${metrics.avg_estimated_latency_savings_pct}%` : "0%"}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-[11px] text-slate-400">Avg Est. Cost Saved</div>
            <div className="mt-1 font-mono text-xl font-bold text-emerald-400">
              {metrics ? `${metrics.avg_estimated_cost_savings_pct}%` : "0%"}
            </div>
          </div>
        </div>

        {metrics && Object.keys(metrics.pathway_distribution).length > 0 && (
          <div className="mt-4 border-t border-slate-800 pt-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Pathway Distribution
            </p>
            <div className="space-y-1.5">
              {Object.entries(metrics.pathway_distribution).map(([pathway, count]) => (
                <div
                  key={pathway}
                  className="flex items-center justify-between font-mono text-xs"
                >
                  <span className="truncate text-slate-300">{pathway}</span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-cyan-300">
                    {count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Execution History */}
      <section
        aria-labelledby="history-heading"
        className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg lg:col-span-2"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h2 id="history-heading" className="text-base font-semibold text-white">
              Persistent Execution History
            </h2>
          </div>
          <span className="text-xs text-slate-400">
            Click any entry to inspect its routed plan &amp; outputs
          </span>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-slate-400">
            No tasks persisted in SQLite yet. Submit a task above to record real
            orchestration and inference traces.
          </p>
        ) : (
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {history.map((item) => {
              const isSelected = item.task_id === selectedTaskId;
              return (
                <button
                  key={item.task_id}
                  type="button"
                  onClick={() => onSelectHistory(item)}
                  className={`w-full rounded-lg border p-3 text-left transition ${
                    isSelected
                      ? "border-cyan-500/70 bg-cyan-950/20"
                      : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-white">
                      {item.task_description}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {item.plan.escalated_at_runtime && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                          escalated
                        </span>
                      )}
                      {item.plan.escalation_blocked_by_budget && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] text-rose-200">
                          blocked
                        </span>
                      )}
                      {item.has_image && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                          {item.image_filename || "image"}
                        </span>
                      )}
                      <span className="shrink-0 font-mono text-[11px] text-cyan-300">
                        {item.plan.pathway_id}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400">
                    <span>cat: {item.profile.task_category}</span>
                    <span>risk: {item.risk.risk_level}</span>
                    <span>est: {item.plan.estimated_total_latency_ms} ms</span>
                    <span className="text-cyan-300">
                      actual: {item.actual_total_latency_ms.toFixed(1)} ms
                    </span>
                    <span className="text-emerald-400">
                      -{item.plan.estimated_cost_savings_pct}% cost
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
