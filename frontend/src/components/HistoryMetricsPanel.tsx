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
      {/* SQLite Telemetry Summary */}
      <section
        aria-labelledby="metrics-heading"
        className="ceramic-panel rounded-2xl p-5"
      >
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-[#E2DFD7] pb-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#141413]" aria-hidden="true" />
            <h2
              id="metrics-heading"
              className="font-display text-sm font-bold text-[#141413]"
            >
              Persistent SQLite Telemetry
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#15803D]">
            <Database className="h-3 w-3" aria-hidden="true" />
            WAL PERSISTED
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="recessed-well rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase text-[#8A867E]">
              Tasks Routed
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-[#141413]">
              {metrics?.total_tasks_routed ?? 0}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-[#575550]">
              {metrics?.total_images_processed ?? 0} imgs ·{" "}
              {metrics?.total_escalations ?? 0} escalated
            </div>
          </div>
          <div className="recessed-well rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase text-[#8A867E]">
              Avg Actual Latency
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-[#1D4ED8]">
              {metrics ? `${metrics.avg_actual_latency_ms} ms` : "0 ms"}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-[#575550]">
              orch: {metrics?.avg_orchestration_latency_ms ?? 0} ms
            </div>
          </div>
          <div className="recessed-well rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase text-[#8A867E]">
              Avg Est. Latency Saved
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-[#15803D]">
              {metrics ? `${metrics.avg_estimated_latency_savings_pct}%` : "0%"}
            </div>
          </div>
          <div className="recessed-well rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase text-[#8A867E]">
              Avg Est. Cost Saved
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-[#15803D]">
              {metrics ? `${metrics.avg_estimated_cost_savings_pct}%` : "0%"}
            </div>
          </div>
        </div>
      </section>

      {/* Searchable Execution Logs */}
      <section
        aria-labelledby="history-heading"
        className="ceramic-panel rounded-2xl p-5"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#141413]" aria-hidden="true" />
            <h2
              id="history-heading"
              className="font-display text-sm font-bold text-[#141413]"
            >
              Execution Logs
            </h2>
            <span className="font-mono text-xs text-[#8A867E]">
              ({filteredHistory.length} shown)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#8A867E]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search task or pathway..."
                aria-label="Search execution logs"
                className="rounded-lg border border-[#DCD8CE] bg-[#EFECE6] py-1.5 pl-8 pr-3 text-xs text-[#141413] placeholder-[#8A867E] focus:border-[#141413] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>

            <div className="recessed-well inline-flex rounded-lg p-0.5 text-[11px]">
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
                      ? "bg-[#FFFFFF] text-[#141413] shadow-sm"
                      : "text-[#575550] hover:text-[#141413]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#575550]">
            No matching execution logs found. Submit a task in Studio Workbench to
            record persistent traces.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#E2DFD7] bg-[#FFFFFF]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2DFD7] bg-[#EFECE6] font-mono text-[10px] uppercase tracking-wider text-[#575550]">
                  <th className="px-3.5 py-2.5">Task Request</th>
                  <th className="px-3.5 py-2.5">Pathway</th>
                  <th className="px-3.5 py-2.5">Risk</th>
                  <th className="px-3.5 py-2.5 text-right">Est / Actual</th>
                  <th className="px-3.5 py-2.5 text-right">Cost Saved</th>
                  <th className="px-3.5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DFD7]">
                {filteredHistory.map((item) => {
                  const isSelected = item.task_id === selectedTaskId;
                  return (
                    <tr
                      key={item.task_id}
                      onClick={() => onSelectHistory(item)}
                      className={`cursor-pointer transition ${
                        isSelected ? "bg-[#EFECE6]" : "hover:bg-[#F6F5F0]"
                      }`}
                    >
                      <td className="max-w-xs px-3.5 py-2.5">
                        <div className="truncate font-medium text-[#141413]">
                          {item.task_description}
                        </div>
                        <div className="font-mono text-[10px] text-[#8A867E]">
                          {item.profile.task_category}
                          {item.image_filename ? ` · ${item.image_filename}` : ""}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#1D4ED8]">
                        {item.plan.pathway_id}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] capitalize text-[#575550]">
                        {item.risk.risk_level}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-[11px]">
                        <span className="text-[#8A867E]">
                          {item.plan.estimated_total_latency_ms}
                        </span>{" "}
                        /{" "}
                        <span className="font-semibold text-[#141413]">
                          {item.actual_total_latency_ms.toFixed(1)} ms
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-[11px] font-semibold text-[#15803D]">
                        -{item.plan.estimated_cost_savings_pct}%
                      </td>
                      <td className="px-3.5 py-2.5">
                        {item.plan.escalated_at_runtime ? (
                          <span className="rounded-md border border-[#FED7AA] bg-[#FFEDD5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#E84A27]">
                            ESCALATED
                          </span>
                        ) : item.plan.escalation_blocked_by_budget ? (
                          <span className="rounded-md border border-[#FED7AA] bg-[#FFEDD5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#E84A27]">
                            BLOCKED
                          </span>
                        ) : (
                          <span className="rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#15803D]">
                            FAST-PATH
                          </span>
                        )}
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
