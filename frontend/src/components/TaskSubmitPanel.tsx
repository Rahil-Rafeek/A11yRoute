import React, { useEffect, useRef, useState } from "react";
import {
  BatteryWarning,
  Compass,
  Eye,
  FileText,
  ImagePlus,
  Moon,
  Navigation,
  Play,
  ShieldAlert,
  Sliders,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  BudgetTier,
  EnvironmentType,
  Modality,
  TaskExecutionResponse,
  TaskRequestPayload,
} from "../types/a11yroute";
import { RadialGauge } from "./RadialGauge";

interface TaskSubmitPanelProps {
  onSubmit: (payload: TaskRequestPayload, imageFile: File | null) => Promise<void>;
  isSubmitting: boolean;
  activeResult: TaskExecutionResponse | null;
}

interface SampleImageOption {
  label: string;
  url: string;
  filename: string;
  mimeType: string;
}

interface Preset {
  id: string;
  label: string;
  icon: "obstacle" | "ocr" | "exit" | "lowlight" | "lowbattery";
  sampleImage: SampleImageOption;
  payload: TaskRequestPayload;
}

const SAMPLE_IMAGES: Record<string, SampleImageOption> = {
  street_bus: {
    label: "Obstacle Scan",
    url: "/samples/street_bus.jpg",
    filename: "street_bus.jpg",
    mimeType: "image/jpeg",
  },
  medicine_label: {
    label: "Rx Label OCR",
    url: "/samples/medicine_label.png",
    filename: "medicine_label.png",
    mimeType: "image/png",
  },
  exit_door_scene: {
    label: "Exit Sign",
    url: "/samples/exit_door_scene.jpg",
    filename: "exit_door_scene.jpg",
    mimeType: "image/jpeg",
  },
  blurry_dark_frame: {
    label: "Low-Light Frame",
    url: "/samples/blurry_dark_frame.png",
    filename: "blurry_dark_frame.png",
    mimeType: "image/png",
  },
};

const PRESETS: Preset[] = [
  {
    id: "obstacle",
    label: "Obstacle Scan",
    icon: "obstacle",
    sampleImage: SAMPLE_IMAGES.street_bus,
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
    label: "Rx Label OCR",
    icon: "ocr",
    sampleImage: SAMPLE_IMAGES.medicine_label,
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
    label: "Exit Sign",
    icon: "exit",
    sampleImage: SAMPLE_IMAGES.exit_door_scene,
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
    label: "Low-Light Escalation",
    icon: "lowlight",
    sampleImage: SAMPLE_IMAGES.blurry_dark_frame,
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
    label: "Low-Battery Mode",
    icon: "lowbattery",
    sampleImage: SAMPLE_IMAGES.blurry_dark_frame,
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

const BUDGET_PILLS: Array<{ tier: BudgetTier; title: string; subtitle: string }> = [
  { tier: "low", title: "Low Power", subtitle: "250 ms · 2.0 u" },
  { tier: "balanced", title: "Balanced", subtitle: "800 ms · 5.0 u" },
  { tier: "high", title: "High Safety", subtitle: "2500 ms · 12.0 u" },
];

const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

type OverlayMode = "all" | "yolo" | "ocr" | "off";

function PresetIcon({ type }: { type: Preset["icon"] }) {
  switch (type) {
    case "obstacle":
      return <Compass className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />;
    case "ocr":
      return <FileText className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />;
    case "exit":
      return <Navigation className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />;
    case "lowlight":
      return <Moon className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />;
    case "lowbattery":
      return <BatteryWarning className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />;
  }
}

export const TaskSubmitPanel: React.FC<TaskSubmitPanelProps> = ({
  onSubmit,
  isSubmitting,
  activeResult,
}) => {
  const [activePresetId, setActivePresetId] = useState<string>("obstacle");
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
  const [imageDimensions, setImageDimensions] = useState<{ w: number; h: number } | null>(
    null
  );
  const [overlayMode, setOverlayMode] = useState<OverlayMode>("all");
  const [imageError, setImageError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const setSelectedImage = (file: File | null) => {
    setImageError(null);
    if (!file) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setImageFile(null);
      setPreviewUrl(null);
      setImageDimensions(null);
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
    const objectUrl = URL.createObjectURL(file);
    setImageFile(file);
    setPreviewUrl(objectUrl);
  };

  const loadSampleImage = async (sample: SampleImageOption) => {
    try {
      setImageError(null);
      const resp = await fetch(sample.url);
      if (!resp.ok) throw new Error(`Failed to fetch sample (${resp.status})`);
      const blob = await resp.blob();
      const file = new File([blob], sample.filename, { type: sample.mimeType });
      setSelectedImage(file);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "Could not load sample frame.");
    }
  };

  const applyPreset = async (preset: Preset) => {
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
    await loadSampleImage(preset.sampleImage);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) setSelectedImage(file);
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
    await onSubmit(payload, imageFile);
  };

  // Match activeResult bounding boxes to currently previewed image
  const overlayMatchesActive =
    Boolean(activeResult?.has_image) &&
    Boolean(imageFile) &&
    activeResult?.image_filename === imageFile?.name;

  const yoloBoxes = overlayMatchesActive ? activeResult?.vision_output?.detections || [] : [];
  const ocrBoxes = overlayMatchesActive ? activeResult?.ocr_output?.lines || [] : [];
  const hasAnyBoxes = yoloBoxes.length > 0 || ocrBoxes.length > 0;
  const svgW = activeResult?.image_width || imageDimensions?.w || 640;
  const svgH = activeResult?.image_height || imageDimensions?.h || 480;

  const complexityPct = activeResult
    ? Math.round(activeResult.profile.complexity_score * 100)
    : 0;
  const riskPct = activeResult ? Math.round(activeResult.risk.risk_score * 100) : 0;
  const riskTone =
    activeResult?.risk.risk_level === "critical" || activeResult?.risk.risk_level === "high"
      ? "rose"
      : activeResult?.risk.risk_level === "moderate"
        ? "amber"
        : "emerald";

  return (
    <section
      aria-labelledby="console-heading"
      className="studio-card animate-fade-slide-up flex h-full flex-col justify-between space-y-4 rounded-2xl border border-slate-800/90 p-5 shadow-2xl"
    >
      <div className="space-y-4">
        {/* Console Header */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="console-heading" className="text-sm font-semibold text-white">
              Multimodal Input &amp; Constraint Console
            </h2>
            <p className="text-[11px] text-slate-400">
              Configure frame, assistive query, and power/latency envelope.
            </p>
          </div>
          <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 font-mono text-[10px] font-medium text-cyan-300">
            LIVE RUNTIME
          </span>
        </div>

        {/* Scenario Quick-Pills */}
        <div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Quick Scenarios
          </p>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => {
              const selected = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-all ${
                    selected
                      ? "border-cyan-400/70 bg-cyan-500/15 text-cyan-100 shadow-[0_0_12px_rgba(6,182,212,0.18)]"
                      : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:text-white"
                  }`}
                >
                  <PresetIcon type={preset.icon} />
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Task Prompt */}
          <div>
            <label
              htmlFor="task-description"
              className="mb-1.5 block text-[11px] font-medium text-slate-300"
            >
              Assistive Request
            </label>
            <textarea
              id="task-description"
              rows={2}
              required
              minLength={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what the wearer needs to perceive or verify..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950/90 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 transition focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            />
          </div>

          {/* Interactive Dropzone + Live Bounding-Box Overlay */}
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="image-upload-input"
                className="text-[11px] font-medium text-slate-300"
              >
                Visual Frame (.jpg, .png, .webp)
              </label>

              {hasAnyBoxes && previewUrl && (
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-0.5">
                  <Eye className="ml-1.5 h-3 w-3 text-cyan-400" aria-hidden="true" />
                  {(["all", "yolo", "ocr", "off"] as OverlayMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setOverlayMode(mode)}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase transition ${
                        overlayMode === mode
                          ? "bg-cyan-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-xl border border-dashed p-3 transition ${
                isDragging
                  ? "border-cyan-400 bg-cyan-950/25"
                  : "border-slate-700/80 bg-slate-950/75"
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
                <div className="space-y-2.5">
                  <div className="relative mx-auto flex max-h-56 w-full items-center justify-center overflow-hidden rounded-lg border border-slate-800 bg-black/50">
                    <div className="relative inline-block max-h-56">
                      <img
                        src={previewUrl}
                        alt={`Preview of ${imageFile.name}`}
                        onLoad={(e) =>
                          setImageDimensions({
                            w: e.currentTarget.naturalWidth,
                            h: e.currentTarget.naturalHeight,
                          })
                        }
                        className="block max-h-56 w-auto max-w-full rounded-lg object-contain"
                      />

                      {/* Live SVG Bounding Box Overlay */}
                      {hasAnyBoxes && overlayMode !== "off" && (
                        <svg
                          viewBox={`0 0 ${svgW} ${svgH}`}
                          preserveAspectRatio="none"
                          className="pointer-events-none absolute inset-0 h-full w-full"
                          aria-label="Detected objects and OCR bounding boxes overlay"
                        >
                          {(overlayMode === "all" || overlayMode === "yolo") &&
                            yoloBoxes.map((det, idx) => {
                              const [x1, y1, x2, y2] = det.bbox;
                              const bw = Math.max(2, x2 - x1);
                              const bh = Math.max(2, y2 - y1);
                              const labelText = `${det.label} ${Math.round(det.confidence * 100)}%`;
                              const fontSize = Math.max(12, Math.round(svgW * 0.024));
                              const tagW = Math.max(64, labelText.length * fontSize * 0.62);
                              const tagH = fontSize + 8;
                              const tagY = y1 - tagH > 0 ? y1 - tagH : y1;

                              return (
                                <g key={`yolo-${idx}`}>
                                  <rect
                                    x={x1}
                                    y={y1}
                                    width={bw}
                                    height={bh}
                                    fill="rgba(16, 185, 129, 0.10)"
                                    stroke="#10B981"
                                    strokeWidth={Math.max(2, svgW * 0.004)}
                                    rx="4"
                                  />
                                  <rect
                                    x={x1}
                                    y={tagY}
                                    width={tagW}
                                    height={tagH}
                                    fill="#059669"
                                    rx="3"
                                  />
                                  <text
                                    x={x1 + 5}
                                    y={tagY + fontSize + 1}
                                    fill="#FFFFFF"
                                    fontSize={fontSize}
                                    fontWeight="700"
                                    fontFamily="ui-monospace, monospace"
                                  >
                                    {labelText}
                                  </text>
                                </g>
                              );
                            })}

                          {(overlayMode === "all" || overlayMode === "ocr") &&
                            ocrBoxes.map((line, idx) => {
                              const [x1, y1, x2, y2] = line.bbox;
                              const bw = Math.max(2, x2 - x1);
                              const bh = Math.max(2, y2 - y1);
                              return (
                                <g key={`ocr-${idx}`}>
                                  <rect
                                    x={x1}
                                    y={y1}
                                    width={bw}
                                    height={bh}
                                    fill="rgba(6, 182, 212, 0.12)"
                                    stroke="#06B6D4"
                                    strokeWidth={Math.max(1.5, svgW * 0.003)}
                                    strokeDasharray="6 3"
                                    rx="2"
                                  />
                                </g>
                              );
                            })}
                        </svg>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0 truncate font-mono text-slate-300">
                      {imageFile.name}{" "}
                      <span className="text-slate-500">
                        ({(imageFile.size / 1024).toFixed(1)} KB)
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:border-cyan-500/50"
                      >
                        <Upload className="h-3 w-3" aria-hidden="true" />
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedImage(null)}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-950/30 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-950/60"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Clear
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-3 text-center">
                  <ImagePlus className="mb-1.5 h-5 w-5 text-cyan-400" aria-hidden="true" />
                  <p className="text-xs text-slate-300">
                    Drop a visual frame here or{" "}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="font-semibold text-cyan-400 underline hover:text-cyan-300"
                    >
                      browse local files
                    </button>
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    Or click any Quick Scenario above to load a sample image.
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

          {/* Visual Budget Tier Pills */}
          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-slate-300">
              Compute &amp; Latency Budget Envelope
            </span>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Budget Tier">
              {BUDGET_PILLS.map((pill) => {
                const active = budgetTier === pill.tier;
                return (
                  <button
                    key={pill.tier}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setBudgetTier(pill.tier)}
                    className={`rounded-xl border px-2.5 py-2 text-left transition-all ${
                      active
                        ? "border-cyan-400/70 bg-cyan-500/15 shadow-[0_0_12px_rgba(6,182,212,0.15)]"
                        : "border-slate-800 bg-slate-950/75 hover:border-slate-700"
                    }`}
                  >
                    <div
                      className={`text-[11px] font-semibold ${
                        active ? "text-white" : "text-slate-300"
                      }`}
                    >
                      {pill.title}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {pill.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Modality & Environment */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="modality" className="mb-1 block text-[11px] text-slate-400">
                Modality
              </label>
              <select
                id="modality"
                value={modality}
                onChange={(e) => setModality(e.target.value as Modality)}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                <option value="image">Image Frame</option>
                <option value="video_frame">Video Stream</option>
                <option value="image_text">Image + Query</option>
                <option value="text">Text Only</option>
              </select>
            </div>
            <div>
              <label htmlFor="environment" className="mb-1 block text-[11px] text-slate-400">
                Environment
              </label>
              <select
                id="environment"
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as EnvironmentType)}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                <option value="indoor">Indoor</option>
                <option value="outdoor">Outdoor</option>
                <option value="street_crossing">Street Crossing</option>
                <option value="document">Document / Label</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>
          </div>

          {/* Safety Toggle + Advanced Sensors */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-950/60 px-3 py-2">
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
              className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-400 hover:text-cyan-300"
            >
              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
              {showAdvanced ? "Hide Sensors" : "Sensors & Caps"}
            </button>
          </div>

          {showAdvanced && (
            <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/85 p-3">
              <div className="flex flex-wrap gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={lowLight}
                    onChange={(e) => setLowLight(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                  />
                  Low Light
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={motionBlur}
                    onChange={(e) => setMotionBlur(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                  />
                  Motion Blur
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={highClutter}
                    onChange={(e) => setHighClutter(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                  />
                  High Clutter
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  min={50}
                  max={30000}
                  value={customLatency}
                  onChange={(e) => setCustomLatency(e.target.value)}
                  placeholder="Max ms (opt)"
                  aria-label="Override max latency ms"
                  className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                />
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={100}
                  value={customCost}
                  onChange={(e) => setCustomCost(e.target.value)}
                  placeholder="Max cost u (opt)"
                  aria-label="Override max cost units"
                  className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || description.trim().length < 3}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-950 shadow-[0_0_24px_rgba(6,182,212,0.3)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            {isSubmitting
              ? "Executing Adaptive Pathway..."
              : imageFile
                ? "Route & Run Real Inference"
                : "Profile & Route Task"}
          </button>
        </form>
      </div>

      {/* Live Complexity & Risk Radial Gauges */}
      {activeResult && (
        <div className="rounded-xl border border-slate-800/80 bg-slate-950/75 p-3.5">
          <div className="mb-2.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Telemetry Profiler</span>
            <span className="font-mono text-cyan-300">
              {activeResult.profile.task_category}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <RadialGauge
              value={complexityPct}
              label="Complexity"
              sublabel={activeResult.profile.complexity_level}
              tone="cyan"
              size={58}
            />
            <RadialGauge
              value={riskPct}
              label="Safety Risk"
              sublabel={activeResult.risk.risk_level}
              tone={riskTone}
              size={58}
            />
          </div>
        </div>
      )}
    </section>
  );
};
