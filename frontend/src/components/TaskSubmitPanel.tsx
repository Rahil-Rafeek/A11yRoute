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
  onSubmit: (payload: TaskRequestPayload) => Promise<void>;
  onLoadSample: (sample: SampleImageSpec) => Promise<void>;
  hasImage: boolean;
  isSubmitting: boolean;
  activeResult: TaskExecutionResponse | null;
}

const BUDGET_SEGMENTS: Array<{ tier: BudgetTier; label: string; cap: string }> = [
  { tier: "low", label: "LOW", cap: "250MS" },
  { tier: "balanced", label: "BALANCED", cap: "800MS" },
  { tier: "high", label: "HIGH", cap: "2500MS" },
];

export const TaskSubmitPanel: React.FC<TaskSubmitPanelProps> = ({
  onSubmit,
  onLoadSample,
  hasImage,
  isSubmitting,
  activeResult,
}) => {
  const [activePresetId, setActivePresetId] = useState<string>("obstacle");
  const [description, setDescription] = useState(
    BROADSHEET_PRESETS[0].payload.task_description
  );
  const [modality, setModality] = useState<Modality>("image");
  const [environment, setEnvironment] = useState<EnvironmentType>("outdoor");
  const [budgetTier, setBudgetTier] = useState<BudgetTier>("balanced");
  const [safetyCritical, setSafetyCritical] = useState(false);
  const [lowLight, setLowLight] = useState(false);
  const [motionBlur, setMotionBlur] = useState(false);
  const [highClutter, setHighClutter] = useState(false);
  const [customLatency, setCustomLatency] = useState("");
  const [customCost, setCustomCost] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const applyPreset = async (preset: BroadsheetPreset) => {
    setActivePresetId(preset.id);
    const p = preset.payload;
    setDescription(p.task_description);
    setModality(p.modality);
    setEnvironment(p.environment);
    setBudgetTier(p.budget_tier);
    setSafetyCritical(p.safety_critical);
    setLowLight(Boolean(p.image_metadata?.low_light));
    setMotionBlur(Boolean(p.image_metadata?.motion_blur));
    setHighClutter(Boolean(p.image_metadata?.high_clutter));
    setCustomLatency("");
    setCustomCost("");
    await onLoadSample(preset.sampleImage);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: TaskRequestPayload = {
      task_description: description.trim(),
      modality,
      environment,
      safety_critical: safetyCritical,
      budget_tier: budgetTier,
      image_metadata: {
        low_light: lowLight,
        motion_blur: motionBlur,
        high_clutter: highClutter,
      },
    };
    if (customLatency.trim()) payload.max_latency_ms = Number(customLatency);
    if (customCost.trim()) payload.max_cost_units = Number(customCost);
    await onSubmit(payload);
  };

  const complexityPct = activeResult
    ? Math.round(activeResult.profile.complexity_score * 100)
    : null;
  const riskPct = activeResult
    ? Math.round(activeResult.risk.risk_score * 100)
    : null;

  return (
    <section aria-labelledby="ledger-controls-heading" className="p-6 sm:p-8">
      <div className="mb-6 border-b border-[#181816] pb-3">
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
          INDEX / PARAMETER CONSOLE
        </span>
        <h2
          id="ledger-controls-heading"
          className="mt-1 font-serif text-2xl tracking-[-0.02em] text-[#181816]"
        >
          Tactile Ledger Controls
        </h2>
      </div>

      {/* Numbered Index List of Scenario Presets */}
      <div className="mb-6">
        <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
          SPECIMEN INDEX
        </div>
        <ul className="divide-y divide-[#181816]/25 border-t border-b border-[#181816]">
          {BROADSHEET_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <li key={preset.id}>
                <button
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="group flex w-full items-center justify-between py-2 text-left text-xs transition"
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={`font-mono text-[11px] ${
                        active ? "font-bold text-[#D9381E]" : "text-[#6B6860]"
                      }`}
                    >
                      {preset.index} /
                    </span>
                    <span
                      className={`transition ${
                        active
                          ? "font-semibold text-[#181816] underline decoration-[#D9381E] underline-offset-4"
                          : "text-[#181816] group-hover:text-[#D9381E]"
                      }`}
                    >
                      {preset.label}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] uppercase text-[#6B6860] group-hover:text-[#D9381E]">
                    {active ? "ACTIVE" : "LOAD →"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Borderless Prompt Sitting on a Bottom Ink Rule */}
        <div>
          <label
            htmlFor="task-description"
            className="mb-1 block font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]"
          >
            ASSISTIVE PROMPT
          </label>
          <textarea
            id="task-description"
            rows={2}
            required
            minLength={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what the wearer needs to perceive..."
            className="w-full resize-none border-b border-[#181816] bg-transparent py-2 text-sm text-[#181816] placeholder-[#6B6860] focus:border-b-2 focus:border-[#D9381E] focus:outline-none"
          />
        </div>

        {/* Sharp Architectural Budget Tier Toggle Bar */}
        <div>
          <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]">
            COMPUTE BUDGET ENVELOPE
          </span>
          <div
            className="grid grid-cols-3 divide-x divide-[#181816] border border-[#181816]"
            role="radiogroup"
            aria-label="Compute budget tier"
          >
            {BUDGET_SEGMENTS.map((seg) => {
              const active = budgetTier === seg.tier;
              return (
                <button
                  key={seg.tier}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setBudgetTier(seg.tier)}
                  className={`px-2 py-2 text-center font-mono transition ${
                    active
                      ? "bg-[#181816] text-[#F4F1EA]"
                      : "bg-transparent text-[#181816] hover:bg-[#181816]/5"
                  }`}
                >
                  <div className="text-[11px] font-bold tracking-[0.08em]">
                    {seg.label}
                  </div>
                  <div
                    className={`text-[10px] ${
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

        {/* Underline Selects for Modality & Environment */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="modality"
              className="mb-1 block font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]"
            >
              MODALITY
            </label>
            <select
              id="modality"
              value={modality}
              onChange={(e) => setModality(e.target.value as Modality)}
              className="w-full border-b border-[#181816] bg-transparent py-1.5 text-xs font-medium text-[#181816] focus:border-[#D9381E] focus:outline-none"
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
              className="mb-1 block font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6860]"
            >
              ENVIRONMENT
            </label>
            <select
              id="environment"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value as EnvironmentType)}
              className="w-full border-b border-[#181816] bg-transparent py-1.5 text-xs font-medium text-[#181816] focus:border-[#D9381E] focus:outline-none"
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
              checked={safetyCritical}
              onChange={(e) => setSafetyCritical(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#D9381E]"
            />
            SAFETY-CRITICAL
          </label>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="border-b border-[#181816] font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6860] hover:border-[#D9381E] hover:text-[#D9381E]"
          >
            {showAdvanced ? "HIDE SENSORS −" : "SENSORS & CAPS +"}
          </button>
        </div>

        {showAdvanced && (
          <div className="space-y-3 border-b border-[#181816]/30 pb-4">
            <div className="flex flex-wrap gap-4 font-mono text-[11px] uppercase text-[#181816]">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={lowLight}
                  onChange={(e) => setLowLight(e.target.checked)}
                  className="accent-[#D9381E]"
                />
                LOW LIGHT
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={motionBlur}
                  onChange={(e) => setMotionBlur(e.target.checked)}
                  className="accent-[#D9381E]"
                />
                MOTION BLUR
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={highClutter}
                  onChange={(e) => setHighClutter(e.target.checked)}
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
                value={customLatency}
                onChange={(e) => setCustomLatency(e.target.value)}
                placeholder="MAX MS (OPT)"
                aria-label="Override max latency ms"
                className="border-b border-[#181816] bg-transparent py-1 font-mono text-xs text-[#181816] placeholder-[#6B6860] focus:border-[#D9381E] focus:outline-none"
              />
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={100}
                value={customCost}
                onChange={(e) => setCustomCost(e.target.value)}
                placeholder="MAX COST U (OPT)"
                aria-label="Override max cost units"
                className="border-b border-[#181816] bg-transparent py-1 font-mono text-xs text-[#181816] placeholder-[#6B6860] focus:border-[#D9381E] focus:outline-none"
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting || description.trim().length < 3}
          className="w-full border border-[#181816] bg-[#181816] px-4 py-3 font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#F4F1EA] transition hover:border-[#D9381E] hover:bg-[#D9381E] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting
            ? "EXECUTING ADAPTIVE PIPELINE..."
            : hasImage
              ? "EXECUTE REAL INFERENCE →"
              : "ROUTE TASK PATHWAY →"}
        </button>
      </form>

      {/* Typographic Complexity & Risk Footer */}
      {activeResult && (
        <div className="mt-6 grid grid-cols-2 divide-x divide-[#181816] border-t border-[#181816] pt-4">
          <div className="pr-3">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6860]">
              COMPLEXITY
            </div>
            <div className="mt-0.5 font-sans text-lg font-semibold text-[#181816]">
              {complexityPct}%{" "}
              <span className="font-mono text-[10px] uppercase text-[#6B6860]">
                ({activeResult.profile.complexity_level})
              </span>
            </div>
          </div>
          <div className="pl-3">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6860]">
              SAFETY RISK
            </div>
            <div
              className={`mt-0.5 font-sans text-lg font-semibold ${
                activeResult.risk.risk_level === "high" ||
                activeResult.risk.risk_level === "critical"
                  ? "text-[#D9381E]"
                  : "text-[#181816]"
              }`}
            >
              {riskPct}%{" "}
              <span className="font-mono text-[10px] uppercase text-[#6B6860]">
                ({activeResult.risk.risk_level})
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
