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
        let bucket = "Targeted Local Path";
        if (s.escalation_blocked_by_budget) {
          bucket = "Blocked by Battery Saver";
        } else if (s.escalated_at_runtime) {
          bucket = "Smart Cloud Escalation";
        } else if (
          s.adaptive_pathway_id === "fast_object_detection" ||
          s.adaptive_pathway_id === "triage_only_fallback"
        ) {
          bucket = "Instant Local Safety";
        } else if (s.adaptive_pathway_id === "full_multimodal_safety_cascade") {
          bucket = "Full Safety Check";
        }
        acc[bucket] = (acc[bucket] || 0) + 1;
        return acc;
      }, {})
    : {};

  return (
    <section aria-labelledby="benchmark-lab-heading" className="divide-y-2 divide-[#FACC15]">
      <div className="flex flex-wrap items-end justify-between gap-4 bg-[#121215] p-6">
        <div>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FACC15]">
            Benchmark Proof · 8 Real-World Assistive Scenarios
          </span>
          <h2
            id="benchmark-lab-heading"
            className="mt-1 font-sans text-2xl font-bold tracking-[-0.02em] text-[#FAFAFA]"
          >
            Proof: Adaptive Routing vs. Always-Cloud AI
          </h2>
          <p className="mt-1 text-xs text-[#A1A1AA] md:text-sm">
            Side-by-side comparison measuring speed, battery cost, and safety verification across 8 realistic wearable camera scenes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {report && (
            <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-wider">
              <a
                href={exportJsonUrl}
                download
                className="text-[#FACC15] hover:underline"
              >
                Export JSON
              </a>
              <span className="text-[#A1A1AA]">/</span>
              <a
                href={exportCsvUrl}
                download
                className="text-[#FACC15] hover:underline"
              >
                Export CSV
              </a>
            </div>
          )}
          <button
            type="button"
            onClick={onRunBenchmark}
            disabled={isRunning}
            className="bg-[#FACC15] px-4 py-2.5 font-sans text-xs font-semibold uppercase tracking-wider text-black transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRunning ? "Running 8 Scenarios..." : "Run Live Benchmark"}
          </button>
        </div>
      </div>

      {isRunning && (
        <div
          role="status"
          aria-live="polite"
          className="bg-[#121215] px-6 py-3 font-mono text-xs uppercase tracking-wider text-[#FACC15]"
        >
          <span className="animate-pulse-line">
            Running Always-Cloud baseline vs. Adaptive A11yRoute across 8 test images...
          </span>
        </div>
      )}

      {!report && !isRunning && (
        <div className="p-12 text-center">
          <p className="font-sans text-lg font-semibold text-[#FAFAFA]">
            No Benchmark Results Yet
          </p>
          <p className="mt-1 text-xs text-[#A1A1AA]">
            Click &ldquo;Run Live Benchmark&rdquo; above to measure real latency, compute savings, and safety gate accuracy.
          </p>
        </div>
      )}

      {report && agg && (
        <>
          <div className="grid grid-cols-2 divide-x-2 divide-y-2 divide-[#FACC15] lg:grid-cols-4 lg:divide-y-0">
            <div className="bg-[#121215] p-5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Average Speedup Saved
              </div>
              <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[#FACC15]">
                {agg.avg_latency_savings_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                {agg.adaptive_total_latency_ms.toFixed(0)} ms vs{" "}
                {agg.fixed_total_latency_ms.toFixed(0)} ms Always-Cloud
              </div>
            </div>

            <div className="bg-[#121215] p-5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Battery &amp; Compute Saved
              </div>
              <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[#FACC15]">
                {agg.avg_cost_savings_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                {agg.adaptive_total_cost_units.toFixed(1)} vs{" "}
                {agg.fixed_total_cost_units.toFixed(1)} cost units
              </div>
            </div>

            <div className="bg-[#121215] p-5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Cloud Calls Avoided
              </div>
              <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[#FAFAFA]">
                {agg.model_invocations_saved_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                {agg.adaptive_total_model_invocations} vs{" "}
                {agg.fixed_total_model_invocations} model runs
              </div>
            </div>

            <div className="bg-[#121215] p-5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Safety Gate Accuracy
              </div>
              <div className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[#FAFAFA]">
                {agg.safety_gate_compliance_rate_pct}%
              </div>
              <div className="mt-1 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                <span className="text-[#EF4444]">{agg.escalation_count} escalated</span> ·{" "}
                {agg.budget_blocked_count} battery-blocked
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y-2 divide-[#FACC15] lg:grid-cols-3 lg:divide-x-2 lg:divide-y-0">
            <div className="p-6">
              <div className="mb-4 flex items-center justify-between border-b border-[#FACC15] pb-2 font-mono text-[11px] uppercase tracking-wider">
                <span className="text-[#FAFAFA]">Response Time (ms)</span>
                <span className="text-[#A1A1AA]">
                  <span className="text-[#A1A1AA]">■ ALWAYS-CLOUD</span> /{" "}
                  <span className="text-[#FACC15]">■ ADAPTIVE</span>
                </span>
              </div>
              <div className="space-y-3" role="img" aria-label="Always-Cloud vs Adaptive response time">
                {report.scenarios.map((s) => {
                  const fixedW = Math.max(4, (s.fixed_actual_latency_ms / maxLatency) * 100);
                  const adaptW = Math.max(
                    3,
                    (s.adaptive_actual_latency_ms / maxLatency) * 100
                  );
                  return (
                    <div key={s.scenario_id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate font-medium text-[#FAFAFA]">
                          {s.scenario_name}
                        </span>
                        <span className="ml-2 shrink-0 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                          <strong className="text-[#FACC15]">
                            {s.adaptive_actual_latency_ms.toFixed(0)}
                          </strong>{" "}
                          / {s.fixed_actual_latency_ms.toFixed(0)}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-1.5 w-full bg-[#121215]">
                          <div
                            className="h-full bg-[#A1A1AA]/60"
                            style={{ width: `${fixedW}%` }}
                          />
                        </div>
                        <div className="h-1.5 w-full bg-[#121215]">
                          <div
                            className={`h-full ${s.escalated_at_runtime ? "bg-[#EF4444]" : "bg-[#FACC15]"}`}
                            style={{ width: `${adaptW}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-6">
              <div className="mb-4 flex items-center justify-between border-b border-[#FACC15] pb-2 font-mono text-[11px] uppercase tracking-wider">
                <span className="text-[#FAFAFA]">Compute &amp; Battery Cost</span>
                <span className="text-[#A1A1AA]">
                  <span className="text-[#A1A1AA]">■ ALWAYS-CLOUD</span> /{" "}
                  <span className="text-[#FACC15]">■ ADAPTIVE</span>
                </span>
              </div>
              <div className="space-y-3" role="img" aria-label="Always-Cloud vs Adaptive compute cost">
                {report.scenarios.map((s) => {
                  const fixedW = Math.max(4, (s.fixed_cost_units / maxCost) * 100);
                  const adaptW = Math.max(3, (s.adaptive_cost_units / maxCost) * 100);
                  return (
                    <div key={s.scenario_id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate font-medium text-[#FAFAFA]">
                          {s.scenario_name}
                        </span>
                        <span className="ml-2 shrink-0 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                          <strong className="text-[#FACC15]">
                            {s.adaptive_cost_units.toFixed(1)}
                          </strong>{" "}
                          / {s.fixed_cost_units.toFixed(1)} u
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-1.5 w-full bg-[#121215]">
                          <div
                            className="h-full bg-[#A1A1AA]/60"
                            style={{ width: `${fixedW}%` }}
                          />
                        </div>
                        <div className="h-1.5 w-full bg-[#121215]">
                          <div
                            className={`h-full ${s.escalated_at_runtime ? "bg-[#EF4444]" : "bg-[#FACC15]"}`}
                            style={{ width: `${adaptW}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col justify-between p-6">
              <div>
                <div className="mb-4 border-b border-[#FACC15] pb-2 font-mono text-[11px] uppercase tracking-wider text-[#FAFAFA]">
                  How Frames Were Routed
                </div>
                <div className="space-y-3">
                  {Object.entries(groupCounts).map(([label, count]) => {
                    const pct = Math.round((count / agg.total_scenarios) * 100);
                    const isAlert =
                      label === "Smart Cloud Escalation" ||
                      label === "Blocked by Battery Saver";
                    return (
                      <div key={label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#FAFAFA]">{label}</span>
                          <span className="font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                            {count}/{agg.total_scenarios} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full bg-[#121215]">
                          <div
                            className={`h-full ${isAlert ? "bg-[#EF4444]" : "bg-[#FACC15]"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-6 border-t border-[#FACC15] pt-3 font-mono text-[11px] tabular-nums uppercase text-[#A1A1AA]">
                <div>RUN ID: {report.run_id}</div>
                <div>SUITE TIME: {report.suite_duration_ms.toFixed(0)} MS</div>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto p-6">
            <div className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FACC15]">
              Scenario Breakdown Table
            </div>
            <table className="w-full border-collapse border-y-2 border-[#FACC15] text-left text-xs">
              <thead>
                <tr className="border-b-2 border-[#FACC15] font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                  <th className="py-2.5 pr-4 font-normal">Scenario</th>
                  <th className="py-2.5 pr-4 font-normal">Chosen Route</th>
                  <th className="py-2.5 pr-4 text-right font-normal">Cloud MS</th>
                  <th className="py-2.5 pr-4 text-right font-normal">Adaptive MS</th>
                  <th className="py-2.5 pr-4 text-right font-normal">Battery Saved</th>
                  <th className="py-2.5 font-normal">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FACC15]/35">
                {report.scenarios.map((s) => (
                  <tr key={s.scenario_id} className="hover:bg-[#121215]">
                    <td className="py-3 pr-4">
                      <div className="font-medium text-[#FAFAFA]">{s.scenario_name}</div>
                      <div className="font-mono text-[10px] text-[#A1A1AA]">
                        {s.scenario_id}
                      </div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-[#FAFAFA]">
                      {s.adaptive_pathway_name}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-[#A1A1AA]">
                      {s.fixed_actual_latency_ms.toFixed(0)} ms
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-bold tabular-nums text-[#FACC15]">
                      {s.adaptive_actual_latency_ms.toFixed(0)} ms
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums text-[#FACC15]">
                      {s.cost_savings_pct}% saved
                    </td>
                    <td className="py-3">
                      {s.escalated_at_runtime ? (
                        <span className="inline-block bg-[#EF4444]/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#EF4444]">
                          Escalated to Cloud
                        </span>
                      ) : s.escalation_blocked_by_budget ? (
                        <span className="inline-block bg-[#EF4444]/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#EF4444]">
                          Battery Capped
                        </span>
                      ) : (
                        <span className="inline-block bg-zinc-900 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#FACC15]">
                          Fast Local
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
