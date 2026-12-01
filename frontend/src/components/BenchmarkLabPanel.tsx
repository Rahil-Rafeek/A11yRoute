import React from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  Play,
  ShieldCheck,
  Zap,
} from "lucide-react";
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
    <section
      aria-labelledby="benchmark-lab-heading"
      className="studio-card animate-fade-slide-up space-y-6 rounded-2xl border border-slate-800/90 p-6 shadow-2xl"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="benchmark-lab-heading" className="text-base font-semibold text-white">
                Benchmark Lab · Fixed Baseline vs. Adaptive Runtime
              </h2>
              <p className="text-xs text-slate-400">
                Live 8-scenario evaluation executing real YOLOv8n, PP-OCRv4 ONNX, and VLM
                contextual synthesis.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {report && (
            <>
              <a
                href={exportJsonUrl}
                download
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export JSON
              </a>
              <a
                href={exportCsvUrl}
                download
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export CSV
              </a>
            </>
          )}
          <button
            type="button"
            onClick={onRunBenchmark}
            disabled={isRunning}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.28)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isRunning ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            )}
            {isRunning ? "Benchmarking 8 Scenarios..." : "Run Live 8-Scenario Benchmark"}
          </button>
        </div>
      </div>

      {/* Real-time animated progress indicator */}
      {isRunning && (
        <div
          role="status"
          aria-live="polite"
          className="space-y-2 rounded-xl border border-cyan-500/40 bg-cyan-950/20 p-4"
        >
          <div className="flex items-center justify-between text-xs text-cyan-200">
            <span className="font-medium">
              Executing Fixed Baseline &amp; Adaptive Runtime across 8 scenarios...
            </span>
            <span className="font-mono text-[11px] text-cyan-300">LIVE INFERENCE</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="animate-shimmer h-full w-full rounded-full bg-gradient-to-r from-cyan-500 via-emerald-400 to-cyan-500" />
          </div>
        </div>
      )}

      {!report && !isRunning && (
        <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/60 p-10 text-center">
          <Activity className="mx-auto mb-2.5 h-7 w-7 text-cyan-400" aria-hidden="true" />
          <p className="text-sm font-semibold text-white">No benchmark run persisted yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
            Run the live 8-scenario suite to compare end-to-end latency, compute cost
            units, model invocations, and safety gate compliance.
          </p>
        </div>
      )}

      {report && agg && (
        <>
          {/* Executive KPI Hero Cards with Gradient Borders */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-gradient-to-br from-emerald-500/40 via-slate-800 to-slate-900 p-[1px]">
              <div className="h-full rounded-2xl bg-[#090E1B] p-4">
                <div className="text-[11px] font-medium text-slate-400">
                  Total Latency Saved
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-400">
                  {agg.avg_latency_savings_pct}%
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  {agg.adaptive_total_latency_ms.toFixed(0)} ms vs{" "}
                  {agg.fixed_total_latency_ms.toFixed(0)} ms
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-cyan-500/40 via-slate-800 to-slate-900 p-[1px]">
              <div className="h-full rounded-2xl bg-[#090E1B] p-4">
                <div className="text-[11px] font-medium text-slate-400">
                  Compute Cost Saved
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-cyan-300">
                  {agg.avg_cost_savings_pct}%
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  {agg.adaptive_total_cost_units.toFixed(1)} u vs{" "}
                  {agg.fixed_total_cost_units.toFixed(1)} u
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-sky-500/35 via-slate-800 to-slate-900 p-[1px]">
              <div className="h-full rounded-2xl bg-[#090E1B] p-4">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                  <span>ML Calls Avoided</span>
                  <Cpu className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-sky-300">
                  {agg.model_invocations_saved_pct}%
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  {agg.adaptive_total_model_invocations} vs{" "}
                  {agg.fixed_total_model_invocations} calls
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-amber-500/30 via-slate-800 to-slate-900 p-[1px]">
              <div className="h-full rounded-2xl bg-[#090E1B] p-4">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                  <span>Safety Gate Compliance</span>
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-white">
                  {agg.safety_gate_compliance_rate_pct}%
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  {agg.escalation_count} escalated · {agg.budget_blocked_count} blocked
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Grouped Charts */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Latency Comparison (ms)
                </h3>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <span className="h-2 w-2 rounded-sm bg-slate-600" /> Fixed
                  </span>
                  <span className="inline-flex items-center gap-1 text-cyan-300">
                    <span className="h-2 w-2 rounded-sm bg-cyan-400" /> Adaptive
                  </span>
                </div>
              </div>
              <div className="space-y-2.5" role="img" aria-label="Fixed vs Adaptive latency chart">
                {report.scenarios.map((s) => {
                  const fixedW = Math.max(4, (s.fixed_actual_latency_ms / maxLatency) * 100);
                  const adaptW = Math.max(
                    3,
                    (s.adaptive_actual_latency_ms / maxLatency) * 100
                  );
                  return (
                    <div key={s.scenario_id} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="truncate text-slate-300">{s.scenario_name}</span>
                        <span className="ml-2 shrink-0 font-mono text-[10px] text-cyan-300">
                          {s.adaptive_actual_latency_ms.toFixed(0)} /{" "}
                          {s.fixed_actual_latency_ms.toFixed(0)} ms
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-1.5 w-full rounded bg-slate-800">
                          <div
                            className="h-full rounded bg-slate-600 transition-all duration-500"
                            style={{ width: `${fixedW}%` }}
                          />
                        </div>
                        <div className="h-1.5 w-full rounded bg-slate-800">
                          <div
                            className="h-full rounded bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-500"
                            style={{ width: `${adaptW}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Compute Cost (Units)
                </h3>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <span className="h-2 w-2 rounded-sm bg-slate-600" /> Fixed
                  </span>
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <span className="h-2 w-2 rounded-sm bg-emerald-400" /> Adaptive
                  </span>
                </div>
              </div>
              <div className="space-y-2.5" role="img" aria-label="Fixed vs Adaptive cost chart">
                {report.scenarios.map((s) => {
                  const fixedW = Math.max(4, (s.fixed_cost_units / maxCost) * 100);
                  const adaptW = Math.max(3, (s.adaptive_cost_units / maxCost) * 100);
                  return (
                    <div key={s.scenario_id} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="truncate text-slate-300">{s.scenario_name}</span>
                        <span className="ml-2 shrink-0 font-mono text-[10px] text-emerald-300">
                          {s.adaptive_cost_units.toFixed(1)} / {s.fixed_cost_units.toFixed(1)} u
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-1.5 w-full rounded bg-slate-800">
                          <div
                            className="h-full rounded bg-slate-600 transition-all duration-500"
                            style={{ width: `${fixedW}%` }}
                          />
                        </div>
                        <div className="h-1.5 w-full rounded bg-slate-800">
                          <div
                            className="h-full rounded bg-emerald-400 transition-all duration-500"
                            style={{ width: `${adaptW}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4">
              <div>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Routing Pathway Mix
                </h3>
                <div className="space-y-3">
                  {Object.entries(groupCounts).map(([label, count]) => {
                    const pct = Math.round((count / agg.total_scenarios) * 100);
                    const barColor =
                      label === "Runtime Escalated"
                        ? "bg-amber-400"
                        : label === "Budget-Blocked"
                          ? "bg-rose-400"
                          : label === "Fast Path"
                            ? "bg-emerald-400"
                            : "bg-cyan-400";
                    return (
                      <div key={label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-200">{label}</span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {count}/{agg.total_scenarios} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 border-t border-slate-800 pt-3 font-mono text-[11px] text-slate-400">
                <div>run_id: {report.run_id}</div>
                <div>duration: {report.suite_duration_ms.toFixed(0)} ms</div>
              </div>
            </div>
          </div>

          {/* Per-Scenario Table */}
          <div className="overflow-x-auto rounded-2xl border border-slate-800/90 bg-slate-950/75">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/90 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3">Scenario</th>
                  <th className="px-4 py-3">Adaptive Pathway</th>
                  <th className="px-4 py-3 text-right">Fixed ms</th>
                  <th className="px-4 py-3 text-right">Adaptive ms</th>
                  <th className="px-4 py-3 text-right">Cost (Fixed → Adapt)</th>
                  <th className="px-4 py-3 text-right">ML Calls</th>
                  <th className="px-4 py-3">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {report.scenarios.map((s) => (
                  <tr key={s.scenario_id} className="transition hover:bg-slate-900/60">
                    <td className="px-4 py-3">
                      <div className="font-medium text-white">{s.scenario_name}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {s.scenario_id}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-cyan-300">
                      {s.adaptive_pathway_id}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-400">
                      {s.fixed_actual_latency_ms.toFixed(1)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-300">
                      {s.adaptive_actual_latency_ms.toFixed(1)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      <span className="text-slate-400">{s.fixed_cost_units.toFixed(1)}</span>{" "}
                      →{" "}
                      <span className="text-emerald-300">
                        {s.adaptive_cost_units.toFixed(1)}
                      </span>{" "}
                      <span className="text-[10px] text-emerald-400">
                        (-{s.cost_savings_pct}%)
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-200">
                      {s.adaptive_model_invocations}/{s.fixed_model_invocations}
                    </td>
                    <td className="px-4 py-3">
                      {s.escalated_at_runtime ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                          <Zap className="h-3 w-3" aria-hidden="true" />
                          escalated
                        </span>
                      ) : s.escalation_blocked_by_budget ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-rose-200">
                          budget_blocked
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          optimal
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
