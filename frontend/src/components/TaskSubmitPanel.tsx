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

const SAMPLE_IMAGES: SampleImageOption[] = [
  {
    label: "Street Bus",
    url: "/samples/street_bus.jpg",
    filename: "street_bus.jpg",
    mimeType: "image/jpeg",
  },
  {
    label: "Rx Label",
    url: "/samples/medicine_label.png",
    filename: "medicine_label.png",
    mimeType: "image/png",
  },
  {
    label: "Exit Door",
    url: "/samples/exit_door_scene.jpg",
    filename: "exit_door_scene.jpg",
    mimeType: "image/jpeg",
  },
  {
    label: "Dim Frame",
    url: "/samples/blurry_dark_frame.png",
    filename: "blurry_dark_frame.png",
    mimeType: "image/png",
  },
];

const PRESETS: Preset[] = [
  {
    id: "obstacle",
    label: "Obstacle Scan",
    icon: "obstacle",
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
    id: "ocr",
    label: "Rx Label OCR",
    icon: "ocr",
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
    id: "exit",
    label: "Exit Sign",
    icon: "exit",
    sampleImage: SAMPLE_IMAGES[2],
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
    sampleImage: SAMPLE_IMAGES[3],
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

const BUDGET_PILLS: Array<{ tier: BudgetTier; title: string; subtitle: string }> = [
  { tier: "low", title: "Low Power", subtitle: "250 ms" },
  { tier: "balanced", title: "Balanced", subtitle: "800 ms" },
  { tier: "high", title: "High Safety", subtitle: "2500 ms" },
];

const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

type OverlayMode = "all" | "yolo" | "ocr" | "off";

function PresetIcon({ type }: { type: Preset["icon"] }) {
  switch (type) {
    case "obstacle":
      return <Compass className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />;
    case "ocr":
      return <FileText className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />;
    case "exit":
      return <Navigation className="h-3.5 w-3.5 text-[#141413]" aria-hidden="true" />;
    case "lowlight":
      return <Moon className="h-3.5 w-3.5 text-[#E84A27]" aria-hidden="true" />;
    case "lowbattery":
      return <BatteryWarning className="h-3.5 w-3.5 text-[#E84A27]" aria-hidden="true" />;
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
  const isHighRisk =
    activeResult?.risk.risk_level === "critical" ||
    activeResult?.risk.risk_level === "high";

  return (
    <section
      aria-labelledby="console-heading"
      className="ceramic-panel animate-fade-slide-up flex h-full flex-col justify-between space-y-4 rounded-2xl p-5"
    >
      <div className="space-y-4">
        {/* Console Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#E2DFD7] pb-3">
          <div>
            <h2
              id="console-heading"
              className="font-display text-sm font-bold tracking-tight text-[#141413]"
            >
              01 · Input &amp; Constraint Console
            </h2>
            <p className="text-[11px] text-[#575550]">
              Optical frame, task intent, and compute budget envelope
            </p>
          </div>
          <span className="recessed-well rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#575550]">
            CONSOLE
          </span>
        </div>

        {/* Hardware-style Scenario Selector Pills */}
        <div>
          <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8A867E]">
            Scenario Presets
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
                      ? "border-[#141413] bg-[#FFFFFF] text-[#141413] shadow-sm"
                      : "border-[#DCD8CE] bg-[#EFECE6] text-[#575550] hover:border-[#8A867E] hover:text-[#141413]"
                  }`}
                >
                  <PresetIcon type={preset.icon} />
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Task Description on Recessed Well */}
          <div>
            <label
              htmlFor="task-description"
              className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8A867E]"
            >
              Assistive Prompt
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
              className="w-full rounded-xl border border-[#DCD8CE] bg-[#EFECE6] px-3 py-2 text-xs text-[#141413] placeholder-[#8A867E] transition focus:border-[#141413] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>

          {/* Interactive Optical Viewport */}
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="image-upload-input"
                className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8A867E]"
              >
                Optical Viewport
              </label>

              {hasAnyBoxes && previewUrl && (
                <div className="recessed-well inline-flex items-center gap-0.5 rounded-lg p-0.5">
                  <Eye className="ml-1.5 mr-1 h-3 w-3 text-[#575550]" aria-hidden="true" />
                  {(["all", "yolo", "ocr", "off"] as OverlayMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setOverlayMode(mode)}
                      className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase transition ${
                        overlayMode === mode
                          ? "bg-[#141413] text-[#FFFFFF]"
                          : "text-[#575550] hover:text-[#141413]"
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
              className={`relative rounded-xl border p-3 transition ${
                isDragging
                  ? "border-[#E84A27] bg-[#FFEDD5]/40"
                  : "border-[#DCD8CE] bg-[#EFECE6]"
              }`}
            >
              {/* Precision Corner Registration Ticks */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-1.5 top-1.5 font-mono text-[10px] leading-none text-[#8A867E]"
              >
                +
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-1.5 top-1.5 font-mono text-[10px] leading-none text-[#8A867E]"
              >
                +
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1.5 left-1.5 font-mono text-[10px] leading-none text-[#8A867E]"
              >
                +
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1.5 right-1.5 font-mono text-[10px] leading-none text-[#8A867E]"
              >
                +
              </span>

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
                  <div className="relative mx-auto flex max-h-52 w-full items-center justify-center overflow-hidden rounded-lg border border-[#DCD8CE] bg-[#141413]">
                    <div className="relative inline-block max-h-52">
                      <img
                        src={previewUrl}
                        alt={`Optical preview of ${imageFile.name}`}
                        onLoad={(e) =>
                          setImageDimensions({
                            w: e.currentTarget.naturalWidth,
                            h: e.currentTarget.naturalHeight,
                          })
                        }
                        className="block max-h-52 w-auto max-w-full object-contain"
                      />

                      {hasAnyBoxes && overlayMode !== "off" && (
                        <svg
                          viewBox={`0 0 ${svgW} ${svgH}`}
                          preserveAspectRatio="none"
                          className="pointer-events-none absolute inset-0 h-full w-full"
                          aria-label="Live object and OCR bounding boxes overlay"
                        >
                          {(overlayMode === "all" || overlayMode === "yolo") &&
                            yoloBoxes.map((det, idx) => {
                              const [x1, y1, x2, y2] = det.bbox;
                              const bw = Math.max(2, x2 - x1);
                              const bh = Math.max(2, y2 - y1);
                              const labelText = `${det.label} ${Math.round(det.confidence * 100)}%`;
                              const fontSize = Math.max(12, Math.round(svgW * 0.024));
                              const tagW = Math.max(66, labelText.length * fontSize * 0.62);
                              const tagH = fontSize + 8;
                              const tagY = y1 - tagH > 0 ? y1 - tagH : y1;

                              return (
                                <g key={`yolo-${idx}`}>
                                  <rect
                                    x={x1}
                                    y={y1}
                                    width={bw}
                                    height={bh}
                                    fill="rgba(21, 128, 61, 0.14)"
                                    stroke="#15803D"
                                    strokeWidth={Math.max(2.2, svgW * 0.004)}
                                    rx="3"
                                  />
                                  <rect
                                    x={x1}
                                    y={tagY}
                                    width={tagW}
                                    height={tagH}
                                    fill="#15803D"
                                    rx="2"
                                  />
                                  <text
                                    x={x1 + 5}
                                    y={tagY + fontSize + 1}
                                    fill="#FFFFFF"
                                    fontSize={fontSize}
                                    fontWeight="600"
                                    fontFamily="IBM Plex Mono, monospace"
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
                                    fill="rgba(29, 78, 216, 0.14)"
                                    stroke="#1D4ED8"
                                    strokeWidth={Math.max(1.8, svgW * 0.0035)}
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
                    <span className="min-w-0 truncate font-mono text-[#141413]">
                      {imageFile.name}{" "}
                      <span className="text-[#8A867E]">
                        ({(imageFile.size / 1024).toFixed(1)} KB)
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-md border border-[#DCD8CE] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#141413] hover:border-[#141413]"
                      >
                        <Upload className="h-3 w-3" aria-hidden="true" />
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedImage(null)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#FED7AA] bg-[#FFEDD5] px-2 py-1 text-[11px] font-medium text-[#E84A27] hover:bg-[#FED7AA]/70"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Clear
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-3 text-center">
                  <ImagePlus className="mb-1.5 h-5 w-5 text-[#575550]" aria-hidden="true" />
                  <p className="text-xs text-[#575550]">
                    Drop image frame or{" "}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="font-semibold text-[#141413] underline decoration-[#E84A27] underline-offset-2 hover:text-[#E84A27]"
                    >
                      browse files
                    </button>
                  </p>
                  <div className="mt-2 flex flex-wrap justify-center gap-1">
                    {SAMPLE_IMAGES.map((sample) => (
                      <button
                        key={sample.filename}
                        type="button"
                        onClick={() => loadSampleImage(sample)}
                        className="rounded border border-[#DCD8CE] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[10px] text-[#575550] hover:border-[#141413] hover:text-[#141413]"
                      >
                        {sample.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {imageError && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-[#E84A27]">
                {imageError}
              </p>
            )}
          </div>

          {/* Tactile Compute Budget Selector */}
          <div>
            <span className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8A867E]">
              Compute Budget Selector
            </span>
            <div
              className="recessed-well grid grid-cols-3 gap-1 rounded-xl p-1"
              role="radiogroup"
              aria-label="Compute budget tier"
            >
              {BUDGET_PILLS.map((pill) => {
                const active = budgetTier === pill.tier;
                return (
                  <button
                    key={pill.tier}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setBudgetTier(pill.tier)}
                    className={`rounded-lg px-2 py-1.5 text-center transition-all ${
                      active
                        ? "bg-[#FFFFFF] text-[#141413] shadow-sm ring-1 ring-[#141413]/15"
                        : "text-[#575550] hover:text-[#141413]"
                    }`}
                  >
                    <div className="text-[11px] font-semibold">{pill.title}</div>
                    <div className="font-mono text-[10px] text-[#8A867E]">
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
              <label
                htmlFor="modality"
                className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8A867E]"
              >
                Modality
              </label>
              <select
                id="modality"
                value={modality}
                onChange={(e) => setModality(e.target.value as Modality)}
                className="w-full rounded-lg border border-[#DCD8CE] bg-[#EFECE6] px-2.5 py-1.5 text-xs font-medium text-[#141413] focus:border-[#141413] focus:bg-[#FFFFFF] focus:outline-none"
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
                className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8A867E]"
              >
                Environment
              </label>
              <select
                id="environment"
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as EnvironmentType)}
                className="w-full rounded-lg border border-[#DCD8CE] bg-[#EFECE6] px-2.5 py-1.5 text-xs font-medium text-[#141413] focus:border-[#141413] focus:bg-[#FFFFFF] focus:outline-none"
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
          <div className="recessed-well flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#141413]">
              <input
                type="checkbox"
                checked={safetyCritical}
                onChange={(e) => setSafetyCritical(e.target.checked)}
                className="h-4 w-4 rounded border-[#8A867E] text-[#E84A27] focus:ring-[#E84A27]"
              />
              <ShieldAlert className="h-4 w-4 text-[#E84A27]" aria-hidden="true" />
              Safety-Critical Task
            </label>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase text-[#575550] hover:text-[#141413]"
            >
              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
              {showAdvanced ? "Hide Sensors" : "Sensors & Caps"}
            </button>
          </div>

          {showAdvanced && (
            <div className="recessed-well space-y-2.5 rounded-xl p-3">
              <div className="flex flex-wrap gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-[#141413]">
                  <input
                    type="checkbox"
                    checked={lowLight}
                    onChange={(e) => setLowLight(e.target.checked)}
                  />
                  Low Light
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-[#141413]">
                  <input
                    type="checkbox"
                    checked={motionBlur}
                    onChange={(e) => setMotionBlur(e.target.checked)}
                  />
                  Motion Blur
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-[#141413]">
                  <input
                    type="checkbox"
                    checked={highClutter}
                    onChange={(e) => setHighClutter(e.target.checked)}
                  />
                  High Clutter
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={50}
                  max={30000}
                  value={customLatency}
                  onChange={(e) => setCustomLatency(e.target.value)}
                  placeholder="Max ms (opt)"
                  aria-label="Override max latency ms"
                  className="w-full rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs text-[#141413]"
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
                  className="w-full rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs text-[#141413]"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || description.trim().length < 3}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#141413] px-4 py-2.5 font-display text-xs font-bold uppercase tracking-wider text-[#FFFFFF] shadow-sm transition hover:bg-[#E84A27] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            {isSubmitting
              ? "Executing Neural Pathway..."
              : imageFile
                ? "Route & Run Real Inference"
                : "Profile & Route Task"}
          </button>
        </form>
      </div>

      {/* Horizontal Complexity & Safety Risk Telemetry Bars */}
      {activeResult && (
        <div className="recessed-well space-y-2.5 rounded-xl p-3.5">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#575550]">
            <span>Telemetry Profiler</span>
            <span className="font-semibold text-[#141413]">
              {activeResult.profile.task_category}
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#141413]">Complexity</span>
              <span className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                {complexityPct}% ({activeResult.profile.complexity_level})
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#DCD8CE]">
              <div
                className="h-full rounded-full bg-[#1D4ED8] transition-all duration-500"
                style={{ width: `${complexityPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#141413]">Safety Risk</span>
              <span
                className={`font-mono text-[11px] font-semibold ${
                  isHighRisk ? "text-[#E84A27]" : "text-[#15803D]"
                }`}
              >
                {riskPct}% ({activeResult.risk.risk_level})
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#DCD8CE]">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  isHighRisk ? "bg-[#E84A27]" : "bg-[#15803D]"
                }`}
                style={{ width: `${riskPct}%` }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
