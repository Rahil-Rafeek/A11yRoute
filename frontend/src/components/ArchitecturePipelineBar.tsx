import React from "react";
import type { TaskExecutionResponse } from "../types/a11yroute";

interface ArchitecturePipelineBarProps {
  result: TaskExecutionResponse | null;
  isSubmitting: boolean;
}

export const ArchitecturePipelineBar: React.FC<ArchitecturePipelineBarProps> = ({
  result,
  isSubmitting,
}) => {
  const escalated = Boolean(result?.plan.escalated_at_runtime);
  const blocked = Boolean(result?.plan.escalation_blocked_by_budget);
  const vlmPlanned = Boolean(
    result?.plan.nodes.some((n) => n.component_id === "vlm_contextual_reasoner")
  );

  const steps = [
    {
      id: "input",
      label: "Input",
      detail: result?.has_image ? "Visual Frame" : "Task Query",
      state: isSubmitting ? "active" : result ? "emerald" : "idle",
    },
    {
      id: "complexity",
      label: "Complexity Estimator",
      detail: result
        ? `${Math.round(result.profile.complexity_score * 100)}% (${result.profile.complexity_level})`
        : "Risk + Intent",
      state: isSubmitting ? "active" : result ? "emerald" : "idle",
    },
    {
      id: "graph",
      label: "Dynamic Graph",
      detail: result ? `${result.plan.nodes.length} Active Nodes` : "Path Planner",
      state: isSubmitting ? "active" : result ? "emerald" : "idle",
    },
    {
      id: "execution",
      label: "Model Execution",
      detail: result
        ? `${result.actual_total_latency_ms.toFixed(0)} ms`
        : "YOLOv8n / OCR",
      state: isSubmitting
        ? "active"
        : result?.ocr_output && !result?.vision_output
          ? "amber"
          : result
            ? "emerald"
            : "idle",
    },
    {
      id: "confidence",
      label: "Confidence Check",
      detail: result
        ? escalated || blocked
          ? "Uncertainty Flag"
          : "Threshold Passed"
        : "Gate Eval",
      state: isSubmitting
        ? "active"
        : escalated || blocked
          ? "coral"
          : result
            ? "amber"
            : "idle",
    },
    {
      id: "termination",
      label: "Escalation / Termination",
      detail: result
        ? blocked
          ? "Budget Capped"
          : escalated || vlmPlanned
            ? "Cloud VLM"
            : "Early Exit Saved"
        : "Output Ready",
      state: isSubmitting
        ? "active"
        : escalated || blocked
          ? "coral"
          : result
            ? "emerald"
            : "idle",
    },
  ] as const;

  const badgeClass = (state: string) => {
    switch (state) {
      case "active":
        return "border-emerald-400/60 bg-emerald-500/20 text-emerald-300 animate-node-glow";
      case "emerald":
        return "border-emerald-500/40 bg-emerald-500/10 text-emerald-300";
      case "amber":
        return "border-amber-500/40 bg-amber-500/10 text-amber-300";
      case "coral":
        return "border-rose-500/40 bg-rose-500/15 text-rose-300";
      default:
        return "border-white/[0.08] bg-[#11131A] text-slate-400";
    }
  };

  const connectorColor = (state: string) => {
    if (state === "coral") return "bg-rose-500/60";
    if (state === "amber") return "bg-amber-500/60";
    if (state === "emerald" || state === "active") return "bg-emerald-500/60";
    return "bg-white/10";
  };

  return (
    <div
      aria-label="SNH-AI-02 Adaptive Inference Architecture Flow"
      className="mb-6 rounded-2xl border border-white/[0.08] bg-[#11131A] p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Live Inference Architecture Flow
        </span>
        <span className="font-mono text-[11px] text-emerald-400">
          {isSubmitting
            ? "Executing dynamic graph..."
            : result
              ? `Pathway: ${result.plan.pathway_name}`
              : "Ready for inference"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:flex lg:items-center lg:gap-1.5">
        {steps.map((step, idx) => (
          <React.Fragment key={step.id}>
            <div
              className={`flex-1 rounded-xl border px-3 py-2.5 transition-all duration-300 ${badgeClass(
                step.state
              )}`}
            >
              <div className="font-sans text-xs font-semibold text-white">
                {step.label}
              </div>
              <div className="mt-0.5 truncate font-mono text-[10px]">
                {step.detail}
              </div>
            </div>

            {idx < steps.length - 1 && (
              <div
                aria-hidden="true"
                className="hidden items-center lg:flex"
              >
                <div className={`h-0.5 w-3 transition-colors duration-300 ${connectorColor(step.state)}`} />
                <span className="font-mono text-[11px] text-slate-400">→</span>
              </div>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
