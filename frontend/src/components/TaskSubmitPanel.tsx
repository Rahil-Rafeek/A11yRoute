import React, { useEffect, useRef, useState } from "react";
import {
  ImagePlus,
  Play,
  ShieldAlert,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  BudgetTier,
  EnvironmentType,
  Modality,
  TaskRequestPayload,
} from "../types/a11yroute";

interface TaskSubmitPanelProps {
  onSubmit: (payload: TaskRequestPayload, imageFile: File | null) => Promise<void>;
  isSubmitting: boolean;
}

interface Preset {
  label: string;
  sampleImage?: SampleImageOption;
  payload: TaskRequestPayload;
}

interface SampleImageOption {
  label: string;
  url: string;
  filename: string;
  mimeType: string;
}

const SAMPLE_IMAGES: SampleImageOption[] = [
  {
    label: "Street Bus (YOLO)",
    url: "/samples/street_bus.jpg",
    filename: "street_bus.jpg",
    mimeType: "image/jpeg",
  },
  {
    label: "Medicine Label (OCR)",
    url: "/samples/medicine_label.png",
    filename: "medicine_label.png",
    mimeType: "image/png",
  },
  {
    label: "Exit Sign (OCR)",
    url: "/samples/exit_sign.png",
    filename: "exit_sign.png",
    mimeType: "image/png",
  },
  {
    label: "Blurry Frame (Escalate)",
    url: "/samples/blurry_dark_frame.png",
    filename: "blurry_dark_frame.png",
    mimeType: "image/png",
  },
];

const PRESETS: Preset[] = [
  {
    label: "Street Bus & Obstacles",
    sampleImage: SAMPLE_IMAGES[0],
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
    label: "Medicine Label Read",
    sampleImage: SAMPLE_IMAGES[1],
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
    label: "Find & Read Exit Sign",
    sampleImage: SAMPLE_IMAGES[2],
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
    label: "Blurry Escalation",
    sampleImage: SAMPLE_IMAGES[3],
    payload: {
      task_description: "Locate any chair or obstacle ahead",
      modality: "image",
      environment: "indoor",
      safety_critical: false,
      budget_tier: "balanced",
      image_metadata: { low_light: true, motion_blur: true, high_clutter: false },
    },
  },
  {
    label: "Low-Budget Blocked",
    sampleImage: SAMPLE_IMAGES[3],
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

const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const TaskSubmitPanel: React.FC<TaskSubmitPanelProps> = ({
  onSubmit,
  isSubmitting,
}) => {
  const [description, setDescription] = useState(PRESETS[0].payload.task_description);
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

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const setSelectedImage = (file: File | null) => {
    setImageError(null);
    if (!file) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setImageFile(null);
      setPreviewUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const lowerName = file.name.toLowerCase();
    const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!hasValidExt && !file.type.startsWith("image/")) {
      setImageError("Unsupported file type. Use .jpg, .jpeg, .png, or .webp.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError("Image exceeds 10 MB size limit.");
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const loadSampleImage = async (sample: SampleImageOption) => {
    try {
      setImageError(null);
      const resp = await fetch(sample.url);
      if (!resp.ok) {
        throw new Error(`Failed to fetch sample image (${resp.status})`);
      }
      const blob = await resp.blob();
      const file = new File([blob], sample.filename, { type: sample.mimeType });
      setSelectedImage(file);
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : "Could not load sample image."
      );
    }
  };

  const applyPreset = async (preset: Preset) => {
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
    if (preset.sampleImage) {
      await loadSampleImage(preset.sampleImage);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setSelectedImage(file);
    }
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
    await onSubmit(payload, imageFile);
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
            Attach a real visual frame or submit metadata to run adaptive routing.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Live Vision + OCR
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
            rows={2}
            required
            minLength={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what the user needs to perceive or verify..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
          />
        </div>

        {/* Image Upload Dropzone + Quick-Load Samples */}
        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="image-upload-input"
              className="text-xs font-medium text-slate-300"
            >
              Visual Input Frame (Optional · .jpg, .png, .webp)
            </label>
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500">
                Quick-load:
              </span>
              {SAMPLE_IMAGES.map((sample) => (
                <button
                  key={sample.filename}
                  type="button"
                  onClick={() => loadSampleImage(sample)}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-medium text-cyan-300 transition hover:border-cyan-500/60 hover:bg-slate-800"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-lg border border-dashed p-3 transition ${
              isDragging
                ? "border-cyan-400 bg-cyan-950/30"
                : "border-slate-700 bg-slate-950/70"
            }`}
          >
            <input
              ref={fileInputRef}
              id="image-upload-input"
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={(e) => setSelectedImage(e.target.files?.[0] ?? null)}
              className="sr-only"
            />

            {previewUrl && imageFile ? (
              <div className="flex items-center gap-3">
                <img
                  src={previewUrl}
                  alt={`Preview of ${imageFile.name}`}
                  className="h-16 w-24 shrink-0 rounded-md border border-slate-700 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white">
                    {imageFile.name}
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">
                    {(imageFile.size / 1024).toFixed(1)} KB · ready for real inference
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200 hover:border-cyan-500/50"
                    >
                      <Upload className="h-3 w-3" aria-hidden="true" />
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedImage(null)}
                      className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-950/30 px-2 py-0.5 text-[11px] text-rose-300 hover:bg-rose-950/60"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-2 text-center">
                <ImagePlus className="mb-1.5 h-5 w-5 text-slate-400" aria-hidden="true" />
                <p className="text-xs text-slate-300">
                  Drag &amp; drop an image here, or{" "}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="font-semibold text-cyan-400 underline hover:text-cyan-300"
                  >
                    browse files
                  </button>
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Without an image, vision/OCR stages report missing_input honestly.
                </p>
              </div>
            )}
          </div>
          {imageError && (
            <p role="alert" className="mt-1.5 text-xs text-rose-400">
              {imageError}
            </p>
          )}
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
          {isSubmitting
            ? "Running Adaptive Pipeline..."
            : imageFile
              ? "Route & Run Real Inference"
              : "Profile & Route Task"}
        </button>
      </form>
    </section>
  );
};
