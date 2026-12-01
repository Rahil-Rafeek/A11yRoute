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
    <div className="divide-y divide-[#181816]">
      {/* Section Title & SQLite Telemetry */}
      <section aria-labelledby="metrics-heading" className="divide-y divide-[#181816]">
        <div className="flex flex-wrap items-end justify-between gap-4 p-6 sm:p-8">
          <div>
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              SECTION 04 / PERSISTENT TELEMETRY
            </span>
            <h2
              id="metrics-heading"
              className="mt-1 font-serif text-4xl tracking-[-0.03em] text-[#181816]"
            >
              SQLite Execution Ledger
            </h2>
          </div>
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
            STORAGE: SQLITE3 (WAL MODE)
          </span>
        </div>

        <div className="grid grid-cols-2 divide-x divide-y divide-[#181816] sm:grid-cols-4 sm:divide-y-0">
          <div className="p-6 sm:p-8">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              Tasks Routed
            </div>
            <div className="mt-2 font-sans text-3xl font-semibold text-[#181816]">
              {metrics?.total_tasks_routed ?? 0}
            </div>
            <div className="mt-1 font-mono text-[10px] text-[#6B6860]">
              {metrics?.total_images_processed ?? 0} IMAGES ·{" "}
              {metrics?.total_escalations ?? 0} ESCALATED
            </div>
          </div>
          <div className="p-6 sm:p-8">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              Avg Actual Latency
            </div>
            <div className="mt-2 font-sans text-3xl font-semibold text-[#181816]">
              {metrics ? `${metrics.avg_actual_latency_ms} ms` : "0 ms"}
            </div>
            <div className="mt-1 font-mono text-[10px] text-[#6B6860]">
              ORCH: {metrics?.avg_orchestration_latency_ms ?? 0} MS
            </div>
          </div>
          <div className="p-6 sm:p-8">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              Avg Latency Saved
            </div>
            <div className="mt-2 font-sans text-3xl font-semibold text-[#181816]">
              {metrics ? `${metrics.avg_estimated_latency_savings_pct}%` : "0%"}
            </div>
          </div>
          <div className="p-6 sm:p-8">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              Avg Cost Saved
            </div>
            <div className="mt-2 font-sans text-3xl font-semibold text-[#D9381E]">
              {metrics ? `${metrics.avg_estimated_cost_savings_pct}%` : "0%"}
            </div>
          </div>
        </div>
      </section>

      {/* Searchable Execution Ledger */}
      <section aria-labelledby="history-heading" className="p-6 sm:p-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <h3
              id="history-heading"
              className="font-serif text-2xl tracking-[-0.02em] text-[#181816]"
            >
              Recorded Traces
            </h3>
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              ({filteredHistory.length} ENTRIES)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="FILTER BY TASK OR PATHWAY..."
              aria-label="Search execution logs"
              className="w-56 border-b border-[#181816] bg-transparent py-1 font-mono text-xs text-[#181816] placeholder-[#6B6860] focus:border-[#D9381E] focus:outline-none"
            />

            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em]">
              {(
                [
                  { id: "all", label: "ALL" },
                  { id: "with_image", label: "IMAGES" },
                  { id: "escalated", label: "ESCALATED" },
                  { id: "blocked", label: "BLOCKED" },
                ] as const
              ).map((f, i) => (
                <React.Fragment key={f.id}>
                  {i > 0 && <span className="text-[#6B6860]">/</span>}
                  <button
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`pb-0.5 transition ${
                      filter === f.id
                        ? "border-b-2 border-[#D9381E] font-bold text-[#181816]"
                        : "text-[#6B6860] hover:text-[#181816]"
                    }`}
                  >
                    {f.label}
                  </button>
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <p className="py-10 text-center font-serif text-xl italic text-[#6B6860]">
            No matching execution traces recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border-t border-b border-[#181816] text-left text-xs">
              <thead>
                <tr className="border-b border-[#181816] font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
                  <th className="py-3 pr-4 font-normal">Task Request</th>
                  <th className="py-3 pr-4 font-normal">Pathway</th>
                  <th className="py-3 pr-4 font-normal">Risk</th>
                  <th className="py-3 pr-4 text-right font-normal">Est / Actual</th>
                  <th className="py-3 pr-4 text-right font-normal">Cost Saved</th>
                  <th className="py-3 font-normal">Stamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#181816]/30">
                {filteredHistory.map((item) => {
                  const isSelected = item.task_id === selectedTaskId;
                  return (
                    <tr
                      key={item.task_id}
                      onClick={() => onSelectHistory(item)}
                      className={`cursor-pointer transition ${
                        isSelected ? "bg-[#EBE7DD]" : "hover:bg-[#181816]/5"
                      }`}
                    >
                      <td className="max-w-xs py-3 pr-4">
                        <div className="truncate font-medium text-[#181816]">
                          {item.task_description}
                        </div>
                        <div className="font-mono text-[10px] text-[#6B6860]">
                          {item.profile.task_category}
                          {item.image_filename ? ` · ${item.image_filename}` : ""}
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono text-[11px] text-[#181816]">
                        {item.plan.pathway_id}
                      </td>
                      <td className="py-3 pr-4 font-mono text-[11px] uppercase text-[#6B6860]">
                        {item.risk.risk_level}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-[11px]">
                        <span className="text-[#6B6860]">
                          {item.plan.estimated_total_latency_ms}
                        </span>{" "}
                        /{" "}
                        <span className="font-bold text-[#181816]">
                          {item.actual_total_latency_ms.toFixed(1)} MS
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-[11px] font-bold text-[#D9381E]">
                        -{item.plan.estimated_cost_savings_pct}%
                      </td>
                      <td className="py-3">
                        {item.plan.escalated_at_runtime ? (
                          <span className="inline-block border border-[#D9381E] bg-[#D9381E] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#F4F1EA]">
                            ESCALATED
                          </span>
                        ) : item.plan.escalation_blocked_by_budget ? (
                          <span className="inline-block border border-[#D9381E] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#D9381E]">
                            BLOCKED
                          </span>
                        ) : (
                          <span className="inline-block border border-[#181816] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#181816]">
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
