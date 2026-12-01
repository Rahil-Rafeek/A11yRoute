import React, { useMemo, useState } from "react";
import { Activity, Database, History, Search } from "lucide-react";
import type { SystemMetrics, TaskExecutionResponse } from "../types/a11yroute";

interface HistoryMetricsPanelProps {
  metrics: SystemMetrics | null;
  history: TaskExecutionResponse[];
  selectedTaskId?: string;
  onSelectHistory: (item: TaskExecutionResponse) => void;
}

type LogFilter = "all" | "with_image" | "escalated" | "blocked";

export const HistoryMetricsPanel: React.FC<HistoryMetricsPanelProps> = ({
  metrics,
  history,
  selectedTaskId,
  onSelectHistory,
}) => {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LogFilter>("all");

  const filteredHistory = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((item) => {
      if (filter === "with_image" && !item.has_image) return false;
      if (filter === "escalated" && !item.plan.escalated_at_runtime) return false;
      if (filter === "blocked" && !item.plan.escalation_blocked_by_budget) return false;
      if (!q) return true;
      return (
        item.task_description.toLowerCase().includes(q) ||
        item.plan.pathway_id.toLowerCase().includes(q) ||
        item.profile.task_category.toLowerCase().includes(q)
      );
    });
  }, [history, query, filter]);

  return (
    <div className="animate-fade-slide-up space-y-5">
      {/* SQLite Telemetry Summary Strip */}
      <section
        aria-labelledby="metrics-heading"
        className="studio-card rounded-2xl border border-slate-800/90 p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h2 id="metrics-heading" className="text-sm font-semibold text-white">
              Persistent SQLite Telemetry
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] text-emerald-300">
            <Database className="h-3 w-3" aria-hidden="true" />
            WAL Persisted
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
            <div className="text-[11px] text-slate-400">Tasks Routed</div>
            <div className="mt-1 font-mono text-xl font-bold text-white">
              {metrics?.total_tasks_routed ?? 0}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-500">
              {metrics?.total_images_processed ?? 0} images ·{" "}
              {metrics?.total_escalations ?? 0} escalated
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
            <div className="text-[11px] text-slate-400">Avg Actual Latency</div>
            <div className="mt-1 font-mono text-xl font-bold text-cyan-300">
              {metrics ? `${metrics.avg_actual_latency_ms} ms` : "0 ms"}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-500">
              orch: {metrics?.avg_orchestration_latency_ms ?? 0} ms
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
            <div className="text-[11px] text-slate-400">Avg Est. Latency Saved</div>
            <div className="mt-1 font-mono text-xl font-bold text-emerald-400">
              {metrics ? `${metrics.avg_estimated_latency_savings_pct}%` : "0%"}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
            <div className="text-[11px] text-slate-400">Avg Est. Cost Saved</div>
            <div className="mt-1 font-mono text-xl font-bold text-emerald-400">
              {metrics ? `${metrics.avg_estimated_cost_savings_pct}%` : "0%"}
            </div>
          </div>
        </div>
      </section>

      {/* Searchable & Filterable Execution Logs Table */}
      <section
        aria-labelledby="history-heading"
        className="studio-card rounded-2xl border border-slate-800/90 p-5 shadow-2xl"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h2 id="history-heading" className="text-sm font-semibold text-white">
              Execution Logs
            </h2>
            <span className="font-mono text-xs text-slate-400">
              ({filteredHistory.length} shown)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search task or pathway..."
                aria-label="Search execution logs"
                className="rounded-lg border border-slate-800 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "with_image", label: "Images" },
                  { id: "escalated", label: "Escalated" },
                  { id: "blocked", label: "Blocked" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    filter === f.id
                      ? "bg-cyan-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            No matching execution logs found. Submit a task in Neural Studio to record
            persistent traces.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/70">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/90 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="px-3.5 py-2.5">Task Request</th>
                  <th className="px-3.5 py-2.5">Pathway</th>
                  <th className="px-3.5 py-2.5">Risk</th>
                  <th className="px-3.5 py-2.5 text-right">Est vs Actual</th>
                  <th className="px-3.5 py-2.5 text-right">Cost Saved</th>
                  <th className="px-3.5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredHistory.map((item) => {
                  const isSelected = item.task_id === selectedTaskId;
                  return (
                    <tr
                      key={item.task_id}
                      onClick={() => onSelectHistory(item)}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? "bg-cyan-950/30"
                          : "hover:bg-slate-900/70"
                      }`}
                    >
                      <td className="max-w-xs px-3.5 py-2.5">
                        <div className="truncate font-medium text-white">
                          {item.task_description}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {item.profile.task_category}
                          {item.image_filename ? ` · ${item.image_filename}` : ""}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-cyan-300">
                        {item.plan.pathway_id}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] capitalize text-slate-300">
                        {item.risk.risk_level}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-[11px]">
                        <span className="text-slate-400">
                          {item.plan.estimated_total_latency_ms}
                        </span>{" "}
                        /{" "}
                        <span className="text-cyan-300">
                          {item.actual_total_latency_ms.toFixed(1)} ms
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-[11px] text-emerald-400">
                        -{item.plan.estimated_cost_savings_pct}%
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {item.plan.escalated_at_runtime && (
                            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                              escalated
                            </span>
                          )}
                          {item.plan.escalation_blocked_by_budget && (
                            <span className="rounded-full bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] text-rose-200">
                              blocked
                            </span>
                          )}
                          {!item.plan.escalated_at_runtime &&
                            !item.plan.escalation_blocked_by_budget && (
                              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                                fast-path
                              </span>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
