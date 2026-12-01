import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Ban,
  Box,
  CheckCircle2,
  Clock,
  Cpu,
  FileText,
  GitBranch,
  ImageOff,
  Info,
  Layers,
  Scale,
  ShieldAlert,
  Sparkles,
  Square,
  Volume2,
  Zap,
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

const COMPONENT_DISPLAY_NAMES: Record<string, string> = {
  fast_heuristic_triage: "Fast Heuristic Triage",
  yolov8n_detector: "YOLOv8n Detector",
  paddleocr_reader: "PP-OCR Reader",
  vlm_contextual_reasoner: "VLM Contextual Reasoner",
  safety_policy_verifier: "Safety Policy Verifier",
};

function formatProviderBadge(
  providerMode?: string,
  blockedByBudget?: boolean
): { label: string; style: string } {
  if (blockedByBudget && !providerMode) {
    return {
      label: "Escalation Blocked (Budget Cap)",
      style: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    };
  }
  if (providerMode === "gemini_api") {
    return {
      label: "VLM API · Gemini",
      style: "border-indigo-400/50 bg-indigo-500/20 text-indigo-200",
    };
  }
  if (providerMode === "openrouter_api") {
    return {
      label: "VLM API · OpenRouter",
      style: "border-indigo-400/50 bg-indigo-500/20 text-indigo-200",
    };
  }
  if (providerMode === "local_evidence_synthesizer") {
    return {
      label: "Local Evidence Synthesizer",
      style: "border-amber-500/40 bg-amber-500/15 text-amber-200",
    };
  }
  return {
    label: "Fast-Path Perception Output",
    style: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
  };
}

export const ExecutionGraphPanel: React.FC<ExecutionGraphPanelProps> = ({
  result,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const speechSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => {
    return () => {
      if (speechSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [result?.task_id, speechSupported]);

  if (!result) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
        <h2 className="text-base font-semibold text-white">
          Selected Execution Pathway &amp; Assistive Output
        </h2>
        <p className="mt-2 text-xs text-slate-400">
          Submit a task above to inspect closed-loop pathway routing, runtime VLM
          escalation, fixed-vs-adaptive savings, and assistive guidance.
        </p>
      </section>
    );
  }

  const {
    plan,
    execution_stages,
    verification,
    orchestration_latency_ms,
    actual_total_latency_ms,
    has_image,
    image_filename,
    image_width,
    image_height,
    vision_output,
    ocr_output,
    vlm_output,
    assistive_response,
    safety_warnings = [],
    baseline_comparison,
  } = result;

  const stageMap = new Map(execution_stages.map((s) => [s.component_id, s]));
  const blockedStage = execution_stages.find((s) => s.status === "blocked_by_budget");
  const missingInputStages = execution_stages.filter(
    (s) => s.status === "missing_input"
  );
  const providerBadge = formatProviderBadge(
    vlm_output?.provider_mode,
    plan.escalation_blocked_by_budget
  );

  // Skipped stages excluding any blocked stage already displayed explicitly
  const prunedIds = plan.skipped_components.filter(
    (id) => !(blockedStage && blockedStage.component_id === id)
  );

  const handleToggleSpeech = () => {
    if (!speechSupported || !assistive_response) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const spokenText =
      safety_warnings.length > 0
        ? `${assistive_response} Warning: ${safety_warnings[0]}`
        : assistive_response;
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.rate = 1.0;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <section
      aria-labelledby="execution-graph-heading"
      className="space-y-5 rounded-xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg"
    >
      {/* Header + Estimated vs Actual Latency + Compute Cost */}
      <div className="flex flex-wrap items-start justify-between gap-3">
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
            {plan.escalated_at_runtime && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                <Zap className="h-3 w-3" aria-hidden="true" />
                escalated at runtime
              </span>
            )}
            {plan.escalation_blocked_by_budget && (
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-200">
                <Ban className="h-3 w-3" aria-hidden="true" />
                escalation blocked by budget
              </span>
            )}
            {has_image && image_filename && (
              <span className="rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-0.5 font-mono text-[11px] text-cyan-300">
                {image_filename}
                {image_width && image_height ? ` (${image_width}×${image_height})` : ""}
              </span>
            )}
          </div>
          <p className="mt-1 font-mono text-xs text-slate-400">
            pathway_id: {plan.pathway_id} · end-to-end request time:{" "}
            <span className="text-emerald-300">{orchestration_latency_ms} ms</span>
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 text-right">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5">
            <div className="text-[11px] text-slate-400">Estimated Latency</div>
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

          <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/20 px-3 py-1.5">
            <div className="text-[11px] text-cyan-300">Actual Measured</div>
            <div className="font-mono text-sm font-semibold text-cyan-200">
              {actual_total_latency_ms.toFixed(2)} ms
            </div>
            <div className="text-[10px] text-slate-400">
              {has_image ? "executed stages sum" : "orchestration stages"}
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

      {/* Prominent Assistive Wearable Output Card */}
      {assistive_response && (
        <div
          aria-label="Assistive wearable guidance output"
          className={`rounded-xl border p-4 ${
            plan.escalation_blocked_by_budget
              ? "border-rose-500/40 bg-rose-950/20"
              : plan.escalated_at_runtime
                ? "border-amber-500/40 bg-amber-950/15"
                : "border-cyan-500/40 bg-cyan-950/15"
          }`}
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Volume2 className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Assistive Wearable Output
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleSpeech}
                disabled={!speechSupported}
                aria-label={
                  isSpeaking
                    ? "Stop speaking assistive output"
                    : "Read aloud assistive wearable output"
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/50 bg-cyan-500/15 px-3 py-1 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSpeaking ? (
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isSpeaking ? "Stop Audio" : "Read Aloud (Web Speech)"}
              </button>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${providerBadge.style}`}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {providerBadge.label}
              </span>
              {vlm_output && (
                <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 font-mono text-[11px] text-slate-200">
                  confidence: {Math.round(vlm_output.confidence * 100)}%
                </span>
              )}
            </div>
          </div>

          <p className="text-sm font-medium leading-relaxed text-white">
            {assistive_response}
          </p>

          {vlm_output?.reasoning_summary && (
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              <span className="font-semibold text-slate-200">Reasoning: </span>
              {vlm_output.reasoning_summary}
            </p>
          )}

          {vlm_output?.evidence_sources && vlm_output.evidence_sources.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400">Evidence sources:</span>
              {vlm_output.evidence_sources.map((src) => (
                <span
                  key={src}
                  className="rounded border border-slate-700 bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] text-cyan-300"
                >
                  {src}
                </span>
              ))}
            </div>
          )}

          {safety_warnings.length > 0 && (
            <div className="mt-3 space-y-1 rounded-lg border border-amber-500/30 bg-amber-950/30 p-2.5">
              {safety_warnings.map((warn, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 text-xs text-amber-200"
                >
                  <ShieldAlert
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                    aria-hidden="true"
                  />
                  <span>{warn}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Interactive Execution Pathway DAG with 4 Visual Node States */}
      <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-slate-400">
          <span className="font-semibold">Execution DAG &amp; Runtime Escalation Trace</span>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Executed
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> Escalated at Runtime
            </span>
            <span className="inline-flex items-center gap-1 text-slate-400">
              <span className="h-2 w-2 rounded-full border border-dashed border-slate-500" />{" "}
              Skipped / Pruned
            </span>
            <span className="inline-flex items-center gap-1 text-rose-300">
              <span className="h-2 w-2 rounded-full bg-rose-400" /> Missing Input / Blocked
            </span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="flex min-w-max items-stretch gap-3">
            {plan.nodes.map((node, idx) => {
              const stage = stageMap.get(node.component_id);
              const stageStatus = stage?.status;
              const isEscalated =
                Boolean(node.triggered_by_escalation) ||
                stageStatus === "escalated_executed";
              const isMissingInput = stageStatus === "missing_input";
              const isBlocked = stageStatus === "blocked_by_budget";

              const cardStyle = isBlocked || isMissingInput
                ? "border-rose-500/50 bg-rose-950/20"
                : isEscalated
                  ? "border-amber-400/70 bg-amber-950/25 shadow-[0_0_15px_rgba(251,191,36,0.12)]"
                  : "border-emerald-500/45 bg-emerald-950/20";

              const badgeStyle = isBlocked
                ? "bg-rose-500/20 text-rose-200"
                : isMissingInput
                  ? "bg-rose-500/15 text-rose-300"
                  : isEscalated
                    ? "bg-amber-500/25 text-amber-200 animate-pulse"
                    : "bg-emerald-500/20 text-emerald-300";

              const badgeText = isBlocked
                ? "blocked_by_budget"
                : isMissingInput
                  ? "missing_input"
                  : isEscalated
                    ? "escalated at runtime"
                    : "executed";

              return (
                <React.Fragment key={node.component_id}>
                  <div
                    className={`flex w-64 flex-col justify-between rounded-lg border p-3 ${cardStyle}`}
                  >
                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] font-semibold uppercase text-slate-400">
                          Stage {node.step_index} · {node.component_type}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${badgeStyle}`}
                        >
                          {badgeText}
                        </span>
                      </div>
                      <h3 className="text-xs font-semibold text-white">
                        {node.component_name}
                      </h3>
                      <p className="mt-1 text-[11px] text-slate-300">
                        {node.role_in_plan}
                      </p>
                      {(node.escalation_reason || stage?.escalation_reason) && (
                        <p className="mt-2 rounded border border-amber-500/30 bg-amber-950/40 px-2 py-1 text-[10px] text-amber-200">
                          Trigger: {node.escalation_reason || stage?.escalation_reason}
                        </p>
                      )}
                    </div>

                    <div className="mt-3 border-t border-slate-800 pt-2">
                      <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          Est: {node.expected_latency_ms} ms
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Cpu className="h-3 w-3" aria-hidden="true" />
                          {node.expected_cost_units.toFixed(1)} u
                        </span>
                      </div>
                      {stage && (
                        <div className="mt-1.5 flex items-center gap-1 text-[10px] text-slate-300">
                          {isBlocked ? (
                            <Ban
                              className="h-3 w-3 shrink-0 text-rose-400"
                              aria-hidden="true"
                            />
                          ) : isMissingInput ? (
                            <ImageOff
                              className="h-3 w-3 shrink-0 text-rose-400"
                              aria-hidden="true"
                            />
                          ) : isEscalated ? (
                            <Zap
                              className="h-3 w-3 shrink-0 text-amber-400"
                              aria-hidden="true"
                            />
                          ) : stage.status === "executed" ? (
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
                            {stage.status === "executed" ||
                            stage.status === "escalated_executed"
                              ? `Actual: ${stage.measured_ms} ms`
                              : stage.status === "missing_input"
                                ? "Missing image input"
                                : "Blocked by budget"}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {idx < plan.nodes.length - 1 && (
                    <div className="flex flex-col items-center justify-center px-1 text-slate-500">
                      <ArrowRight className="h-5 w-5 text-cyan-400" aria-hidden="true" />
                      <span className="mt-1 max-w-[90px] text-center font-mono text-[9px] text-slate-400">
                        {plan.edges.find((e) => e.target === plan.nodes[idx + 1].component_id)
                          ?.condition || "next"}
                      </span>
                    </div>
                  )}
                </React.Fragment>
              );
            })}

            {/* Blocked Runtime Escalation Card (if budget blocked VLM) */}
            {blockedStage && (
              <>
                <div className="flex flex-col items-center justify-center px-1 text-rose-400">
                  <Ban className="h-4 w-4" aria-hidden="true" />
                  <span className="mt-1 font-mono text-[9px]">blocked</span>
                </div>
                <div className="flex w-64 flex-col justify-between rounded-lg border border-rose-500/60 bg-rose-950/25 p-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-semibold uppercase text-rose-300">
                        Escalation Gate · vlm
                      </span>
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-200">
                        blocked by budget
                      </span>
                    </div>
                    <h3 className="text-xs font-semibold text-white">
                      {blockedStage.component_name}
                    </h3>
                    <p className="mt-1 text-[11px] text-rose-200">
                      {blockedStage.escalation_reason}
                    </p>
                  </div>
                  <p className="mt-2 border-t border-rose-500/30 pt-2 text-[10px] text-rose-300">
                    {plan.budget_block_reason}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Skipped / Pruned Nodes Strip */}
        {prunedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
            <span className="text-[11px] font-medium text-slate-400">
              Skipped / Pruned to Save Compute:
            </span>
            {prunedIds.map((id) => (
              <div
                key={id}
                className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-slate-700 bg-slate-900/60 px-2.5 py-1 text-[11px] text-slate-400"
              >
                <span className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[9px] uppercase text-slate-500">
                  pruned
                </span>
                <span>{COMPONENT_DISPLAY_NAMES[id] || id}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Adaptive vs. Fixed Baseline Comparison Bar */}
      {baseline_comparison && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Adaptive Pipeline vs. Fixed All-Stage Baseline
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                Latency Saved: {baseline_comparison.latency_saved_vs_fixed_ms} ms (
                {baseline_comparison.latency_savings_pct}%)
              </span>
              <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-cyan-300">
                Cost Saved: {baseline_comparison.cost_units_saved.toFixed(1)} u (
                {baseline_comparison.cost_savings_pct}%)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-md border border-slate-800 bg-slate-900/60 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">
                  Fixed All-Stage Baseline ({baseline_comparison.fixed_pipeline_stages.length} stages)
                </span>
                <span className="font-mono text-slate-400">
                  {baseline_comparison.fixed_pipeline_latency_ms} ms ·{" "}
                  {baseline_comparison.fixed_pipeline_cost_units.toFixed(1)} u
                </span>
              </div>
              <div className="mt-2 h-2 w-full rounded-full bg-slate-700" />
              <p className="mt-2 font-mono text-[10px] text-slate-500">
                Runs all: {baseline_comparison.fixed_pipeline_stages.join(" → ")}
              </p>
            </div>

            <div className="rounded-md border border-cyan-500/30 bg-cyan-950/15 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-cyan-200">
                  A11yRoute Adaptive ({baseline_comparison.adaptive_executed_stages.length} executed,{" "}
                  {baseline_comparison.adaptive_skipped_stages.length} skipped)
                </span>
                <span className="font-mono text-cyan-300">
                  {baseline_comparison.adaptive_actual_latency_ms.toFixed(1)} ms actual ·{" "}
                  {baseline_comparison.adaptive_cost_units.toFixed(1)} u
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(
                        6,
                        Math.round(
                          (baseline_comparison.adaptive_cost_units /
                            baseline_comparison.fixed_pipeline_cost_units) *
                            100
                        )
                      )
                    )}%`,
                  }}
                />
              </div>
              <p className="mt-2 font-mono text-[10px] text-slate-400">
                {baseline_comparison.unnecessary_stages_avoided.length > 0
                  ? `Avoided: ${baseline_comparison.unnecessary_stages_avoided.join(", ")}`
                  : "All stages required by complexity/escalation"}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Real Vision & OCR Inference Outputs */}
      {(vision_output || ocr_output || missingInputStages.length > 0) && (
        <div className="space-y-3">
          {missingInputStages.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-xs text-slate-300">
              <ImageOff className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div>
                <span className="font-semibold text-white">Missing Image Input: </span>
                <span>
                  {missingInputStages.map((s) => s.component_name).join(", ")} reported{" "}
                  <code className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[11px] text-amber-300">
                    missing_input
                  </code>
                  . Attach or quick-load an image above to execute real local ML inference.
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {vision_output && (
              <div className="rounded-lg border border-emerald-500/30 bg-slate-950/80 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Box className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                      YOLOv8n Real Object Detections
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                      {vision_output.object_count} detected
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-cyan-300">
                      {vision_output.inference_ms} ms ({vision_output.device})
                    </span>
                  </div>
                </div>

                {vision_output.detections.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No COCO objects exceeded the confidence threshold in this frame.
                  </p>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {vision_output.detections.map((det, idx) => {
                      const pct = Math.round(det.confidence * 100);
                      return (
                        <div
                          key={`${det.label}-${idx}`}
                          className="rounded-md border border-slate-800 bg-slate-900/70 px-3 py-2"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold capitalize text-white">
                              {det.label}
                            </span>
                            <span className="font-mono text-emerald-300">{pct}%</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <p className="mt-1 font-mono text-[10px] text-slate-400">
                            bbox: [{det.bbox.join(", ")}]
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {ocr_output && (
              <div className="rounded-lg border border-cyan-500/30 bg-slate-950/80 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                      PP-OCR Real Extracted Text
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-cyan-300">
                      {ocr_output.line_count} line(s)
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-emerald-300">
                      {ocr_output.inference_ms} ms
                    </span>
                  </div>
                </div>

                {ocr_output.lines.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No legible text lines were detected in this image.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <pre className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-800 bg-slate-900/90 p-2.5 font-mono text-xs text-slate-100">
                      {ocr_output.full_text}
                    </pre>
                    <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                      {ocr_output.lines.map((line, idx) => (
                        <div
                          key={`${line.text}-${idx}`}
                          className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900/50 px-2.5 py-1.5 text-xs"
                        >
                          <span className="truncate text-slate-200">{line.text}</span>
                          <span className="shrink-0 font-mono text-[11px] text-cyan-300">
                            {Math.round(line.confidence * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Decision Rationale & Verification */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Layers className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            Routing &amp; Escalation Rationale
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-300">
            {plan.decision_rationale.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <AlertTriangle className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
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
