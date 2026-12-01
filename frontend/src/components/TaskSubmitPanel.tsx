import React, { useState } from "react";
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
    id: "street_hazard",
    title: "Street Hazard",
    subtitle: "Instant local obstacle check (~45ms)",
    sampleImage: {
      url: "/samples/street_bus.jpg",
      filename: "street_bus.jpg",
      mimeType: "image/jpeg",
    },
    payload: {
      task_description: "Detect any street hazard, stop sign, bus, or obstacle ahead",
      modality: "image",
      environment: "outdoor",
      safety_critical: false,
      budget_tier: "balanced",
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
  {
    id: "medicine_label",
    title: "Medicine Label",
    subtitle: "Targeted local text & dosage scan",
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
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
  {
    id: "unclear_scene",
    title: "Crowded Scene",
    subtitle: "Low-confidence escalation to Cloud AI",
    sampleImage: {
      url: "/samples/blurry_dark_frame.png",
      filename: "blurry_dark_frame.png",
      mimeType: "image/png",
    },
    payload: {
      task_description: "Identify any obstacle or hazard in this dark unclear scene",
      modality: "image",
      environment: "indoor",
      safety_critical: false,
      budget_tier: "balanced",
      image_metadata: { low_light: true, motion_blur: true, high_clutter: false },
    },
  },
];

interface TaskSubmitPanelProps {
  payload: TaskRequestPayload;
  onChangePayload: (next: TaskRequestPayload) => void;
  onSubmit: (payload: TaskRequestPayload) => Promise<void>;
  onRunScenario: (scenario: JudgeTestScenario) => Promise<void>;
  isWebcamMode: boolean;
  isSubmitting: boolean;
}

const BATTERY_MODES: Array<{ tier: BudgetTier; label: string; note: string }> = [
  { tier: "low", label: "Battery Saver", note: "250ms" },
  { tier: "balanced", label: "Balanced", note: "800ms" },
  { tier: "high", label: "Max Detail", note: "2500ms" },
];

export const TaskSubmitPanel: React.FC<TaskSubmitPanelProps> = ({
  payload,
  onChangePayload,
  onSubmit,
  onRunScenario,
  isWebcamMode,
  isSubmitting,
}) => {
  const [activeScenarioId, setActiveScenarioId] = useState<string>("street_hazard");
  const [showCustomControls, setShowCustomControls] = useState(false);

  const meta = payload.image_metadata || {
    low_light: false,
    motion_blur: false,
    high_clutter: false,
  };

  const handlePickScenario = async (scenario: JudgeTestScenario) => {
    setActiveScenarioId(scenario.id);
    const nextPayload: TaskRequestPayload = {
      ...scenario.payload,
      budget_tier: payload.budget_tier,
      image_metadata: {
        low_light: Boolean(scenario.payload.image_metadata?.low_light),
        motion_blur: Boolean(scenario.payload.image_metadata?.motion_blur),
        high_clutter: Boolean(scenario.payload.image_metadata?.high_clutter),
      },
    };
    onChangePayload(nextPayload);
    await onRunScenario({ ...scenario, payload: nextPayload });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({
      ...payload,
      task_description: payload.task_description.trim(),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-5">
      {/* 3 Clean Scenario Cards */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Test Scenarios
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
                onClick={() => handlePickScenario(scn)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition disabled:opacity-60 ${
                  isSelected
                    ? "border-emerald-500/50 bg-emerald-500/10"
                    : "border-white/[0.08] bg-[#090A0F] hover:border-white/20"
                }`}
              >
                <div>
                  <div className="font-sans text-sm font-semibold text-white">
                    {scn.title}
                  </div>
                  <div className="text-xs text-slate-400">{scn.subtitle}</div>
                </div>
                <span
                  className={`shrink-0 rounded-lg px-2.5 py-1 font-mono text-[11px] font-medium ${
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
                  onChangePayload({ ...payload, budget_tier: mode.tier })
                }
                className={`rounded-xl border px-2 py-2 text-center transition ${
                  active
                    ? "border-emerald-500/50 bg-emerald-500 text-slate-950"
                    : "border-white/[0.08] bg-[#090A0F] text-slate-300 hover:border-white/20 hover:text-white"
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
        className="w-full rounded-xl bg-emerald-500 px-4 py-3 font-sans text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSubmitting
          ? "Executing Adaptive Graph..."
          : isWebcamMode
            ? "Snap & Route Live Frame"
            : "Run Adaptive Router"}
      </button>

      {/* Collapsible Custom Prompt & Scene Options */}
      <div className="border-t border-white/[0.08] pt-3">
        <button
          type="button"
          onClick={() => setShowCustomControls((prev) => !prev)}
          className="flex w-full items-center justify-between font-mono text-[11px] uppercase tracking-wider text-slate-400 hover:text-white"
        >
          <span>Custom Query &amp; Sensor Flags</span>
          <span>{showCustomControls ? "Hide −" : "Edit +"}</span>
        </button>

        {showCustomControls && (
          <div className="mt-3 space-y-3 rounded-xl border border-white/[0.08] bg-[#090A0F] p-3.5">
            <div>
              <label
                htmlFor="task-description"
                className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-slate-400"
              >
                Assistive Query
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
                className="w-full resize-none rounded-lg border border-white/10 bg-[#11131A] p-2.5 font-sans text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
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
                  className="w-full rounded-lg border border-white/10 bg-[#11131A] px-2.5 py-1.5 font-sans text-xs text-white focus:border-emerald-500 focus:outline-none"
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
                  className="w-full rounded-lg border border-white/10 bg-[#11131A] px-2.5 py-1.5 font-sans text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="image">Single Image</option>
                  <option value="video_frame">Video Frame</option>
                  <option value="image_text">Image + Question</option>
                  <option value="text">Text Only</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-1 font-mono text-[10px] uppercase text-slate-300">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={payload.safety_critical}
                  onChange={(e) =>
                    onChangePayload({
                      ...payload,
                      safety_critical: e.target.checked,
                    })
                  }
                  className="accent-rose-500"
                />
                Safety Critical
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={meta.low_light}
                  onChange={(e) =>
                    onChangePayload({
                      ...payload,
                      image_metadata: { ...meta, low_light: e.target.checked },
                    })
                  }
                  className="accent-amber-500"
                />
                Low Light
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={meta.motion_blur}
                  onChange={(e) =>
                    onChangePayload({
                      ...payload,
                      image_metadata: { ...meta, motion_blur: e.target.checked },
                    })
                  }
                  className="accent-amber-500"
                />
                Motion Blur
              </label>
            </div>
          </div>
        )}
      </div>
    </form>
  );
};
