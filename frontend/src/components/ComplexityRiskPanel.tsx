import React from "react";
import { AlertTriangle, Gauge, ShieldCheck } from "lucide-react";
import type { TaskExecutionResponse } from "../types/a11yroute";

interface ComplexityRiskPanelProps {
  result: TaskExecutionResponse | null;
}

const LEVEL_BADGES: Record<string, string> = {
  low: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  moderate: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  high: "border-orange-500/40 bg-orange-500/10 text-orange-300",
  critical: "border-rose-500/40 bg-rose-500/10 text-rose-300",
};

export const ComplexityRiskPanel: React.FC<ComplexityRiskPanelProps> = ({
  result,
}) => {
  if (!result) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
        <h2 className="text-base font-semibold text-white">
          Complexity &amp; Risk Indicators
        </h2>
        <p className="mt-2 text-xs text-slate-400">
          Submit a task to inspect rule-based complexity factors, safety risk weights,
          and required capabilities.
        </p>
      </section>
    );
  }

  const { profile, risk, budget } = result;
  const complexityPct = Math.round(profile.complexity_score * 100);
  const riskPct = Math.round(risk.risk_score * 100);

  return (
    <section
      aria-labelledby="profiler-heading"
      className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="profiler-heading" className="text-base font-semibold text-white">
            Complexity &amp; Risk Indicators
          </h2>
          <p className="text-xs text-slate-400">
            Transparent rule-based profiling — no fabricated AI confidence scores.
          </p>
        </div>
        <span className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 font-mono text-xs text-cyan-300">
          {profile.task_category}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Complexity Card */}
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Gauge className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              Complexity Score
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase ${
                LEVEL_BADGES[profile.complexity_level] || LEVEL_BADGES.moderate
              }`}
            >
              {profile.complexity_level} ({complexityPct}%)
            </span>
          </div>
          <div className="mb-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-cyan-500 transition-all"
              style={{ width: `${complexityPct}%` }}
            />
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300">
            {profile.factors.map((f) => (
              <li key={f.name} className="flex items-start justify-between gap-2">
                <span className="text-slate-400">{f.reason}</span>
                <span className="shrink-0 font-mono text-cyan-300">
                  +{f.delta.toFixed(2)}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Risk Card */}
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <AlertTriangle className="h-4 w-4 text-amber-400" aria-hidden="true" />
              Safety &amp; Uncertainty Risk
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase ${
                LEVEL_BADGES[risk.risk_level] || LEVEL_BADGES.moderate
              }`}
            >
              {risk.risk_level} ({riskPct}%)
            </span>
          </div>
          <div className="mb-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-amber-500 transition-all"
              style={{ width: `${riskPct}%` }}
            />
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300">
            {risk.factors.map((f) => (
              <li key={f.name} className="flex items-start justify-between gap-2">
                <span className="text-slate-400">{f.reason}</span>
                <span className="shrink-0 font-mono text-amber-300">
                  +{f.delta.toFixed(2)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-400">Required Capabilities:</span>
          {profile.required_capabilities.map((cap) => (
            <span
              key={cap}
              className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-200"
            >
              {cap}
            </span>
          ))}
        </div>
        <div className="inline-flex items-center gap-1.5 text-slate-300">
          <ShieldCheck
            className={`h-4 w-4 ${
              risk.requires_verification ? "text-amber-400" : "text-emerald-400"
            }`}
            aria-hidden="true"
          />
          <span>
            Budget: <strong className="text-white">{budget.tier}</strong> ({budget.max_latency_ms} ms /{" "}
            {budget.max_cost_units.toFixed(1)} cost)
          </span>
        </div>
      </div>
    </section>
  );
};

