import React from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  GitBranch,
  Info,
  AlertCircle,
} from "lucide-react";
import type { TaskExecutionResponse } from "../types/a11yroute";

interface ExecutionGraphPanelProps {
  result: TaskExecutionResponse | null;
}

const BUDGET_STATUS_STYLES: Record<string, string> = {
  within_budget: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  constrained_fallback: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  over_budget_warning: "border-rose-500/40 bg-rose-500/10 text-rose-300",
};

export const ExecutionGraphPanel: React.FC<ExecutionGraphPanelProps> = ({
  result,
}) => {
  if (!result) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
        <h2 className="text-base font-semibold text-white">
          Selected Execution Pathway &amp; Graph
        </h2>
        <p className="mt-2 text-xs text-slate-400">
          The dynamically selected computational DAG, latency/cost savings vs. fixed
          baseline, and stage execution statuses will appear here.
        </p>
      </section>
    );
  }

  const { plan, execution_stages, verification, orchestration_latency_ms } = result;
  const stageMap = new Map(execution_stages.map((s) => [s.component_id, s]));

  return (
    <section
      aria-labelledby="execution-graph-heading"
      className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <GitBranch className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h2 id="execution-graph-heading" className="text-base font-semibold text-white">
              {plan.pathway_name}
            </h2>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                BUDGET_STATUS_STYLES[plan.budget_status] ||
                BUDGET_STATUS_STYLES.within_budget
              }`}
            >
              {plan.budget_status.replace(/_/g, " ")}
            </span>
          </div>
          <p className="mt-1 font-mono text-xs text-slate-400">
            pathway_id: {plan.pathway_id} · orchestration time:{" "}
            <span className="text-emerald-300">{orchestration_latency_ms} ms</span>
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 text-right">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5">
            <div className="text-[11px] text-slate-400">Est. Pipeline Latency</div>
            <div className="font-mono text-sm font-semibold text-white">
              {plan.estimated_total_latency_ms} ms{" "}
              <span className="text-xs text-emerald-400">
                (-{plan.estimated_latency_savings_pct}%)
              </span>
            </div>
            <div className="text-[10px] text-slate-500">
              vs fixed {plan.fixed_baseline_latency_ms} ms
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5">
            <div className="text-[11px] text-slate-400">Est. Compute Cost</div>
            <div className="font-mono text-sm font-semibold text-white">
              {plan.estimated_total_cost_units.toFixed(1)} u{" "}
              <span className="text-xs text-emerald-400">
                (-{plan.estimated_cost_savings_pct}%)
              </span>
            </div>
            <div className="text-[10px] text-slate-500">
              vs fixed {plan.fixed_baseline_cost_units.toFixed(1)} u
            </div>
          </div>
        </div>
      </div>

      {/* Visual Execution Pathway Graph */}
      <div className="mb-5 overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/80 p-4">
        <div className="flex min-w-max items-stretch gap-3">
          {plan.nodes.map((node, idx) => {
            const stage = stageMap.get(node.component_id);
            const isExecuted = node.availability_status === "executable";
            return (
              <React.Fragment key={node.component_id}>
                <div
                  className={`flex w-60 flex-col justify-between rounded-lg border p-3 ${
                    isExecuted
                      ? "border-emerald-500/40 bg-emerald-950/20"
                      : "border-cyan-500/40 bg-slate-900/90"
                  }`}
                >
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-semibold uppercase text-slate-400">
                        Stage {node.step_index} · {node.component_type}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          isExecuted
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-amber-500/20 text-amber-300"
                        }`}
                      >
                        {isExecuted ? "executable" : "configured (day 2-3)"}
                      </span>
                    </div>
                    <h3 className="text-xs font-semibold text-white">
                      {node.component_name}
                    </h3>
                    <p className="mt-1 text-[11px] text-slate-300">
                      {node.role_in_plan}
                    </p>
                  </div>

                  <div className="mt-3 border-t border-slate-800 pt-2">
                    <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {node.expected_latency_ms} ms
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Cpu className="h-3 w-3" aria-hidden="true" />
                        {node.expected_cost_units.toFixed(1)} cost
                      </span>
                    </div>
                    {stage && (
                      <div className="mt-1.5 flex items-center gap-1 text-[10px] text-slate-400">
                        {stage.status === "executed" ? (
                          <CheckCircle2
                            className="h-3 w-3 shrink-0 text-emerald-400"
                            aria-hidden="true"
                          />
                        ) : (
                          <Info
                            className="h-3 w-3 shrink-0 text-amber-400"
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate" title={stage.detail}>
                          {stage.status === "executed"
                            ? `Executed in ${stage.measured_ms} ms`
                            : "Planned (adapter pending)"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {idx < plan.nodes.length - 1 && (
                  <div className="flex flex-col items-center justify-center px-1 text-slate-500">
                    <ArrowRight className="h-5 w-5 text-cyan-400" aria-hidden="true" />
                    <span className="mt-1 max-w-[80px] text-center font-mono text-[9px] text-slate-400">
                      {plan.edges.find((e) => e.target === plan.nodes[idx + 1].component_id)
                        ?.condition || "next"}
                    </span>
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Decision Rationale & Verification */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            Routing Decision Rationale
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-300">
            {plan.decision_rationale.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          {plan.skipped_components.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-800 pt-2 text-[11px]">
              <span className="text-slate-400">Skipped to save compute:</span>
              {plan.skipped_components.map((id) => (
                <span
                  key={id}
                  className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-slate-400 line-through"
                >
                  {id}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Deterministic Plan Verification
            </h3>
            <span
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                verification.plan_valid && verification.safety_gate_satisfied
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-amber-500/15 text-amber-300"
              }`}
            >
              {verification.plan_valid && verification.safety_gate_satisfied ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {verification.capability_coverage_complete
                ? "Full Capability Coverage"
                : "Partial Coverage (Budget Cap)"}
            </span>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300">
            {verification.notes.map((note, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};

