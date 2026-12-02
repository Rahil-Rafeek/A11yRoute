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
  const [expanded, setExpanded] = useState(false);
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

  const totalRouted = metrics?.total_tasks_routed ?? history.length;

  return (
    <section
      id="logs"
      aria-labelledby="history-heading"
      className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8"
    >
      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A]">
        {/* Collapsible Accordion Header (Collapsed by Default) */}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex w-full flex-wrap items-center justify-between gap-4 px-6 py-4 text-left transition hover:bg-white/[0.02]"
        >
          <div>
            <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-emerald-400">
              Persistent SQLite Telemetry
            </span>
            <h3
              id="history-heading"
              className="mt-0.5 font-sans text-base font-bold text-white"
            >
              Audit Telemetry Archive ({totalRouted} Routed Tasks)
            </h3>
            <p className="mt-0.5 font-mono text-[11px] text-slate-400">
              {metrics?.avg_actual_latency_ms ?? 0} ms avg latency ·{" "}
              {metrics?.avg_estimated_cost_savings_pct ?? 0}% avg cost saved
            </p>
          </div>

          <span className="rounded-full border border-white/15 bg-white/5 px-4 py-1.5 font-mono text-xs font-medium text-emerald-400">
            {expanded ? "Collapse Archive ▲" : "Expand Archive ▼"}
          </span>
        </button>

        {expanded && (
          <div className="border-t border-white/[0.08] p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search routed logs..."
                aria-label="Search routing logs"
                className="w-56 rounded-xl border border-white/10 bg-[#08090D] px-3 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />

              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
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
                    className={`rounded-lg px-2.5 py-1 transition ${
                      filter === f.id
                        ? "bg-emerald-500 font-semibold text-slate-950"
                        : "bg-white/5 text-slate-400 hover:text-white"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No matching routing logs recorded yet.
              </p>
            ) : (
              <div className="max-h-[300px] overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-[#11131A]">
                    <tr className="border-b border-white/[0.08] font-mono text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-2.5 pr-4 font-normal">Scene Prompt</th>
                      <th className="py-2.5 pr-4 font-normal">Route Chosen</th>
                      <th className="py-2.5 pr-4 font-normal">Risk</th>
                      <th className="py-2.5 pr-4 text-right font-normal">Latency</th>
                      <th className="py-2.5 pr-4 text-right font-normal">Saved</th>
                      <th className="py-2.5 font-normal">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredHistory.map((item) => {
                      const isSelected = item.task_id === selectedTaskId;
                      return (
                        <tr
                          key={item.task_id}
                          onClick={() => onSelectHistory(item)}
                          className={`cursor-pointer transition ${
                            isSelected ? "bg-emerald-500/10" : "hover:bg-white/[0.03]"
                          }`}
                        >
                          <td className="max-w-xs py-2.5 pr-4">
                            <div className="truncate font-medium text-white">
                              {item.task_description}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {item.profile.task_category}
                              {item.image_filename ? ` · ${item.image_filename}` : ""}
                            </div>
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-300">
                            {item.plan.pathway_name}
                          </td>
                          <td
                            className={`py-2.5 pr-4 font-mono text-[11px] uppercase ${
                              item.risk.risk_level === "high" ||
                              item.risk.risk_level === "critical"
                                ? "text-rose-400"
                                : "text-slate-400"
                            }`}
                          >
                            {item.risk.risk_level}
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-white">
                            {item.actual_total_latency_ms.toFixed(0)} ms
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-emerald-400">
                            {item.baseline_comparison
                              ? `${item.baseline_comparison.cost_savings_pct}%`
                              : `${item.plan.estimated_cost_savings_pct}%`}
                          </td>
                          <td className="py-2.5">
                            {item.plan.escalation_blocked_by_budget ? (
                              <span className="inline-block rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-400">
                                Budget Cap
                              </span>
                            ) : item.plan.escalated_at_runtime ? (
                              <span className="inline-block rounded-full bg-rose-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-rose-400">
                                Escalated
                              </span>
                            ) : (
                              <span className="inline-block rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-400">
                                Local Pass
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
          </div>
        )}
      </div>
    </section>
  );
};
