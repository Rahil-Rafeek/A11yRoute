import React, { useMemo, useState } from "react";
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
    <div className="divide-y-2 divide-[#FACC15]">
      <section aria-labelledby="metrics-heading" className="divide-y-2 divide-[#FACC15]">
        <div className="flex flex-wrap items-end justify-between gap-4 bg-[#121215] p-6">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FACC15]">
              Persistent SQLite History
            </span>
            <h2
              id="metrics-heading"
              className="mt-1 font-sans text-2xl font-bold tracking-[-0.02em] text-[#FAFAFA]"
            >
              Recent Routing Logs &amp; Totals
            </h2>
          </div>
          <span className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
            Click any row to inspect in Live Demo
          </span>
        </div>

        <div className="grid grid-cols-2 divide-x-2 divide-y-2 divide-[#FACC15] sm:grid-cols-4 sm:divide-y-0">
          <div className="p-5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
              Scenes Analyzed
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#FAFAFA]">
              {metrics?.total_tasks_routed ?? 0}
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
              {metrics?.total_images_processed ?? 0} images ·{" "}
              <span className="text-[#EF4444]">
                {metrics?.total_escalations ?? 0} escalated
              </span>
            </div>
          </div>
          <div className="p-5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
              Avg Response Time
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#FACC15]">
              {metrics ? `${metrics.avg_actual_latency_ms} ms` : "0 ms"}
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
              Router overhead: {metrics?.avg_orchestration_latency_ms ?? 0} ms
            </div>
          </div>
          <div className="p-5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
              Avg Latency Saved
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#FAFAFA]">
              {metrics ? `${metrics.avg_estimated_latency_savings_pct}%` : "0%"}
            </div>
          </div>
          <div className="p-5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
              Avg Battery Saved
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#FACC15]">
              {metrics ? `${metrics.avg_estimated_cost_savings_pct}%` : "0%"}
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="history-heading" className="p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <h3
            id="history-heading"
            className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FACC15]"
          >
            Recorded Sessions ({filteredHistory.length})
          </h3>

          <div className="flex flex-wrap items-center gap-4">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search logs..."
              aria-label="Search execution logs"
              className="w-56 border border-[#FACC15] bg-[#121215] px-3 py-1 font-mono text-xs text-[#FAFAFA] placeholder-[#A1A1AA] focus:outline-none"
            />

            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider">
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
                  className={`px-2.5 py-1 transition ${
                    filter === f.id
                      ? "bg-[#FACC15] font-semibold text-black"
                      : "bg-zinc-900 text-zinc-300 hover:text-[#FAFAFA]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <p className="py-10 text-center text-xs text-[#A1A1AA]">
            No matching execution logs recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border-y-2 border-[#FACC15] text-left text-xs">
              <thead>
                <tr className="border-b-2 border-[#FACC15] font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                  <th className="py-2.5 pr-4 font-normal">Scene Prompt</th>
                  <th className="py-2.5 pr-4 font-normal">Chosen Route</th>
                  <th className="py-2.5 pr-4 font-normal">Risk</th>
                  <th className="py-2.5 pr-4 text-right font-normal">Response</th>
                  <th className="py-2.5 pr-4 text-right font-normal">Battery Saved</th>
                  <th className="py-2.5 font-normal">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FACC15]/30">
                {filteredHistory.map((item) => {
                  const isSelected = item.task_id === selectedTaskId;
                  return (
                    <tr
                      key={item.task_id}
                      onClick={() => onSelectHistory(item)}
                      className={`cursor-pointer transition ${
                        isSelected ? "bg-[#121215]" : "hover:bg-[#121215]/70"
                      }`}
                    >
                      <td className="max-w-xs py-3 pr-4">
                        <div className="truncate font-medium text-[#FAFAFA]">
                          {item.task_description}
                        </div>
                        <div className="font-mono text-[10px] text-[#A1A1AA]">
                          {item.profile.task_category}
                          {item.image_filename ? ` · ${item.image_filename}` : ""}
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono text-[11px] text-[#FAFAFA]">
                        {item.plan.pathway_name}
                      </td>
                      <td
                        className={`py-3 pr-4 font-mono text-[11px] uppercase ${
                          item.risk.risk_level === "high" ||
                          item.risk.risk_level === "critical"
                            ? "font-semibold text-[#EF4444]"
                            : "text-[#A1A1AA]"
                        }`}
                      >
                        {item.risk.risk_level}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-[11px] font-semibold tabular-nums text-[#FACC15]">
                        {item.actual_total_latency_ms.toFixed(0)} ms
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-[11px] font-semibold tabular-nums text-[#FACC15]">
                        {item.plan.estimated_cost_savings_pct}% saved
                      </td>
                      <td className="py-3">
                        {item.plan.escalated_at_runtime ? (
                          <span className="inline-block bg-[#EF4444]/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#EF4444]">
                            Escalated
                          </span>
                        ) : item.plan.escalation_blocked_by_budget ? (
                          <span className="inline-block bg-[#EF4444]/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#EF4444]">
                            Battery Cap
                          </span>
                        ) : (
                          <span className="inline-block bg-zinc-900 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#FACC15]">
                            Fast Local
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
