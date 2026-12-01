import React from "react";
import type { BenchmarkRunReport } from "../types/a11yroute";

interface BenchmarkLabPanelProps {
  report: BenchmarkRunReport | null;
  isRunning: boolean;
  onRunBenchmark: () => Promise<void>;
  exportJsonUrl: string;
  exportCsvUrl: string;
}

export const BenchmarkLabPanel: React.FC<BenchmarkLabPanelProps> = ({
  report,
  isRunning,
  onRunBenchmark,
  exportJsonUrl,
  exportCsvUrl,
}) => {
  const agg = report?.aggregate;
  const maxLatency = report
    ? Math.max(
        1,
        ...report.scenarios.map((s) =>
          Math.max(s.fixed_actual_latency_ms, s.adaptive_actual_latency_ms)
        )
      )
    : 1;
  const maxCost = report
    ? Math.max(
        1,
        ...report.scenarios.map((s) =>
          Math.max(s.fixed_cost_units, s.adaptive_cost_units)
        )
      )
    : 1;

  const groupCounts = report
    ? report.scenarios.reduce<Record<string, number>>((acc, s) => {
        let bucket = "Targeted / Cascade";
        if (s.escalation_blocked_by_budget) {
          bucket = "Budget-Blocked";
        } else if (s.escalated_at_runtime) {
          bucket = "Runtime Escalated";
        } else if (
          s.adaptive_pathway_id === "fast_object_detection" ||
          s.adaptive_pathway_id === "triage_only_fallback"
        ) {
          bucket = "Fast Path";
        } else if (s.adaptive_pathway_id === "full_multimodal_safety_cascade") {
          bucket = "Full Safety Cascade";
        }
        acc[bucket] = (acc[bucket] || 0) + 1;
        return acc;
      }, {})
    : {};

  return (
    <section aria-labelledby="benchmark-lab-heading" className="divide-y divide-[#181816]">
      {/* Section Masthead */}
      <div className="flex flex-wrap items-end justify-between gap-4 p-6 sm:p-8">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
            SECTION 02 / EMPIRICAL EVALUATION
          </span>
          <h2
            id="benchmark-lab-heading"
            className="mt-1 font-serif text-4xl tracking-[-0.03em] text-[#181816]"
          >
            Fixed Baseline vs. Adaptive Benchmark
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#6B6860]">
            Eight reproducible assistive scenarios executed end-to-end across real
            YOLOv8n, PP-OCRv4 ONNX, and contextual synthesis adapters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {report && (
            <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.14em]">
              <a
                href={exportJsonUrl}
                download
                className="border-b border-[#181816] pb-0.5 text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
              >
                EXPORT JSON ↗
              </a>
              <span className="text-[#6B6860]">/</span>
              <a
                href={exportCsvUrl}
                download
                className="border-b border-[#181816] pb-0.5 text-[#181816] hover:border-[#D9381E] hover:text-[#D9381E]"
              >
                EXPORT CSV ↗
              </a>
            </div>
          )}
          <button
            type="button"
            onClick={onRunBenchmark}
            disabled={isRunning}
            className="border border-[#181816] bg-[#181816] px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#F4F1EA] transition hover:border-[#D9381E] hover:bg-[#D9381E] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRunning ? "EXECUTING 8 SCENARIOS..." : "RUN LIVE BENCHMARK →"}
          </button>
        </div>
      </div>

      {isRunning && (
        <div
          role="status"
          aria-live="polite"
          className="p-6 font-mono text-xs uppercase tracking-[0.14em] text-[#D9381E] sm:px-8"
        >
          <span className="animate-pulse-line">
            RUNNING FIXED ALL-STAGE BASELINE AND ADAPTIVE ENGINE ACROSS 8 SPECIMENS...
          </span>
        </div>
      )}

      {!report && !isRunning && (
        <div className="p-10 text-center sm:p-16">
          <p className="font-serif text-3xl italic text-[#181816]">
            No Benchmark Ledger Persisted
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs text-[#6B6860]">
            Trigger Run Live Benchmark to record real latency, compute units, ML
            invocations, and safety gate compliance.
          </p>
        </div>
      )}

      {report && agg && (
        <>
          {/* 4-Column Typographic KPI Strip */}
          <div className="grid grid-cols-2 divide-x divide-y divide-[#181816] lg:grid-cols-4 lg:divide-y-0">
            <div className="p-6 sm:p-8">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
                Latency Saved
              </div>
              <div className="mt-2 font-sans text-4xl font-semibold tracking-tight text-[#181816]">
                {agg.avg_latency_savings_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#6B6860]">
                {agg.adaptive_total_latency_ms.toFixed(0)} MS VS{" "}
                {agg.fixed_total_latency_ms.toFixed(0)} MS
              </div>
            </div>

            <div className="p-6 sm:p-8">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
                Compute Cost Saved
              </div>
              <div className="mt-2 font-sans text-4xl font-semibold tracking-tight text-[#D9381E]">
                {agg.avg_cost_savings_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#6B6860]">
                {agg.adaptive_total_cost_units.toFixed(1)} U VS{" "}
                {agg.fixed_total_cost_units.toFixed(1)} U
              </div>
            </div>

            <div className="p-6 sm:p-8">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
                Model Calls Avoided
              </div>
              <div className="mt-2 font-sans text-4xl font-semibold tracking-tight text-[#181816]">
                {agg.model_invocations_saved_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#6B6860]">
                {agg.adaptive_total_model_invocations} /{" "}
                {agg.fixed_total_model_invocations} INVOCATIONS
              </div>
            </div>

            <div className="p-6 sm:p-8">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
                Safety Compliance
              </div>
              <div className="mt-2 font-sans text-4xl font-semibold tracking-tight text-[#181816]">
                {agg.safety_gate_compliance_rate_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#6B6860]">
                {agg.escalation_count} ESCALATED · {agg.budget_blocked_count} BLOCKED
              </div>
            </div>
          </div>

          {/* Comparative Data Spread: #181816 Fixed vs #D9381E Adaptive */}
          <div className="grid grid-cols-1 divide-y divide-[#181816] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {/* Latency Bars */}
            <div className="p-6 sm:p-8">
              <div className="mb-4 flex items-center justify-between border-b border-[#181816] pb-2 font-mono text-[11px] uppercase tracking-[0.14em]">
                <span className="text-[#181816]">FIG. A — LATENCY (MS)</span>
                <span className="text-[#6B6860]">
                  <span className="text-[#181816]">■ FIXED</span> /{" "}
                  <span className="text-[#D9381E]">■ ADAPTIVE</span>
                </span>
              </div>
              <div className="space-y-3" role="img" aria-label="Fixed vs Adaptive latency bars">
                {report.scenarios.map((s) => {
                  const fixedW = Math.max(4, (s.fixed_actual_latency_ms / maxLatency) * 100);
                  const adaptW = Math.max(
                    3,
                    (s.adaptive_actual_latency_ms / maxLatency) * 100
                  );
                  return (
                    <div key={s.scenario_id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate font-medium text-[#181816]">
                          {s.scenario_name}
                        </span>
                        <span className="ml-2 shrink-0 font-mono text-[10px] text-[#6B6860]">
                          {s.adaptive_actual_latency_ms.toFixed(0)} /{" "}
                          {s.fixed_actual_latency_ms.toFixed(0)}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-1.5 w-full bg-[#181816]/15">
                          <div
                            className="h-full bg-[#181816]"
                            style={{ width: `${fixedW}%` }}
                          />
                        </div>
                        <div className="h-1.5 w-full bg-[#181816]/15">
                          <div
                            className="h-full bg-[#D9381E]"
                            style={{ width: `${adaptW}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Cost Bars */}
            <div className="p-6 sm:p-8">
              <div className="mb-4 flex items-center justify-between border-b border-[#181816] pb-2 font-mono text-[11px] uppercase tracking-[0.14em]">
                <span className="text-[#181816]">FIG. B — COST (UNITS)</span>
                <span className="text-[#6B6860]">
                  <span className="text-[#181816]">■ FIXED</span> /{" "}
                  <span className="text-[#D9381E]">■ ADAPTIVE</span>
                </span>
              </div>
              <div className="space-y-3" role="img" aria-label="Fixed vs Adaptive cost bars">
                {report.scenarios.map((s) => {
                  const fixedW = Math.max(4, (s.fixed_cost_units / maxCost) * 100);
                  const adaptW = Math.max(3, (s.adaptive_cost_units / maxCost) * 100);
                  return (
                    <div key={s.scenario_id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate font-medium text-[#181816]">
                          {s.scenario_name}
                        </span>
                        <span className="ml-2 shrink-0 font-mono text-[10px] text-[#6B6860]">
                          {s.adaptive_cost_units.toFixed(1)} / {s.fixed_cost_units.toFixed(1)} U
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-1.5 w-full bg-[#181816]/15">
                          <div
                            className="h-full bg-[#181816]"
                            style={{ width: `${fixedW}%` }}
                          />
                        </div>
                        <div className="h-1.5 w-full bg-[#181816]/15">
                          <div
                            className="h-full bg-[#D9381E]"
                            style={{ width: `${adaptW}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pathway Mix */}
            <div className="flex flex-col justify-between p-6 sm:p-8">
              <div>
                <div className="mb-4 border-b border-[#181816] pb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#181816]">
                  FIG. C — PATHWAY MIX
                </div>
                <div className="space-y-3.5">
                  {Object.entries(groupCounts).map(([label, count]) => {
                    const pct = Math.round((count / agg.total_scenarios) * 100);
                    const isAccent =
                      label === "Runtime Escalated" || label === "Budget-Blocked";
                    return (
                      <div key={label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#181816]">{label}</span>
                          <span className="font-mono text-[11px] text-[#6B6860]">
                            {count}/{agg.total_scenarios} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full bg-[#181816]/15">
                          <div
                            className={`h-full ${isAccent ? "bg-[#D9381E]" : "bg-[#181816]"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-6 border-t border-[#181816] pt-3 font-mono text-[11px] uppercase tracking-[0.1em] text-[#6B6860]">
                <div>RUN ID: {report.run_id}</div>
                <div>SUITE RUNTIME: {report.suite_duration_ms.toFixed(0)} MS</div>
              </div>
            </div>
          </div>

          {/* Full-Width 1px Hairline Ledger Table */}
          <div className="overflow-x-auto p-6 sm:p-8">
            <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
              TABLE 01 — SCENARIO TELEMETRY LEDGER
            </div>
            <table className="w-full border-collapse border-t border-b border-[#181816] text-left text-xs">
              <thead>
                <tr className="border-b border-[#181816] font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
                  <th className="py-3 pr-4 font-normal">Scenario</th>
                  <th className="py-3 pr-4 font-normal">Adaptive Pathway</th>
                  <th className="py-3 pr-4 text-right font-normal">Fixed MS</th>
                  <th className="py-3 pr-4 text-right font-normal">Adaptive MS</th>
                  <th className="py-3 pr-4 text-right font-normal">Cost (Fixed → Adapt)</th>
                  <th className="py-3 pr-4 text-right font-normal">ML Calls</th>
                  <th className="py-3 font-normal">Outcome Stamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#181816]/35">
                {report.scenarios.map((s) => (
                  <tr key={s.scenario_id} className="hover:bg-[#181816]/5">
                    <td className="py-3 pr-4">
                      <div className="font-medium text-[#181816]">{s.scenario_name}</div>
                      <div className="font-mono text-[10px] text-[#6B6860]">
                        {s.scenario_id}
                      </div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-[#181816]">
                      {s.adaptive_pathway_id}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-[#6B6860]">
                      {s.fixed_actual_latency_ms.toFixed(1)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-bold text-[#181816]">
                      {s.adaptive_actual_latency_ms.toFixed(1)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono">
                      <span className="text-[#6B6860]">{s.fixed_cost_units.toFixed(1)}</span>{" "}
                      →{" "}
                      <span className="font-bold text-[#181816]">
                        {s.adaptive_cost_units.toFixed(1)}
                      </span>{" "}
                      <span className="text-[#D9381E]">(-{s.cost_savings_pct}%)</span>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-[#181816]">
                      {s.adaptive_model_invocations}/{s.fixed_model_invocations}
                    </td>
                    <td className="py-3">
                      {s.escalated_at_runtime ? (
                        <span className="inline-block border border-[#D9381E] bg-[#D9381E] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#F4F1EA]">
                          ESCALATED
                        </span>
                      ) : s.escalation_blocked_by_budget ? (
                        <span className="inline-block border border-[#D9381E] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#D9381E]">
                          BLOCKED
                        </span>
                      ) : (
                        <span className="inline-block border border-[#181816] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#181816]">
                          OPTIMAL
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};
