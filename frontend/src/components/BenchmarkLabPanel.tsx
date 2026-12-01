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
      className="ceramic-panel animate-fade-slide-up space-y-6 rounded-2xl p-6"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2DFD7] pb-4">
        <div className="flex items-center gap-3">
          <div className="recessed-well flex h-9 w-9 items-center justify-center rounded-lg text-[#141413]">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="benchmark-lab-heading"
              className="font-display text-base font-bold tracking-tight text-[#141413]"
            >
              Benchmark Lab · Fixed Baseline vs. Adaptive Runtime
            </h2>
            <p className="text-xs text-[#575550]">
              8 reproducible assistive scenarios executed through real YOLOv8n, PP-OCRv4
              ONNX, and VLM synthesis.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {report && (
            <>
              <a
                href={exportJsonUrl}
                download
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD8CE] bg-[#EFECE6] px-3 py-2 font-mono text-xs font-medium text-[#141413] transition hover:border-[#141413] hover:bg-[#FFFFFF]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                JSON
              </a>
              <a
                href={exportCsvUrl}
                download
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD8CE] bg-[#EFECE6] px-3 py-2 font-mono text-xs font-medium text-[#141413] transition hover:border-[#141413] hover:bg-[#FFFFFF]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                CSV
              </a>
            </>
          )}
          <button
            type="button"
            onClick={onRunBenchmark}
            disabled={isRunning}
            className="inline-flex items-center gap-2 rounded-xl bg-[#141413] px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-[#FFFFFF] transition hover:bg-[#E84A27] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isRunning ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            )}
            {isRunning ? "Running 8 Scenarios..." : "Run Live Benchmark"}
          </button>
        </div>
      </div>

      {isRunning && (
        <div
          role="status"
          aria-live="polite"
          className="recessed-well space-y-2 rounded-xl p-4"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#141413]">
            <span>Executing Fixed Baseline &amp; Adaptive Engine across 8 scenarios...</span>
            <span className="font-mono text-[11px] text-[#E84A27]">RUNNING</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#DCD8CE]">
            <div className="animate-shimmer h-full w-full rounded-full" />
          </div>
        </div>
      )}

      {!report && !isRunning && (
        <div className="recessed-well rounded-2xl p-10 text-center">
          <Activity className="mx-auto mb-2.5 h-7 w-7 text-[#575550]" aria-hidden="true" />
          <p className="font-display text-sm font-bold text-[#141413]">
            No benchmark run persisted yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#575550]">
            Click <strong>Run Live Benchmark</strong> to measure real latency, compute
            cost units, model invocations, and safety gate compliance.
          </p>
        </div>
      )}

      {report && agg && (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E2DFD7] border-t-4 border-t-[#15803D] bg-[#FFFFFF] p-4 shadow-sm">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8A867E]">
                Latency Saved
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-[#15803D]">
                {agg.avg_latency_savings_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#575550]">
                {agg.adaptive_total_latency_ms.toFixed(0)} vs{" "}
                {agg.fixed_total_latency_ms.toFixed(0)} ms
              </div>
            </div>

            <div className="rounded-xl border border-[#E2DFD7] border-t-4 border-t-[#15803D] bg-[#FFFFFF] p-4 shadow-sm">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8A867E]">
                Compute Cost Saved
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-[#15803D]">
                {agg.avg_cost_savings_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#575550]">
                {agg.adaptive_total_cost_units.toFixed(1)} vs{" "}
                {agg.fixed_total_cost_units.toFixed(1)} u
              </div>
            </div>

            <div className="rounded-xl border border-[#E2DFD7] border-t-4 border-t-[#1D4ED8] bg-[#FFFFFF] p-4 shadow-sm">
              <div className="flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8A867E]">
                <span>ML Calls Avoided</span>
                <Cpu className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-[#1D4ED8]">
                {agg.model_invocations_saved_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#575550]">
                {agg.adaptive_total_model_invocations} vs{" "}
                {agg.fixed_total_model_invocations} invocations
              </div>
            </div>

            <div className="rounded-xl border border-[#E2DFD7] border-t-4 border-t-[#E84A27] bg-[#FFFFFF] p-4 shadow-sm">
              <div className="flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8A867E]">
                <span>Safety Compliance</span>
                <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-[#141413]">
                {agg.safety_gate_compliance_rate_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#575550]">
                {agg.escalation_count} escalated · {agg.budget_blocked_count} blocked
              </div>
            </div>
          </div>

          {/* Grouped Comparison Charts */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Latency Chart */}
            <div className="recessed-well rounded-xl p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#141413]">
                  Latency (ms)
                </h3>
                <div className="flex items-center gap-2 font-mono text-[10px]">
                  <span className="inline-flex items-center gap-1 text-[#575550]">
                    <span className="h-2 w-2 rounded-sm bg-[#141413]" /> Fixed
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#15803D]">
                    <span className="h-2 w-2 rounded-sm bg-[#15803D]" /> Adaptive
                  </span>
                </div>
              </div>
              <div className="space-y-2.5" role="img" aria-label="Fixed vs Adaptive latency">
                {report.scenarios.map((s) => {
                  const fixedW = Math.max(4, (s.fixed_actual_latency_ms / maxLatency) * 100);
                  const adaptW = Math.max(
                    3,
                    (s.adaptive_actual_latency_ms / maxLatency) * 100
                  );
                  return (
                    <div key={s.scenario_id} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="truncate font-medium text-[#141413]">
                          {s.scenario_name}
                        </span>
                        <span className="ml-2 shrink-0 font-mono text-[10px] text-[#575550]">
                          {s.adaptive_actual_latency_ms.toFixed(0)} /{" "}
                          {s.fixed_actual_latency_ms.toFixed(0)}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-1.5 w-full rounded bg-[#DCD8CE]">
                          <div
                            className="h-full rounded bg-[#141413] transition-all duration-500"
                            style={{ width: `${fixedW}%` }}
                          />
                        </div>
                        <div className="h-1.5 w-full rounded bg-[#DCD8CE]">
                          <div
                            className="h-full rounded bg-[#15803D] transition-all duration-500"
                            style={{ width: `${adaptW}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Cost Chart */}
            <div className="recessed-well rounded-xl p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#141413]">
                  Compute Cost (Units)
                </h3>
                <div className="flex items-center gap-2 font-mono text-[10px]">
                  <span className="inline-flex items-center gap-1 text-[#575550]">
                    <span className="h-2 w-2 rounded-sm bg-[#141413]" /> Fixed
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#E84A27]">
                    <span className="h-2 w-2 rounded-sm bg-[#E84A27]" /> Adaptive
                  </span>
                </div>
              </div>
              <div className="space-y-2.5" role="img" aria-label="Fixed vs Adaptive cost">
                {report.scenarios.map((s) => {
                  const fixedW = Math.max(4, (s.fixed_cost_units / maxCost) * 100);
                  const adaptW = Math.max(3, (s.adaptive_cost_units / maxCost) * 100);
                  return (
                    <div key={s.scenario_id} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="truncate font-medium text-[#141413]">
                          {s.scenario_name}
                        </span>
                        <span className="ml-2 shrink-0 font-mono text-[10px] text-[#575550]">
                          {s.adaptive_cost_units.toFixed(1)} / {s.fixed_cost_units.toFixed(1)} u
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-1.5 w-full rounded bg-[#DCD8CE]">
                          <div
                            className="h-full rounded bg-[#141413] transition-all duration-500"
                            style={{ width: `${fixedW}%` }}
                          />
                        </div>
                        <div className="h-1.5 w-full rounded bg-[#DCD8CE]">
                          <div
                            className="h-full rounded bg-[#E84A27] transition-all duration-500"
                            style={{ width: `${adaptW}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pathway Distribution */}
            <div className="recessed-well flex flex-col justify-between rounded-xl p-4">
              <div>
                <h3 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#141413]">
                  Pathway Distribution
                </h3>
                <div className="space-y-3">
                  {Object.entries(groupCounts).map(([label, count]) => {
                    const pct = Math.round((count / agg.total_scenarios) * 100);
                    const barColor =
                      label === "Runtime Escalated" || label === "Budget-Blocked"
                        ? "bg-[#E84A27]"
                        : label === "Fast Path"
                          ? "bg-[#15803D]"
                          : "bg-[#1D4ED8]";
                    return (
                      <div key={label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#141413]">{label}</span>
                          <span className="font-mono text-[11px] text-[#575550]">
                            {count}/{agg.total_scenarios} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#DCD8CE]">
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

              <div className="mt-4 border-t border-[#DCD8CE] pt-3 font-mono text-[11px] text-[#575550]">
                <div>run_id: {report.run_id}</div>
                <div>duration: {report.suite_duration_ms.toFixed(0)} ms</div>
              </div>
            </div>
          </div>

          {/* Per-Scenario Table */}
          <div className="overflow-x-auto rounded-xl border border-[#E2DFD7] bg-[#FFFFFF]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2DFD7] bg-[#EFECE6] font-mono text-[10px] uppercase tracking-wider text-[#575550]">
                  <th className="px-4 py-3">Scenario</th>
                  <th className="px-4 py-3">Adaptive Pathway</th>
                  <th className="px-4 py-3 text-right">Fixed ms</th>
                  <th className="px-4 py-3 text-right">Adaptive ms</th>
                  <th className="px-4 py-3 text-right">Cost (Fixed → Adapt)</th>
                  <th className="px-4 py-3 text-right">ML Calls</th>
                  <th className="px-4 py-3">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DFD7]">
                {report.scenarios.map((s) => (
                  <tr key={s.scenario_id} className="transition hover:bg-[#F6F5F0]">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#141413]">{s.scenario_name}</div>
                      <div className="font-mono text-[10px] text-[#8A867E]">
                        {s.scenario_id}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#1D4ED8]">
                      {s.adaptive_pathway_id}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#575550]">
                      {s.fixed_actual_latency_ms.toFixed(1)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#15803D]">
                      {s.adaptive_actual_latency_ms.toFixed(1)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      <span className="text-[#575550]">{s.fixed_cost_units.toFixed(1)}</span>{" "}
                      →{" "}
                      <span className="font-semibold text-[#141413]">
                        {s.adaptive_cost_units.toFixed(1)}
                      </span>{" "}
                      <span className="text-[10px] font-semibold text-[#15803D]">
                        (-{s.cost_savings_pct}%)
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#141413]">
                      {s.adaptive_model_invocations}/{s.fixed_model_invocations}
                    </td>
                    <td className="px-4 py-3">
                      {s.escalated_at_runtime ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#FED7AA] bg-[#FFEDD5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#E84A27]">
                          <Zap className="h-3 w-3" aria-hidden="true" />
                          ESCALATED
                        </span>
                      ) : s.escalation_blocked_by_budget ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#FED7AA] bg-[#FFEDD5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#E84A27]">
                          BLOCKED
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#15803D]">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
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
