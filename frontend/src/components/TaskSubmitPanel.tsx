import React, { useState } from "react";
import type {
  BudgetTier,
  EnvironmentType,
  Modality,
  TaskExecutionResponse,
  TaskRequestPayload,
} from "../types/a11yroute";

export interface SampleImageSpec {
  url: string;
  filename: string;
  mimeType: string;
}

export interface BroadsheetPreset {
  id: string;
  index: string;
  label: string;
  sampleImage: SampleImageSpec;
  payload: TaskRequestPayload;
}

export const BROADSHEET_PRESETS: BroadsheetPreset[] = [
  {
    id: "obstacle",
    index: "01",
    label: "Obstacle & Bus Scan",
    sampleImage: {
      url: "/samples/street_bus.jpg",
      filename: "street_bus.jpg",
      mimeType: "image/jpeg",
    },
    payload: {
      task_description: "Detect any bus, vehicle, or person obstacles ahead",
      modality: "image",
      environment: "outdoor",
      safety_critical: false,
      budget_tier: "balanced",
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
  {
    id: "ocr",
    index: "02",
    label: "Medicine Label OCR",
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
    id: "exit",
    index: "03",
    label: "Exit Door & Sign",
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
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
  {
    id: "lowlight",
    index: "04",
    label: "Low-Light Escalation",
    sampleImage: {
      url: "/samples/blurry_dark_frame.png",
      filename: "blurry_dark_frame.png",
      mimeType: "image/png",
    },
    payload: {
      task_description: "Locate any chair or obstacle ahead in this dim room",
      modality: "image",
      environment: "indoor",
      safety_critical: false,
      budget_tier: "balanced",
      image_metadata: { low_light: true, motion_blur: true, high_clutter: false },
    },
  },
  {
    id: "lowbattery",
    index: "05",
    label: "Low-Battery Mode",
    sampleImage: {
      url: "/samples/blurry_dark_frame.png",
      filename: "blurry_dark_frame.png",
      mimeType: "image/png",
    },
    payload: {
      task_description: "Detect any obstacle or curb ahead",
      modality: "image",
      environment: "indoor",
      safety_critical: false,
      budget_tier: "low",
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
];

interface TaskSubmitPanelProps {
  payload: TaskRequestPayload;
  onChangePayload: (next: TaskRequestPayload) => void;
  onSubmit: (payload: TaskRequestPayload) => Promise<void>;
  onLoadSample: (sample: SampleImageSpec) => Promise<void>;
  isWebcamMode: boolean;
  isSubmitting: boolean;
  activeResult: TaskExecutionResponse | null;
}

const BUDGET_SEGMENTS: Array<{ tier: BudgetTier; label: string; cap: string }> = [
  { tier: "low", label: "Low Power", cap: "250ms" },
  { tier: "balanced", label: "Balanced", cap: "800ms" },
  { tier: "high", label: "High Safety", cap: "2500ms" },
];

export const TaskSubmitPanel: React.FC<TaskSubmitPanelProps> = ({
  payload,
  onChangePayload,
  onSubmit,
  onLoadSample,
  isWebcamMode,
  isSubmitting,
  activeResult,
}) => {
  const [activePresetId, setActivePresetId] = useState<string>("obstacle");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const meta = payload.image_metadata || {
    low_light: false,
    motion_blur: false,
    high_clutter: false,
  };

  const applyPresetById = async (presetId: string) => {
    const preset = BROADSHEET_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    onChangePayload({
      ...preset.payload,
      image_metadata: {
        low_light: Boolean(preset.payload.image_metadata?.low_light),
        motion_blur: Boolean(preset.payload.image_metadata?.motion_blur),
        high_clutter: Boolean(preset.payload.image_metadata?.high_clutter),
      },
    });
    if (!isWebcamMode) {
      await onLoadSample(preset.sampleImage);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({
      ...payload,
      task_description: payload.task_description.trim(),
    });
  };

  const complexityPct = activeResult
    ? Math.round(activeResult.profile.complexity_score * 100)
    : null;
  const riskPct = activeResult
    ? Math.round(activeResult.risk.risk_score * 100)
    : null;

  return (
    <form onSubmit={handleSubmit} className="space-y-5 p-6">
      {/* Scenario Preset Selector */}
      <div>
        <label
          htmlFor="scenario-preset"
          className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]"
        >
          SCENARIO PRESET
        </label>
        <select
          id="scenario-preset"
          value={activePresetId}
          onChange={(e) => applyPresetById(e.target.value)}
          className="w-full border border-[#181816] bg-[#EBE7DD] px-3 py-2 font-sans text-xs font-medium text-[#181816] focus:border-[#D9381E] focus:outline-none"
        >
          {BROADSHEET_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.index} / {preset.label}
            </option>
          ))}
        </select>
      </div>

      {/* Borderless Prompt Input */}
      <div>
        <label
          htmlFor="task-description"
          className="mb-1 block font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]"
        >
          ASSISTIVE PROMPT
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
          placeholder="Describe what the wearer needs to perceive..."
          className="w-full resize-none border-b border-[#181816] bg-transparent py-2 font-sans text-sm text-[#181816] placeholder-[#6B6860] focus:border-b-2 focus:border-[#D9381E] focus:outline-none"
        />
      </div>

      {/* Modality & Environment */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="modality"
            className="mb-1 block font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]"
          >
            MODALITY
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
            className="w-full border-b border-[#181816] bg-transparent py-1.5 font-sans text-xs font-medium text-[#181816] focus:border-[#D9381E] focus:outline-none"
          >
            <option value="image">Image Frame</option>
            <option value="video_frame">Video Stream</option>
            <option value="image_text">Image + Query</option>
            <option value="text">Text Only</option>
          </select>
        </div>
        <div>
          <label
            htmlFor="environment"
            className="mb-1 block font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]"
          >
            ENVIRONMENT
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
            className="w-full border-b border-[#181816] bg-transparent py-1.5 font-sans text-xs font-medium text-[#181816] focus:border-[#D9381E] focus:outline-none"
          >
            <option value="indoor">Indoor</option>
            <option value="outdoor">Outdoor</option>
            <option value="street_crossing">Street Crossing</option>
            <option value="document">Document / Label</option>
            <option value="unknown">Unknown</option>
          </select>
        </div>
      </div>

      {/* Safety Flag & Sensors Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-b border-[#181816]/30 py-2.5">
        <label className="inline-flex cursor-pointer items-center gap-2 font-mono text-[11px] uppercase tracking-[0.1em] text-[#181816]">
          <input
            type="checkbox"
            checked={payload.safety_critical}
            onChange={(e) =>
              onChangePayload({
                ...payload,
                safety_critical: e.target.checked,
              })
            }
            className="h-3.5 w-3.5 accent-[#D9381E]"
          />
          SAFETY-CRITICAL
        </label>

        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="border-b border-[#181816] font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860] hover:border-[#D9381E] hover:text-[#D9381E]"
        >
          {showAdvanced ? "HIDE SENSORS −" : "SENSORS & CAPS +"}
        </button>
      </div>

      {showAdvanced && (
        <div className="space-y-3 border border-[#181816] bg-[#EBE7DD] p-3">
          <div className="flex flex-wrap gap-4 font-mono text-[11px] uppercase text-[#181816]">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={meta.low_light}
                onChange={(e) =>
                  onChangePayload({
                    ...payload,
                    image_metadata: { ...meta, low_light: e.target.checked },
                  })
                }
                className="accent-[#D9381E]"
              />
              LOW LIGHT
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={meta.motion_blur}
                onChange={(e) =>
                  onChangePayload({
                    ...payload,
                    image_metadata: { ...meta, motion_blur: e.target.checked },
                  })
                }
                className="accent-[#D9381E]"
              />
              MOTION BLUR
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={meta.high_clutter}
                onChange={(e) =>
                  onChangePayload({
                    ...payload,
                    image_metadata: { ...meta, high_clutter: e.target.checked },
                  })
                }
                className="accent-[#D9381E]"
              />
              CLUTTER
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              min={50}
              max={30000}
              value={payload.max_latency_ms ?? ""}
              onChange={(e) =>
                onChangePayload({
                  ...payload,
                  max_latency_ms: e.target.value ? Number(e.target.value) : undefined,
                })
              }
              placeholder="MAX MS (OPT)"
              aria-label="Override max latency ms"
              className="border-b border-[#181816] bg-transparent py-1 font-mono text-xs tabular-nums text-[#181816] placeholder-[#6B6860] focus:border-[#D9381E] focus:outline-none"
            />
            <input
              type="number"
              step="0.5"
              min={0.5}
              max={100}
              value={payload.max_cost_units ?? ""}
              onChange={(e) =>
                onChangePayload({
                  ...payload,
                  max_cost_units: e.target.value ? Number(e.target.value) : undefined,
                })
              }
              placeholder="MAX COST U (OPT)"
              aria-label="Override max cost units"
              className="border-b border-[#181816] bg-transparent py-1 font-mono text-xs tabular-nums text-[#181816] placeholder-[#6B6860] focus:border-[#D9381E] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* 3-Tier Budget Selector */}
      <div>
        <span className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
          COMPUTE BUDGET ENVELOPE
        </span>
        <div
          className="grid grid-cols-3 divide-x divide-[#181816] border border-[#181816]"
          role="radiogroup"
          aria-label="Compute budget tier"
        >
          {BUDGET_SEGMENTS.map((seg) => {
            const active = payload.budget_tier === seg.tier;
            return (
              <button
                key={seg.tier}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() =>
                  onChangePayload({ ...payload, budget_tier: seg.tier })
                }
                className={`px-2 py-2 text-center transition ${
                  active
                    ? "bg-[#181816] text-[#F4F1EA]"
                    : "bg-transparent text-[#181816] hover:bg-[#EBE7DD]"
                }`}
              >
                <div className="font-sans text-xs font-medium">{seg.label}</div>
                <div
                  className={`font-mono text-[10px] tabular-nums ${
                    active ? "text-[#F4F1EA]/80" : "text-[#6B6860]"
                  }`}
                >
                  {seg.cap}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="submit"
        disabled={isSubmitting || payload.task_description.trim().length < 3}
        className="w-full border border-[#181816] bg-[#181816] px-4 py-3 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#F4F1EA] transition hover:border-[#D9381E] hover:bg-[#D9381E] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSubmitting
          ? "EXECUTING ADAPTIVE ROUTE..."
          : isWebcamMode
            ? "SNAP & RUN ADAPTIVE ROUTE"
            : "RUN ADAPTIVE ROUTE"}
      </button>

      {activeResult && (
        <div className="grid grid-cols-2 divide-x divide-[#181816] border-t border-[#181816] pt-4">
          <div className="pr-3">
            <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
              COMPLEXITY
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#181816]">
              {complexityPct}%{" "}
              <span className="text-[11px] font-normal uppercase text-[#6B6860]">
                ({activeResult.profile.complexity_level})
              </span>
            </div>
          </div>
          <div className="pl-3">
            <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
              SAFETY RISK
            </div>
            <div
              className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                activeResult.risk.risk_level === "high" ||
                activeResult.risk.risk_level === "critical"
                  ? "text-[#D9381E]"
                  : "text-[#181816]"
              }`}
            >
              {riskPct}%{" "}
              <span className="text-[11px] font-normal uppercase text-[#6B6860]">
                ({activeResult.risk.risk_level})
              </span>
            </div>
          </div>
        </div>
      )}
    </form>
  );
};
