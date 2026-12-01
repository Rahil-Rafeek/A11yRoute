import React, { useState } from "react";
import { Play, ShieldAlert, Sliders, Sparkles } from "lucide-react";
import type {
  BudgetTier,
  EnvironmentType,
  Modality,
  TaskRequestPayload,
} from "../types/a11yroute";

interface TaskSubmitPanelProps {
  onSubmit: (payload: TaskRequestPayload) => Promise<void>;
  isSubmitting: boolean;
}

interface Preset {
  label: string;
  payload: TaskRequestPayload;
}

const PRESETS: Preset[] = [
  {
    label: "Indoor Obstacle Check",
    payload: {
      task_description: "Locate any chair, table, or door ahead in the room",
      modality: "image",
      environment: "indoor",
      safety_critical: false,
      budget_tier: "balanced",
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
  {
    label: "Medicine Label Read",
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
    label: "Find & Read Sign",
    payload: {
      task_description: "Find the exit door ahead and read the room sign next to it",
      modality: "image",
      environment: "indoor",
      safety_critical: false,
      budget_tier: "balanced",
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
  {
    label: "Night Crosswalk Safety",
    payload: {
      task_description:
        "Explain if it is safe to cross this intersection with approaching cars and read the pedestrian sign",
      modality: "video_frame",
      environment: "street_crossing",
      safety_critical: true,
      budget_tier: "high",
      image_metadata: { low_light: true, motion_blur: true, high_clutter: true },
    },
  },
  {
    label: "Low-Budget Crosswalk",
    payload: {
      task_description:
        "Explain if the street crosswalk ahead is safe with vehicles nearby",
      modality: "image",
      environment: "street_crossing",
      safety_critical: true,
      budget_tier: "low",
      image_metadata: { low_light: false, motion_blur: false, high_clutter: false },
    },
  },
];

export const TaskSubmitPanel: React.FC<TaskSubmitPanelProps> = ({
  onSubmit,
  isSubmitting,
}) => {
  const [description, setDescription] = useState(PRESETS[0].payload.task_description);
  const [modality, setModality] = useState<Modality>("image");
  const [environment, setEnvironment] = useState<EnvironmentType>("indoor");
  const [budgetTier, setBudgetTier] = useState<BudgetTier>("balanced");
  const [safetyCritical, setSafetyCritical] = useState(false);
  const [lowLight, setLowLight] = useState(false);
  const [motionBlur, setMotionBlur] = useState(false);
  const [highClutter, setHighClutter] = useState(false);
  const [customLatency, setCustomLatency] = useState("");
  const [customCost, setCustomCost] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const applyPreset = (preset: Preset) => {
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
    if (customLatency.trim()) {
      payload.max_latency_ms = Number(customLatency);
    }
    if (customCost.trim()) {
      payload.max_cost_units = Number(customCost);
    }
    await onSubmit(payload);
  };

  return (
    <section
      aria-labelledby="task-submit-heading"
      className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="task-submit-heading" className="text-base font-semibold text-white">
            Task Submission &amp; Constraint Profiler
          </h2>
          <p className="text-xs text-slate-400">
            Submit an assistive-technology request to inspect dynamic pathway selection.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Live FastAPI Routing
        </span>
      </div>

      <div className="mb-4">
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-400">
          Scenario Presets
        </p>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset)}
              className="rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:bg-slate-800 hover:text-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="task-description"
            className="mb-1.5 block text-xs font-medium text-slate-300"
          >
            Assistive Task Description
          </label>
          <textarea
            id="task-description"
            rows={3}
            required
            minLength={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what the user needs to perceive or verify..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="modality" className="mb-1 block text-xs font-medium text-slate-300">
              Modality
            </label>
            <select
              id="modality"
              value={modality}
              onChange={(e) => setModality(e.target.value as Modality)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
            >
              <option value="image">Image Frame</option>
              <option value="video_frame">Video Stream Frame</option>
              <option value="image_text">Image + User Query</option>
              <option value="text">Text Only</option>
            </select>
          </div>

          <div>
            <label htmlFor="environment" className="mb-1 block text-xs font-medium text-slate-300">
              Environment
            </label>
            <select
              id="environment"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value as EnvironmentType)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
            >
              <option value="indoor">Indoor</option>
              <option value="outdoor">Outdoor</option>
              <option value="street_crossing">Street Crossing</option>
              <option value="document">Document / Label</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>

          <div>
            <label htmlFor="budget-tier" className="mb-1 block text-xs font-medium text-slate-300">
              Compute Budget Tier
            </label>
            <select
              id="budget-tier"
              value={budgetTier}
              onChange={(e) => setBudgetTier(e.target.value as BudgetTier)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
            >
              <option value="low">Low (250 ms / 2.0 cost)</option>
              <option value="balanced">Balanced (800 ms / 5.0 cost)</option>
              <option value="high">High (2500 ms / 12.0 cost)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
            <input
              type="checkbox"
              checked={safetyCritical}
              onChange={(e) => setSafetyCritical(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-amber-500 focus:ring-amber-500"
            />
            <ShieldAlert className="h-4 w-4 text-amber-400" aria-hidden="true" />
            Safety-Critical Task
          </label>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300"
          >
            <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
            {showAdvanced ? "Hide" : "Show"} Visual Metadata &amp; Overrides
          </button>
        </div>

        {showAdvanced && (
          <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/80 p-3">
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={lowLight}
                  onChange={(e) => setLowLight(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                />
                Low Light
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={motionBlur}
                  onChange={(e) => setMotionBlur(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                />
                Motion Blur
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={highClutter}
                  onChange={(e) => setHighClutter(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                />
                High Clutter
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="max-latency" className="mb-1 block text-xs text-slate-400">
                  Override Max Latency (ms)
                </label>
                <input
                  id="max-latency"
                  type="number"
                  min={50}
                  max={30000}
                  value={customLatency}
                  onChange={(e) => setCustomLatency(e.target.value)}
                  placeholder="Optional (e.g. 200)"
                  className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="max-cost" className="mb-1 block text-xs text-slate-400">
                  Override Max Cost Units
                </label>
                <input
                  id="max-cost"
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={100}
                  value={customCost}
                  onChange={(e) => setCustomCost(e.target.value)}
                  placeholder="Optional (e.g. 3.5)"
                  className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting || description.trim().length < 3}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-600 px-4 py-2.5 text-sm font-semibold text-white shadow transition hover:bg-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          {isSubmitting ? "Profiling & Routing Task..." : "Profile & Route Task"}
        </button>
      </form>
    </section>
  );
};

