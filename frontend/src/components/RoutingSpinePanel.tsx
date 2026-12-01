import React, { useState } from "react";
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  GitBranch,
  ImageOff,
  Zap,
} from "lucide-react";
import type { TaskExecutionResponse } from "../types/a11yroute";

interface RoutingSpinePanelProps {
  result: TaskExecutionResponse | null;
  isSubmitting: boolean;
}

const COMPONENT_LABELS: Record<string, string> = {
  fast_heuristic_triage: "Fast Heuristic Triage",
  yolov8n_detector: "YOLOv8n Object Detector",
  paddleocr_reader: "PP-OCRv4 Text Reader",
  vlm_contextual_reasoner: "VLM Contextual Reasoner",
  safety_policy_verifier: "Safety Policy Verifier",
};

export const RoutingSpinePanel: React.FC<RoutingSpinePanelProps> = ({
  result,
  isSubmitting,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (isSubmitting) {
    return (
      <section
        aria-label="Executing vertical neural routing spine"
        className="ceramic-panel flex h-full flex-col justify-center space-y-3 rounded-2xl p-5"
      >
        <div className="flex items-center gap-2.5 border-b border-[#E2DFD7] pb-3">
          <div className="h-2.5 w-2.5 animate-ping rounded-full bg-[#E84A27]" />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#141413]">
            Evaluating Routing Spine...
          </span>
        </div>
        <div className="animate-shimmer h-16 rounded-xl border border-[#DCD8CE]" />
        <div className="animate-shimmer h-16 rounded-xl border border-[#DCD8CE]" />
        <div className="animate-shimmer h-16 rounded-xl border border-[#DCD8CE]" />
        <div className="animate-shimmer h-16 rounded-xl border border-[#DCD8CE]" />
      </section>
    );
  }

  if (!result) {
    return (
      <section className="ceramic-panel flex h-full flex-col items-center justify-center rounded-2xl p-8 text-center">
        <GitBranch className="mb-3 h-7 w-7 text-[#575550]" aria-hidden="true" />
        <h2 className="font-display text-sm font-bold text-[#141413]">
          02 · Vertical Neural Routing Spine
        </h2>
        <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#575550]">
          Run a scenario to inspect the stage-by-stage vertical execution spine,
          confidence gate transitions, and pruned components.
        </p>
      </section>
    );
  }

  const { plan, execution_stages } = result;
  const stageMap = new Map(execution_stages.map((s) => [s.component_id, s]));
  const blockedStage = execution_stages.find((s) => s.status === "blocked_by_budget");
  const prunedIds = plan.skipped_components.filter(
    (id) => !(blockedStage && blockedStage.component_id === id)
  );

  return (
    <section
      aria-labelledby="spine-heading"
      className="ceramic-panel animate-fade-slide-up flex h-full flex-col justify-between space-y-4 rounded-2xl p-5"
    >
      <div className="space-y-3">
        {/* Spine Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[#E2DFD7] pb-3">
          <div className="min-w-0">
            <h2
              id="spine-heading"
              className="font-display text-sm font-bold tracking-tight text-[#141413]"
            >
              02 · Vertical Neural Routing Spine
            </h2>
            <p className="truncate font-mono text-[11px] text-[#575550]">
              {plan.pathway_name} · {plan.pathway_id}
            </p>
          </div>
          <span className="recessed-well shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold text-[#141413]">
            {plan.nodes.length} STAGES
          </span>
        </div>

        {/* Vertical Connected Spine */}
        <div className="flex flex-col">
          {plan.nodes.map((node, idx) => {
            const stage = stageMap.get(node.component_id);
            const statusVal = stage?.status;
            const isEscalated =
              Boolean(node.triggered_by_escalation) ||
              statusVal === "escalated_executed";
            const isBlocked = statusVal === "blocked_by_budget";
            const isMissing = statusVal === "missing_input";
            const isExpanded = expandedId === node.component_id;

            const badge = isBlocked
              ? {
                  label: "BLOCKED",
                  cls: "bg-[#FFEDD5] text-[#E84A27] border-[#FED7AA]",
                  icon: Ban,
                }
              : isMissing
                ? {
                    label: "NO IMAGE",
                    cls: "bg-[#FFEDD5] text-[#E84A27] border-[#FED7AA]",
                    icon: ImageOff,
                  }
                : isEscalated
                  ? {
                      label: "ESCALATED",
                      cls: "bg-[#FFEDD5] text-[#E84A27] border-[#FED7AA]",
                      icon: Zap,
                    }
                  : {
                      label: "EXECUTED",
                      cls: "bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]",
                      icon: CheckCircle2,
                    };

            const BadgeIcon = badge.icon;

            return (
              <div key={node.component_id} className="flex flex-col">
                <div
                  className={`rounded-xl border transition-all ${
                    isEscalated
                      ? "border-[#E84A27] bg-[#FFEDD5]/30"
                      : isBlocked || isMissing
                        ? "border-[#FED7AA] bg-[#FFEDD5]/25"
                        : "border-[#E2DFD7] bg-[#FFFFFF] hover:border-[#141413]/40"
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedId((prev) =>
                        prev === node.component_id ? null : node.component_id
                      )
                    }
                    className="flex w-full items-start justify-between gap-2 p-3 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-semibold text-[#8A867E]">
                          0{node.step_index}
                        </span>
                        <span className="truncate text-xs font-semibold text-[#141413]">
                          {COMPONENT_LABELS[node.component_id] || node.component_name}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[10px] text-[#575550]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[#8A867E]" aria-hidden="true" />
                          est {node.expected_latency_ms}ms /{" "}
                          <strong className="text-[#141413]">
                            {stage ? `${stage.measured_ms}ms` : "—"}
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Cpu className="h-3 w-3 text-[#8A867E]" aria-hidden="true" />
                          {node.expected_cost_units.toFixed(1)} u
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${badge.cls}`}
                      >
                        <BadgeIcon className="h-3 w-3" aria-hidden="true" />
                        {badge.label}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5 text-[#8A867E]" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-[#8A867E]" aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-[#E2DFD7] bg-[#EFECE6]/70 px-3 py-2.5 text-xs">
                      <p className="text-[#141413]">
                        <span className="font-semibold">Rationale: </span>
                        {node.selection_reason}
                      </p>
                      {stage && (
                        <p className="mt-1 text-[#575550]">
                          <span className="font-semibold text-[#141413]">Trace: </span>
                          {stage.detail}
                        </p>
                      )}
                      {stage?.output && (
                        <pre className="mt-2 max-h-28 overflow-auto rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-2 font-mono text-[10px] text-[#141413]">
                          {JSON.stringify(stage.output, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>

                {/* Animated Vertical SVG Connector */}
                {(idx < plan.nodes.length - 1 || blockedStage) && (
                  <div className="flex items-center justify-center py-0.5">
                    <svg width="24" height="22" viewBox="0 0 24 22" aria-hidden="true">
                      <line
                        x1="12"
                        y1="0"
                        x2="12"
                        y2="16"
                        stroke={isEscalated ? "#E84A27" : "#15803D"}
                        strokeWidth="1.8"
                        className="animate-flow-dash"
                      />
                      <path
                        d="M8.5 14L12 19L15.5 14"
                        fill="none"
                        stroke={isEscalated ? "#E84A27" : "#15803D"}
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                )}
              </div>
            );
          })}

          {/* Budget-Blocked Runtime Escalation Node */}
          {blockedStage && (
            <div className="rounded-xl border border-[#E84A27] bg-[#FFEDD5]/45 p-3">
              <button
                type="button"
                aria-expanded={expandedId === "blocked_vlm"}
                onClick={() =>
                  setExpandedId((prev) =>
                    prev === "blocked_vlm" ? null : "blocked_vlm"
                  )
                }
                className="flex w-full items-start justify-between gap-2 text-left"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-semibold text-[#E84A27]">
                      GATE
                    </span>
                    <span className="text-xs font-semibold text-[#141413]">
                      VLM Contextual Reasoner
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-[#575550]">
                    {blockedStage.escalation_reason}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E84A27] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#E84A27]">
                  <Ban className="h-3 w-3" aria-hidden="true" />
                  BLOCKED
                </span>
              </button>
              {expandedId === "blocked_vlm" && (
                <p className="mt-2 border-t border-[#FED7AA] pt-2 text-xs text-[#141413]">
                  {plan.budget_block_reason}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Pruned Components Summary */}
      <div className="recessed-well rounded-xl p-3">
        <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8A867E]">
          Pruned Stages ({prunedIds.length})
        </div>
        {prunedIds.length === 0 ? (
          <p className="text-[11px] text-[#575550]">
            All pipeline stages were required for this task.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {prunedIds.map((id) => (
              <span
                key={id}
                className="inline-flex items-center gap-1 rounded-md border border-dashed border-[#8A867E] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[10px] text-[#575550]"
              >
                <span className="text-[#8A867E]">PRUNED</span>
                {COMPONENT_LABELS[id] || id}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
