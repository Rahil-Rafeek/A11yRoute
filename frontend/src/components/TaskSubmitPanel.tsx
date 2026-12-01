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
  number: string;
  title: string;
  subtitle: string;
  sampleImage: SampleImageSpec;
  payload: TaskRequestPayload;
}

export const JUDGE_SCENARIOS: JudgeTestScenario[] = [
  {
    id: "street_hazard",
    number: "1",
    title: "Street Hazard (Stop Sign)",
    subtitle: "Tests instant local reaction",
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
    number: "2",
    title: "Medicine Label",
    subtitle: "Tests local text reading",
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
    number: "3",
    title: "Crowded / Unclear Scene",
    subtitle: "Tests smart escalation to Cloud AI",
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
  { tier: "low", label: "Battery Saver", note: "250ms max" },
  { tier: "balanced", label: "Balanced", note: "800ms max" },
  { tier: "high", label: "Max Detail", note: "2500ms max" },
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
    <form onSubmit={handleSubmit} className="space-y-5 p-5">
      {/* 3 Simple One-Click Test Scenarios */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
            One-Click Test Scenarios
          </span>
          <span className="font-mono text-[10px] uppercase text-[#FACC15]">
            Click to run
          </span>
        </div>

        <div className="divide-y divide-[#FACC15] border-[1.5px] border-[#FACC15] bg-[#121215]">
          {JUDGE_SCENARIOS.map((scn) => {
            const isSelected = activeScenarioId === scn.id;
            return (
              <button
                key={scn.id}
                type="button"
                disabled={isSubmitting}
                onClick={() => handlePickScenario(scn)}
                className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition disabled:opacity-60 ${
                  isSelected
                    ? "bg-[#FACC15] text-black"
                    : "bg-transparent text-[#FAFAFA] hover:bg-[#09090B]"
                }`}
              >
                <div>
                  <div className="font-sans text-sm font-semibold">
                    {scn.number}. {scn.title}
                  </div>
                  <div
                    className={`text-xs ${
                      isSelected ? "text-black/75" : "text-[#A1A1AA]"
                    }`}
                  >
                    {scn.subtitle}
                  </div>
                </div>
                <span
                  className={`shrink-0 font-mono text-[11px] font-semibold uppercase ${
                    isSelected ? "text-black" : "text-[#FACC15]"
                  }`}
                >
                  {isSelected && isSubmitting ? "Running..." : "Test →"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Simple Battery Mode Toggle */}
      <div>
        <span className="mb-2 block font-mono text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
          Battery Mode
        </span>
        <div
          className="grid grid-cols-3 divide-x divide-[#FACC15] border-[1.5px] border-[#FACC15]"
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
                className={`px-2 py-2 text-center transition ${
                  active
                    ? "bg-[#FACC15] text-black"
                    : "bg-[#09090B] text-[#FAFAFA] hover:bg-[#121215]"
                }`}
              >
                <div className="font-sans text-xs font-semibold">{mode.label}</div>
                <div
                  className={`font-mono text-[10px] ${
                    active ? "text-black/80" : "text-[#A1A1AA]"
                  }`}
                >
                  {mode.note}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary Action Button: Solid Yellow with Black Semibold Text */}
      <button
        type="submit"
        disabled={isSubmitting || payload.task_description.trim().length < 3}
        className="w-full bg-[#FACC15] px-4 py-3 font-sans text-sm font-semibold text-black transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSubmitting
          ? "Analyzing Scene..."
          : isWebcamMode
            ? "Snap & Analyze Live Frame"
            : "Analyze Current Scene"}
      </button>

      {/* Collapsible Custom Question & Sensor Settings */}
      <div className="border-t-[1.5px] border-[#FACC15] pt-3">
        <button
          type="button"
          onClick={() => setShowCustomControls((prev) => !prev)}
          className="flex w-full items-center justify-between font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA] hover:text-[#FACC15]"
        >
          <span>Custom Question &amp; Scene Options</span>
          <span>{showCustomControls ? "Hide −" : "Edit +"}</span>
        </button>

        {showCustomControls && (
          <div className="mt-3 space-y-3 bg-[#121215] p-3">
            <div>
              <label
                htmlFor="task-description"
                className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]"
              >
                What should A11yRoute check?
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
                className="w-full resize-none border border-[#FACC15] bg-[#09090B] p-2 font-sans text-xs text-[#FAFAFA] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="environment"
                  className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]"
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
                  className="w-full border border-[#FACC15] bg-[#09090B] px-2 py-1.5 font-sans text-xs text-[#FAFAFA] focus:outline-none"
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
                  className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]"
                >
                  Input Type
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
                  className="w-full border border-[#FACC15] bg-[#09090B] px-2 py-1.5 font-sans text-xs text-[#FAFAFA] focus:outline-none"
                >
                  <option value="image">Single Image</option>
                  <option value="video_frame">Video Frame</option>
                  <option value="image_text">Image + Question</option>
                  <option value="text">Text Only</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-1 font-mono text-[10px] uppercase text-[#FAFAFA]">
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
                  className="accent-[#EF4444]"
                />
                High Safety Risk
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
                  className="accent-[#FACC15]"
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
                  className="accent-[#FACC15]"
                />
                Blurry Frame
              </label>
            </div>
          </div>
        )}
      </div>
    </form>
  );
};
