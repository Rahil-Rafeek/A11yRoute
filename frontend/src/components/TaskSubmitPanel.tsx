import React from "react";
import type {
  BudgetTier,
  EnvironmentType,
  Modality,
  TaskRequestPayload,
} from "../types/a11yroute";

export interface SampleImageSpec {
  url: string;
  filename: string;
  mimeType: string;
}

export interface JudgeTestScenario {
  id: string;
  title: string;
  subtitle: string;
  sampleImage: SampleImageSpec;
  payload: TaskRequestPayload;
}

export const JUDGE_SCENARIOS: JudgeTestScenario[] = [
  {
    id: "street_crosswalk",
    title: "01 · Street Crosswalk",
    subtitle: "YOLOv8n fast local hazard detection",
    sampleImage: {
      url: "/samples/street_bus.jpg",
      filename: "street_bus.jpg",
      mimeType: "image/jpeg",
    },
    payload: {
      task_description: "Detect any bus, vehicle, or pedestrian obstacle ahead",
      modality: "image",
      environment: "outdoor",
      safety_critical: false,
      budget_tier: "balanced",
      max_latency_ms: 800,
      max_cost_units: 5.0,
      source: "static",
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
  {
    id: "medicine_label",
    title: "02 · Medicine Dosage Label",
    subtitle: "PP-OCRv4 + low-confidence Cloud VLM escalation",
    sampleImage: {
      url: "/samples/medicine_label.png",
      filename: "medicine_label.png",
      mimeType: "image/png",
    },
    payload: {
      task_description: "Read the medicine bottle dosage instructions and expiry date",
      modality: "image",
      environment: "document",
      safety_critical: true,
      budget_tier: "balanced",
      max_latency_ms: 800,
      max_cost_units: 5.0,
      source: "static",
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
  {
    id: "low_battery",
    title: "03 · Low-Battery Mode",
    subtitle: "Strict 250ms budget pruning",
    sampleImage: {
      url: "/samples/blurry_dark_frame.png",
      filename: "blurry_dark_frame.png",
      mimeType: "image/png",
    },
    payload: {
      task_description: "Detect any obstacle or curb ahead under low battery",
      modality: "image",
      environment: "indoor",
      safety_critical: false,
      budget_tier: "low",
      max_latency_ms: 250,
      max_cost_units: 2.0,
      source: "static",
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
  {
    id: "exit_sign",
    title: "04 · Emergency Exit Sign",
    subtitle: "YOLOv8n + PP-OCRv4 cascade",
    sampleImage: {
      url: "/samples/exit_door_scene.jpg",
      filename: "exit_door_scene.jpg",
      mimeType: "image/jpeg",
    },
    payload: {
      task_description: "Find the person near the exit door ahead and read the emergency sign",
      modality: "image",
      environment: "indoor",
      safety_critical: false,
      budget_tier: "balanced",
      max_latency_ms: 800,
      max_cost_units: 5.0,
      source: "static",
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
  {
    id: "crowded_unclear",
    title: "05 · Crowded / Unclear Scene",
    subtitle: "Full multimodal reasoning & verification",
    sampleImage: {
      url: "/samples/crowded_rain_scene.jpg",
      filename: "crowded_rain_scene.jpg",
      mimeType: "image/jpeg",
    },
    payload: {
      task_description:
        "Explain if this crowded rainy crosswalk is safe and read any crossing signs",
      modality: "video_frame",
      environment: "street_crossing",
      safety_critical: true,
      budget_tier: "high",
      max_latency_ms: 2500,
      max_cost_units: 12.0,
      source: "static",
      image_metadata: { low_light: true, motion_blur: true, high_clutter: true },
    },
  },
];

interface TaskSubmitPanelProps {
  payload: TaskRequestPayload;
  activeScenarioId: string;
  voicePriority: boolean;
  onToggleVoicePriority: () => void;
  onChangePayload: (next: TaskRequestPayload) => void;
  onSubmit: (payload: TaskRequestPayload) => Promise<void>;
  onRunScenario: (scenario: JudgeTestScenario) => Promise<void>;
  isWebcamMode: boolean;
  isSubmitting: boolean;
}

const BATTERY_MODES: Array<{
  tier: BudgetTier;
  label: string;
  note: string;
  maxLatencyMs: number;
  maxCostUnits: number;
}> = [
  { tier: "low", label: "Battery Saver", note: "250ms", maxLatencyMs: 250, maxCostUnits: 2.0 },
  { tier: "balanced", label: "Balanced", note: "800ms", maxLatencyMs: 800, maxCostUnits: 5.0 },
  { tier: "high", label: "Max Detail", note: "2500ms", maxLatencyMs: 2500, maxCostUnits: 12.0 },
];

export const TaskSubmitPanel: React.FC<TaskSubmitPanelProps> = ({
  payload,
  activeScenarioId,
  voicePriority,
  onToggleVoicePriority,
  onChangePayload,
  onSubmit,
  onRunScenario,
  isWebcamMode,
  isSubmitting,
}) => {
  const meta = payload.image_metadata || {
    low_light: false,
    motion_blur: false,
    high_clutter: false,
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({
      ...payload,
      task_description: payload.task_description.trim(),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-4">
      {/* All 5 Test Scenarios */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Test Scenarios (5)
          </span>
          <span className="font-mono text-[10px] text-emerald-400">
            One-click run
          </span>
        </div>

        <div className="space-y-2">
          {JUDGE_SCENARIOS.map((scn) => {
            const isSelected = activeScenarioId === scn.id;
            return (
              <button
                key={scn.id}
                type="button"
                disabled={isSubmitting}
                onClick={() => onRunScenario(scn)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left transition-all duration-150 hover:border-white/25 active:scale-[0.98] disabled:opacity-60 ${
                  isSelected
                    ? "border-emerald-500/50 bg-emerald-500/10"
                    : "border-white/[0.08] bg-[#08090D]"
                }`}
              >
                <div className="min-w-0 flex-1 break-words">
                  <div className="font-sans text-xs font-semibold text-white">
                    {scn.title}
                  </div>
                  <div className="text-[11px] text-slate-400">{scn.subtitle}</div>
                </div>
                <span
                  className={`shrink-0 rounded-lg px-2 py-0.5 font-mono text-[10px] font-medium ${
                    isSelected
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-white/5 text-slate-300"
                  }`}
                >
                  {isSelected && isSubmitting ? "Running" : "Run →"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Surfaced Custom Prompt & Visible Touchable Sensor Flags */}
      <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#08090D] p-3.5">
        <div>
          <label
            htmlFor="task-description"
            className="mb-1.5 block font-mono text-[10px] font-medium uppercase tracking-wider text-slate-400"
          >
            Custom Query
          </label>
          <textarea
            id="task-description"
            rows={2}
            required
            minLength={3}
            maxLength={2000}
            value={payload.task_description}
            onChange={(e) =>
              onChangePayload({ ...payload, task_description: e.target.value })
            }
            placeholder="Ask what A11yRoute should check..."
            className="w-full resize-none rounded-lg border border-white/10 bg-[#11131A] p-2.5 font-sans text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
        </div>

        {/* Visible Touchable Sensor Flag Toggle Pills */}
        <div>
          <span className="mb-1.5 block font-mono text-[10px] font-medium uppercase tracking-wider text-slate-400">
            Sensor &amp; Context Flags
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={meta.low_light}
              onClick={() =>
                onChangePayload({
                  ...payload,
                  image_metadata: { ...meta, low_light: !meta.low_light },
                })
              }
              className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium transition-all duration-150 hover:border-white/25 active:scale-[0.98] ${
                meta.low_light
                  ? "border-amber-400/60 bg-amber-500/20 text-amber-300"
                  : "border-white/10 bg-white/5 text-slate-400"
              }`}
            >
              Low-Light Flag
            </button>

            <button
              type="button"
              aria-pressed={meta.motion_blur}
              onClick={() =>
                onChangePayload({
                  ...payload,
                  image_metadata: { ...meta, motion_blur: !meta.motion_blur },
                })
              }
              className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium transition-all duration-150 hover:border-white/25 active:scale-[0.98] ${
                meta.motion_blur
                  ? "border-amber-400/60 bg-amber-500/20 text-amber-300"
                  : "border-white/10 bg-white/5 text-slate-400"
              }`}
            >
              Motion Blur
            </button>

            <button
              type="button"
              aria-pressed={voicePriority}
              onClick={onToggleVoicePriority}
              className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium transition-all duration-150 hover:border-white/25 active:scale-[0.98] ${
                voicePriority
                  ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-300"
                  : "border-white/10 bg-white/5 text-slate-400"
              }`}
            >
              Voice Priority
            </button>

            <button
              type="button"
              aria-pressed={payload.safety_critical}
              onClick={() =>
                onChangePayload({
                  ...payload,
                  safety_critical: !payload.safety_critical,
                })
              }
              className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium transition-all duration-150 hover:border-white/25 active:scale-[0.98] ${
                payload.safety_critical
                  ? "border-rose-400/60 bg-rose-500/20 text-rose-300"
                  : "border-white/10 bg-white/5 text-slate-400"
              }`}
            >
              Safety Critical
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="environment"
              className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-slate-400"
            >
              Environment
            </label>
            <select
              id="environment"
              value={payload.environment}
              onChange={(e) =>
                onChangePayload({
                  ...payload,
                  environment: e.target.value as EnvironmentType,
                })
              }
              className="w-full rounded-lg border border-white/10 bg-[#11131A] px-2 py-1.5 font-sans text-xs text-white focus:border-emerald-500 focus:outline-none"
            >
              <option value="outdoor">Outdoor</option>
              <option value="street_crossing">Street Crossing</option>
              <option value="document">Document / Label</option>
              <option value="indoor">Indoor</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="modality"
              className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-slate-400"
            >
              Modality
            </label>
            <select
              id="modality"
              value={payload.modality}
              onChange={(e) =>
                onChangePayload({
                  ...payload,
                  modality: e.target.value as Modality,
                })
              }
              className="w-full rounded-lg border border-white/10 bg-[#11131A] px-2 py-1.5 font-sans text-xs text-white focus:border-emerald-500 focus:outline-none"
            >
              <option value="image">Single Image</option>
              <option value="video_frame">Video Frame</option>
              <option value="image_text">Image + Question</option>
              <option value="text">Text Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* Battery Mode Selector */}
      <div>
        <span className="mb-2 block font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Battery Mode
        </span>
        <div
          className="grid grid-cols-3 gap-2"
          role="radiogroup"
          aria-label="Battery Mode"
        >
          {BATTERY_MODES.map((mode) => {
            const active = payload.budget_tier === mode.tier;
            return (
              <button
                key={mode.tier}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() =>
                  onChangePayload({
                    ...payload,
                    budget_tier: mode.tier,
                    max_latency_ms: mode.maxLatencyMs,
                    max_cost_units: mode.maxCostUnits,
                  })
                }
                className={`rounded-xl border px-2 py-2 text-center transition-all duration-150 hover:border-white/25 active:scale-[0.98] ${
                  active
                    ? "border-emerald-500/50 bg-emerald-500 text-slate-950"
                    : "border-white/[0.08] bg-[#08090D] text-slate-300 hover:text-white"
                }`}
              >
                <div className="font-sans text-xs font-semibold">{mode.label}</div>
                <div
                  className={`font-mono text-[10px] ${
                    active ? "text-slate-900" : "text-slate-400"
                  }`}
                >
                  {mode.note}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary Action Button */}
      <button
        type="submit"
        disabled={isSubmitting || payload.task_description.trim().length < 3}
        className="w-full rounded-xl border border-emerald-400/30 bg-emerald-500 px-4 py-3 font-sans text-sm font-semibold text-slate-950 transition-all duration-150 hover:border-white/25 hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSubmitting
          ? "Executing Adaptive Graph..."
          : isWebcamMode
            ? "Snap & Route Live Frame"
            : "Run Adaptive Router"}
      </button>
    </form>
  );
};
