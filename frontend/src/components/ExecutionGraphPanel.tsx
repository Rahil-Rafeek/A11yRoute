import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Ban,
  Box,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  FileText,
  GitBranch,
  ImageOff,
  Layers,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import type { PlanNode, StageExecutionResult, TaskExecutionResponse } from "../types/a11yroute";
import { RadialGauge } from "./RadialGauge";

interface ExecutionGraphPanelProps {
  result: TaskExecutionResponse | null;
  isSubmitting: boolean;
  onSpeechStateChange?: (speaking: boolean) => void;
}

const COMPONENT_DISPLAY_NAMES: Record<string, string> = {
  fast_heuristic_triage: "Fast Heuristic Triage",
  yolov8n_detector: "YOLOv8n Detector",
  paddleocr_reader: "PP-OCRv4 Reader",
  vlm_contextual_reasoner: "VLM Contextual Reasoner",
  safety_policy_verifier: "Safety Policy Verifier",
};

function formatProviderBadge(
  providerMode?: string,
  blockedByBudget?: boolean
): { label: string; style: string } {
  if (blockedByBudget && !providerMode) {
    return {
      label: "Budget-Blocked Safety Abstention",
      style: "border-rose-500/40 bg-rose-500/15 text-rose-200",
    };
  }
  if (providerMode === "gemini_api") {
    return {
      label: "VLM API · Gemini",
      style: "border-cyan-400/50 bg-cyan-500/20 text-cyan-100",
    };
  }
  if (providerMode === "openrouter_api") {
    return {
      label: "VLM API · OpenRouter",
      style: "border-cyan-400/50 bg-cyan-500/20 text-cyan-100",
    };
  }
  if (providerMode === "local_evidence_synthesizer") {
    return {
      label: "Local Evidence Synthesizer",
      style: "border-amber-400/50 bg-amber-500/15 text-amber-200",
    };
  }
  return {
    label: "Fast-Path Perception",
    style: "border-emerald-400/50 bg-emerald-500/15 text-emerald-200",
  };
}

export const ExecutionGraphPanel: React.FC<ExecutionGraphPanelProps> = ({
  result,
  isSubmitting,
  onSpeechStateChange,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const speechSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => {
    setSelectedStageId(null);
    return () => {
      if (speechSupported) window.speechSynthesis.cancel();
      setIsSpeaking(false);
      onSpeechStateChange?.(false);
    };
  }, [result?.task_id, speechSupported, onSpeechStateChange]);

  if (isSubmitting) {
    return (
      <section
        aria-label="Running neural orchestration pipeline"
        className="studio-card flex h-full flex-col justify-center space-y-4 rounded-2xl border border-cyan-500/30 p-6 shadow-2xl"
      >
        <div className="flex items-center gap-3">
          <div className="h-3 w-3 animate-ping rounded-full bg-cyan-400" />
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-cyan-300">
            Running Adaptive Neural Pipeline &amp; Confidence Gate...
          </p>
        </div>
        <div className="animate-shimmer h-32 rounded-xl border border-slate-800" />
        <div className="grid grid-cols-3 gap-3">
          <div className="animate-shimmer h-24 rounded-xl border border-slate-800" />
          <div className="animate-shimmer h-24 rounded-xl border border-slate-800" />
          <div className="animate-shimmer h-24 rounded-xl border border-slate-800" />
        </div>
        <div className="animate-shimmer h-14 rounded-xl border border-slate-800" />
      </section>
    );
  }

  if (!result) {
    return (
      <section className="studio-card flex h-full flex-col items-center justify-center rounded-2xl border border-slate-800/90 p-10 text-center shadow-2xl">
        <GitBranch className="mb-3 h-8 w-8 text-cyan-400" aria-hidden="true" />
        <h2 className="text-base font-semibold text-white">
          Neural Execution Studio Ready
        </h2>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
          Select a Quick Scenario or drop an image on the left console to inspect live
          YOLOv8n / PP-OCR inference, closed-loop runtime escalation, and fixed-baseline
          compute savings.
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
    vision_output,
    ocr_output,
    vlm_output,
    assistive_response,
    safety_warnings = [],
    baseline_comparison,
  } = result;

  const stageMap = new Map(execution_stages.map((s) => [s.component_id, s]));
  const blockedStage = execution_stages.find((s) => s.status === "blocked_by_budget");
  const prunedIds = plan.skipped_components.filter(
    (id) => !(blockedStage && blockedStage.component_id === id)
  );
  const providerBadge = formatProviderBadge(
    vlm_output?.provider_mode,
    plan.escalation_blocked_by_budget
  );

  // Derive top confidence score for Hero Card gauge
  const perceptionConfidence = vlm_output
    ? Math.round(vlm_output.confidence * 100)
    : vision_output && vision_output.detections.length > 0
      ? Math.round(Math.max(...vision_output.detections.map((d) => d.confidence)) * 100)
      : ocr_output && ocr_output.avg_confidence
        ? Math.round(ocr_output.avg_confidence * 100)
        : null;

  const heroAmbientBorder = plan.escalation_blocked_by_budget
    ? "border-rose-500/50 shadow-[0_0_30px_rgba(244,63,94,0.12)]"
    : plan.escalated_at_runtime
      ? "border-amber-400/50 shadow-[0_0_30px_rgba(245,158,11,0.12)]"
      : "border-emerald-500/45 shadow-[0_0_30px_rgba(16,185,129,0.10)]";

  const handleToggleSpeech = () => {
    if (!speechSupported || !assistive_response) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      onSpeechStateChange?.(false);
      return;
    }
    window.speechSynthesis.cancel();
    const spokenText =
      safety_warnings.length > 0
        ? `${assistive_response} Warning: ${safety_warnings[0]}`
        : assistive_response;
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.rate = 1.0;
    utterance.onend = () => {
      setIsSpeaking(false);
      onSpeechStateChange?.(false);
    };
    utterance.onerror = () => {
      setIsSpeaking(false);
      onSpeechStateChange?.(false);
    };
    setIsSpeaking(true);
    onSpeechStateChange?.(true);
    window.speechSynthesis.speak(utterance);
  };

  // Build unified visual node list (active nodes + optional blocked node + pruned nodes)
  const selectedNode: PlanNode | undefined = plan.nodes.find(
    (n) => n.component_id === selectedStageId
  );
  const selectedStage: StageExecutionResult | undefined = selectedStageId
    ? stageMap.get(selectedStageId)
    : undefined;
  const isSelectedPruned = Boolean(
    selectedStageId && prunedIds.includes(selectedStageId)
  );

  return (
    <section
      aria-labelledby="studio-pipeline-heading"
      className="studio-card animate-fade-slide-up flex h-full flex-col justify-between space-y-4 rounded-2xl border border-slate-800/90 p-5 shadow-2xl"
    >
      {/* Top Bar: Pathway Title & Estimated vs Actual Strip */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <GitBranch className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h2 id="studio-pipeline-heading" className="text-sm font-semibold text-white">
              {plan.pathway_name}
            </h2>
            {plan.escalated_at_runtime && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-200">
                <Zap className="h-3 w-3" aria-hidden="true" />
                Runtime Escalated
              </span>
            )}
            {plan.escalation_blocked_by_budget && (
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-rose-200">
                <Ban className="h-3 w-3" aria-hidden="true" />
                Budget Blocked
              </span>
            )}
          </div>
          <p className="mt-0.5 font-mono text-[11px] text-slate-400">
            {plan.pathway_id}
            {has_image && image_filename ? ` · ${image_filename}` : ""} · total request{" "}
            <span className="text-cyan-300">{orchestration_latency_ms} ms</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-right">
            <div className="text-[10px] text-slate-400">Est. / Actual</div>
            <div className="font-semibold text-white">
              {plan.estimated_total_latency_ms} ms{" "}
              <span className="text-slate-500">/</span>{" "}
              <span className="text-cyan-300">{actual_total_latency_ms.toFixed(1)} ms</span>
            </div>
          </div>
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-3 py-1.5 text-right">
            <div className="text-[10px] text-emerald-300">Safety Gate</div>
            <div className="inline-flex items-center gap-1 font-semibold text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {verification.safety_gate_satisfied ? "Verified" : "Warning"}
            </div>
          </div>
        </div>
      </div>

      {/* Hero Assistive Wearable Output Card */}
      {assistive_response && (
        <div
          aria-label="Assistive wearable guidance output"
          className={`rounded-2xl border bg-slate-950/75 p-4 backdrop-blur-xl transition-all ${heroAmbientBorder}`}
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${providerBadge.style}`}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {providerBadge.label}
              </span>
              {vlm_output?.evidence_sources?.map((src) => (
                <span
                  key={src}
                  className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                >
                  {src}
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={handleToggleSpeech}
              disabled={!speechSupported}
              aria-label={
                isSpeaking ? "Stop reading aloud" : "Read assistive guidance aloud"
              }
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                isSpeaking
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                  : "border-cyan-400/50 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25"
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {isSpeaking ? (
                <>
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span className="flex h-3 items-end gap-0.5" aria-hidden="true">
                    <span className="animate-voice-bar h-3 w-0.5 rounded bg-emerald-300" />
                    <span
                      className="animate-voice-bar h-3 w-0.5 rounded bg-emerald-300"
                      style={{ animationDelay: "0.15s" }}
                    />
                    <span
                      className="animate-voice-bar h-3 w-0.5 rounded bg-emerald-300"
                      style={{ animationDelay: "0.3s" }}
                    />
                  </span>
                  Stop Voice
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Read Aloud
                </>
              )}
            </button>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <p className="text-base font-medium leading-relaxed text-white">
                {assistive_response}
              </p>
              {vlm_output?.reasoning_summary && (
                <p className="text-xs leading-relaxed text-slate-400">
                  {vlm_output.reasoning_summary}
                </p>
              )}
            </div>

            {perceptionConfidence !== null && (
              <div className="shrink-0 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2">
                <RadialGauge
                  value={perceptionConfidence}
                  label="Confidence"
                  tone={
                    perceptionConfidence >= 75
                      ? "emerald"
                      : perceptionConfidence >= 50
                        ? "amber"
                        : "rose"
                  }
                  size={56}
                />
              </div>
            )}
          </div>

          {safety_warnings.length > 0 && (
            <div className="mt-3 space-y-1 rounded-xl border border-amber-500/35 bg-amber-950/30 px-3 py-2">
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

      {/* Interactive Animated Pipeline Flow (Non-Clipping Responsive Layout) */}
      <div className="space-y-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-slate-400">
          <span className="font-semibold">
            Interactive Pipeline Flow (Click any node to inspect)
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Executed
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> Escalated
            </span>
            <span className="inline-flex items-center gap-1 text-slate-400">
              <span className="h-2 w-2 rounded-full border border-dashed border-slate-500" />{" "}
              Pruned
            </span>
            <span className="inline-flex items-center gap-1 text-rose-300">
              <span className="h-2 w-2 rounded-full bg-rose-400" /> Missing / Blocked
            </span>
          </div>
        </div>

        {/* Non-clipping wrapping flow */}
        <div className="flex flex-wrap items-center gap-2">
          {plan.nodes.map((node, idx) => {
            const stage = stageMap.get(node.component_id);
            const statusVal = stage?.status;
            const isEscalated =
              Boolean(node.triggered_by_escalation) ||
              statusVal === "escalated_executed";
            const isMissing = statusVal === "missing_input";
            const isBlocked = statusVal === "blocked_by_budget";
            const isSelected = selectedStageId === node.component_id;

            const borderClass = isSelected
              ? "ring-2 ring-cyan-400 border-cyan-400"
              : isBlocked || isMissing
                ? "border-rose-500/50 bg-rose-950/20"
                : isEscalated
                  ? "border-amber-400/70 bg-amber-950/25 shadow-[0_0_16px_rgba(245,158,11,0.16)]"
                  : "border-emerald-500/45 bg-emerald-950/15 hover:border-emerald-400/70";

            const statusBadge = isBlocked
              ? { label: "Blocked", cls: "bg-rose-500/20 text-rose-200" }
              : isMissing
                ? { label: "No Image", cls: "bg-rose-500/20 text-rose-200" }
                : isEscalated
                  ? { label: "Escalated", cls: "bg-amber-500/25 text-amber-200 animate-pulse" }
                  : { label: "Executed", cls: "bg-emerald-500/20 text-emerald-300" };

            return (
              <React.Fragment key={node.component_id}>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedStageId((prev) =>
                      prev === node.component_id ? null : node.component_id
                    )
                  }
                  className={`group flex min-w-[160px] flex-1 basis-[175px] flex-col justify-between rounded-xl border p-3 text-left transition-all hover:-translate-y-0.5 ${borderClass}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] text-slate-400">
                      0{node.step_index} · {node.component_type}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusBadge.cls}`}
                    >
                      {statusBadge.label}
                    </span>
                  </div>

                  <div className="mt-1.5 text-xs font-semibold text-white">
                    {COMPONENT_DISPLAY_NAMES[node.component_id] || node.component_name}
                  </div>

                  <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                      {stage && (statusVal === "executed" || statusVal === "escalated_executed")
                        ? `${stage.measured_ms} ms`
                        : `est ${node.expected_latency_ms} ms`}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-slate-300">
                      {node.expected_cost_units.toFixed(1)} u
                      <ChevronRight
                        className="h-3 w-3 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-cyan-300"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                </button>

                {idx < plan.nodes.length - 1 && (
                  <svg
                    width="24"
                    height="16"
                    viewBox="0 0 24 16"
                    className="hidden shrink-0 sm:block"
                    aria-hidden="true"
                  >
                    <line
                      x1="0"
                      y1="8"
                      x2="18"
                      y2="8"
                      stroke="#22D3EE"
                      strokeWidth="2"
                      className="animate-flow-dash"
                    />
                    <path d="M16 4L22 8L16 12" fill="none" stroke="#22D3EE" strokeWidth="2" />
                  </svg>
                )}
              </React.Fragment>
            );
          })}

          {blockedStage && (
            <button
              type="button"
              onClick={() =>
                setSelectedStageId((prev) =>
                  prev === blockedStage.component_id ? null : blockedStage.component_id
                )
              }
              className={`flex min-w-[160px] flex-1 basis-[175px] flex-col justify-between rounded-xl border border-rose-500/55 bg-rose-950/25 p-3 text-left transition ${
                selectedStageId === blockedStage.component_id ? "ring-2 ring-rose-400" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[10px] text-rose-300">GATE · vlm</span>
                <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-200">
                  Blocked
                </span>
              </div>
              <div className="mt-1.5 text-xs font-semibold text-white">
                {COMPONENT_DISPLAY_NAMES[blockedStage.component_id] ||
                  blockedStage.component_name}
              </div>
              <div className="mt-2 font-mono text-[10px] text-rose-300">
                Strict budget cap
              </div>
            </button>
          )}
        </div>

        {/* Pruned / Skipped Nodes */}
        {prunedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Pruned to Save Compute:
            </span>
            {prunedIds.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setSelectedStageId((prev) => (prev === id ? null : id))}
                className={`inline-flex items-center gap-1.5 rounded-lg border border-dashed px-2.5 py-1 text-[11px] transition ${
                  selectedStageId === id
                    ? "border-cyan-400 bg-slate-900 text-cyan-200"
                    : "border-slate-700 bg-slate-900/50 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                }`}
              >
                <span className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[9px] uppercase">
                  pruned
                </span>
                {COMPONENT_DISPLAY_NAMES[id] || id}
              </button>
            ))}
          </div>
        )}

        {/* Click-to-Inspect Stage Detail Drawer */}
        {selectedStageId && (
          <div className="animate-fade-slide-up rounded-xl border border-cyan-500/40 bg-slate-900/90 p-3.5 text-xs">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                <span className="font-semibold text-white">
                  {COMPONENT_DISPLAY_NAMES[selectedStageId] || selectedStageId}
                </span>
                <span className="font-mono text-[10px] text-cyan-300">
                  {selectedStageId}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStageId(null)}
                aria-label="Close stage inspector"
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {isSelectedPruned ? (
              <p className="text-slate-300">
                Pruned before execution because the profiled capabilities or compute budget
                did not require this stage, avoiding unnecessary latency and power cost.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedNode && (
                  <p className="text-slate-300">
                    <span className="font-semibold text-slate-200">Selection: </span>
                    {selectedNode.selection_reason}
                  </p>
                )}
                {selectedStage && (
                  <p className="text-slate-300">
                    <span className="font-semibold text-slate-200">Execution: </span>
                    {selectedStage.detail}
                  </p>
                )}
                <div className="flex flex-wrap gap-3 font-mono text-[11px] text-slate-400">
                  {selectedNode && <span>Est: {selectedNode.expected_latency_ms} ms</span>}
                  {selectedStage && <span>Actual: {selectedStage.measured_ms} ms</span>}
                  {selectedNode && <span>Cost: {selectedNode.expected_cost_units.toFixed(1)} u</span>}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Real Detections / OCR Results Strip (when present) */}
      {(vision_output || ocr_output) && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {vision_output && (
            <div className="rounded-xl border border-emerald-500/30 bg-slate-950/75 p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <Box className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  YOLOv8n Detections ({vision_output.object_count})
                </span>
                <span className="font-mono text-[10px] text-emerald-300">
                  {vision_output.inference_ms} ms · {vision_output.device}
                </span>
              </div>
              {vision_output.detections.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  0 objects detected above confidence threshold.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {vision_output.detections.slice(0, 8).map((d, i) => (
                    <span
                      key={i}
                      className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-200"
                    >
                      {d.label} {Math.round(d.confidence * 100)}%
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {ocr_output && (
            <div className="rounded-xl border border-cyan-500/30 bg-slate-950/75 p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <FileText className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  PP-OCR Extracted ({ocr_output.line_count})
                </span>
                <span className="font-mono text-[10px] text-cyan-300">
                  {ocr_output.inference_ms} ms
                </span>
              </div>
              {ocr_output.lines.length === 0 ? (
                <p className="text-[11px] text-slate-400">0 text lines extracted.</p>
              ) : (
                <div className="max-h-20 space-y-1 overflow-y-auto font-mono text-[11px] text-slate-200">
                  {ocr_output.lines.map((l, i) => (
                    <div key={i} className="flex justify-between gap-2">
                      <span className="truncate">{l.text}</span>
                      <span className="shrink-0 text-cyan-300">
                        {Math.round(l.confidence * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Fixed vs. Adaptive Savings Pill Bar */}
      {baseline_comparison && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/85 px-4 py-3">
          <div className="flex items-center gap-2 text-xs">
            <Scale className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <span className="font-semibold text-white">Adaptive vs. Fixed Baseline</span>
            <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">
              ({baseline_comparison.adaptive_actual_latency_ms.toFixed(1)} ms vs{" "}
              {baseline_comparison.fixed_pipeline_latency_ms} ms)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              {baseline_comparison.latency_saved_vs_fixed_ms} ms saved
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-0.5 text-cyan-300">
              <Cpu className="h-3 w-3" aria-hidden="true" />
              -{baseline_comparison.cost_savings_pct}% cost (
              {baseline_comparison.adaptive_cost_units.toFixed(1)}/
              {baseline_comparison.fixed_pipeline_cost_units.toFixed(1)} u)
            </span>
            {baseline_comparison.unnecessary_stages_avoided.length > 0 && (
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-slate-300">
                {baseline_comparison.unnecessary_stages_avoided.length} pruned
              </span>
            )}
          </div>
        </div>
      )}

      {!has_image && execution_stages.some((s) => s.status === "missing_input") && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] text-slate-400">
          <ImageOff className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          <span>
            No image uploaded — visual stages reported <code className="text-amber-300">missing_input</code> without fabricating detections.
          </span>
        </div>
      )}

      {!verification.plan_valid && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Plan verification flagged incomplete capability coverage.</span>
        </div>
      )}
    </section>
  );
};
