import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import type {
  SystemMetrics,
  TaskExecutionResponse,
  TaskRequestPayload,
} from "../types/a11yroute";
import {
  formatHumanSpokenGuidance,
  sanitizeForSpeech,
} from "../utils/speechGuidance";
import { ArchitecturePipelineBar } from "./ArchitecturePipelineBar";
import { AudioSavingsPanel } from "./AudioSavingsPanel";
import { RoutingLedgerPanel } from "./RoutingLedgerPanel";
import { SpatialMiniRadar } from "./SpatialMiniRadar";

export interface TestCaseScenarioSpec {
  id: string;
  title: string;
  subtitle: string;
  badgeText: string;
  sampleUrl: string;
  sampleFilename: string;
  payload: TaskRequestPayload;
}

export const TEST_CASE_SCENARIOS: TestCaseScenarioSpec[] = [
  {
    id: "street_crosswalk",
    title: "01 · Street Crosswalk",
    subtitle: "Instant local YOLOWorld hazard detection · skips Cloud VLM",
    badgeText: "800ms cap",
    sampleUrl: "/samples/street_bus.jpg",
    sampleFilename: "street_bus.jpg",
    payload: {
      task_description: "Check crosswalk ahead for vehicles and traffic signs",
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
    subtitle: "PP-OCRv4 label scan + confidence gate / VLM verification",
    badgeText: "800ms cap",
    sampleUrl: "/samples/medicine_label.png",
    sampleFilename: "medicine_label.png",
    payload: {
      task_description: "Read medicine name and dosage instructions carefully",
      modality: "image",
      environment: "document",
      safety_critical: true,
      budget_tier: "balanced",
      max_latency_ms: 800,
      max_cost_units: 5.0,
      source: "static",
      image_metadata: { low_light: true, motion_blur: false, high_clutter: false },
    },
  },
  {
    id: "low_battery",
    title: "03 · Low-Battery Mode",
    subtitle: "Strict 250ms budget pruning · Cloud VLM blocked",
    badgeText: "250ms cap",
    sampleUrl: "/samples/blurry_dark_frame.png",
    sampleFilename: "blurry_dark_frame.png",
    payload: {
      task_description: "Urgent obstacle check under low battery",
      modality: "image",
      environment: "indoor",
      safety_critical: false,
      budget_tier: "low",
      max_latency_ms: 250,
      max_cost_units: 2.0,
      source: "static",
      image_metadata: { low_light: true, motion_blur: false, high_clutter: false },
    },
  },
  {
    id: "exit_sign",
    title: "04 · Emergency Exit Sign",
    subtitle: "Local YOLOWorld + PP-OCRv4 detect-then-read cascade",
    badgeText: "800ms cap",
    sampleUrl: "/samples/exit_door_scene.jpg",
    sampleFilename: "exit_door_scene.jpg",
    payload: {
      task_description: "Locate and read emergency exit sign direction",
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
    subtitle: "Low-visibility multimodal reasoning & safety verification",
    badgeText: "2500ms cap",
    sampleUrl: "/samples/crowded_rain_scene.jpg",
    sampleFilename: "crowded_rain_scene.jpg",
    payload: {
      task_description:
        "Describe crowded unclear intersection hazards and read any crossing signs",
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

type OverlayMode = "all" | "yolo" | "ocr" | "off";

interface TestScenariosSectionProps {
  metrics: SystemMetrics | null;
  onTelemetryUpdated?: () => void;
  onSpeakingChange?: (speaking: boolean) => void;
}

export const TestScenariosSection: React.FC<TestScenariosSectionProps> = ({
  metrics,
  onTelemetryUpdated,
  onSpeakingChange,
}) => {
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    TEST_CASE_SCENARIOS[0].id
  );
  const [scenarioResult, setScenarioResult] = useState<TaskExecutionResponse | null>(
    null
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [activeFileName, setActiveFileName] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>("all");

  const [autoSpeak, setAutoSpeak] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const speechSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;

  const reqTokenRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const autoSpeakRef = useRef(autoSpeak);
  autoSpeakRef.current = autoSpeak;
  const onTelemetryRef = useRef(onTelemetryUpdated);
  onTelemetryRef.current = onTelemetryUpdated;
  const onSpeakingRef = useRef(onSpeakingChange);
  onSpeakingRef.current = onSpeakingChange;

  const updateSpeakingState = useCallback((next: boolean) => {
    setIsSpeaking(next);
    onSpeakingRef.current?.(next);
  }, []);

  const speakScenarioGuidance = useCallback(
    (text: string) => {
      const clean = sanitizeForSpeech(text);
      if (!speechSupported || !clean) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = 1.0;
      utterance.onstart = () => updateSpeakingState(true);
      utterance.onend = () => updateSpeakingState(false);
      utterance.onerror = () => updateSpeakingState(false);
      updateSpeakingState(true);
      window.speechSynthesis.speak(utterance);
    },
    [speechSupported, updateSpeakingState]
  );

  const runScenario = useCallback(
    async (scenario: TestCaseScenarioSpec) => {
      activeAbortRef.current?.abort();
      const clickToken = ++reqTokenRef.current;
      const controller = new AbortController();
      activeAbortRef.current = controller;

      let didTimeout = false;
      const timeoutId = window.setTimeout(() => {
        didTimeout = true;
        controller.abort();
      }, 12000);

      setSelectedScenarioId(scenario.id);
      setIsRunning(true);
      setBackendError(null);

      // Cancel any ongoing previous scenario speech before running newly clicked scenario
      if (speechSupported) {
        window.speechSynthesis.cancel();
      }
      updateSpeakingState(false);

      try {
        const sampleRes = await fetch(scenario.sampleUrl, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!sampleRes.ok) {
          throw new Error(
            `Sample image '${scenario.sampleUrl}' returned HTTP ${sampleRes.status}.`
          );
        }
        const sampleBlob = await sampleRes.blob();
        if (!sampleBlob || sampleBlob.size === 0) {
          throw new Error(`Sample image '${scenario.sampleUrl}' is empty.`);
        }
        const fallbackMime = scenario.sampleFilename.toLowerCase().endsWith(".png")
          ? "image/png"
          : "image/jpeg";
        const sampleFile = new File([sampleBlob], scenario.sampleFilename, {
          type: sampleBlob.type || fallbackMime,
        });

        if (didTimeout) {
          throw new Error("Scenario request timed out after 12s.");
        }
        if (clickToken !== reqTokenRef.current || controller.signal.aborted) return;

        if (previewUrlRef.current) {
          URL.revokeObjectURL(previewUrlRef.current);
        }
        const objectUrl = URL.createObjectURL(sampleFile);
        previewUrlRef.current = objectUrl;
        setPreviewUrl(objectUrl);
        setActiveFileName(sampleFile.name);

        const explicitPayload: TaskRequestPayload = {
          task_description: scenario.payload.task_description,
          modality: scenario.payload.modality,
          environment: scenario.payload.environment,
          safety_critical: scenario.payload.safety_critical,
          budget_tier: scenario.payload.budget_tier,
          max_latency_ms: scenario.payload.max_latency_ms ?? 2500,
          max_cost_units: scenario.payload.max_cost_units,
          source: "static",
          offline_mode: false,
          image_metadata: {
            low_light: Boolean(scenario.payload.image_metadata?.low_light),
            motion_blur: Boolean(scenario.payload.image_metadata?.motion_blur),
            high_clutter: Boolean(scenario.payload.image_metadata?.high_clutter),
          },
        };

        const result = await api.routeTaskWithImage(explicitPayload, sampleFile, {
          signal: controller.signal,
          timeoutMs: 12000,
        });
        if (didTimeout) {
          throw new Error("Scenario inference timed out after 12s.");
        }
        if (clickToken !== reqTokenRef.current || controller.signal.aborted) return;

        const rawGuidance =
          (result as TaskExecutionResponse & { spoken_guidance?: string })
            .spoken_guidance || formatHumanSpokenGuidance(result);
        const cleanGuidance = sanitizeForSpeech(rawGuidance);
        setScenarioResult(result);
        setIsRunning(false);
        onTelemetryRef.current?.();

        if (autoSpeakRef.current && cleanGuidance.length > 0) {
          speakScenarioGuidance(cleanGuidance);
        }
      } catch (err) {
        const isSupersededAbort =
          !didTimeout &&
          (clickToken !== reqTokenRef.current ||
            (err instanceof DOMException && err.name === "AbortError"));
        if (!isSupersededAbort && (didTimeout || clickToken === reqTokenRef.current)) {
          setBackendError(
            didTimeout
              ? `Scenario timed out after 12s for ${scenario.title}. Click Retry or check the backend.`
              : err instanceof Error
                ? err.message
                : "Scenario execution failed."
          );
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (activeAbortRef.current === controller) {
          activeAbortRef.current = null;
        }
        if (clickToken === reqTokenRef.current || activeAbortRef.current === null) {
          setIsRunning(false);
        }
      }
    },
    [speechSupported, speakScenarioGuidance, updateSpeakingState]
  );

  // Auto-select & execute Scenario 01 on mount, clean up URLs & speech on unmount
  useEffect(() => {
    void runScenario(TEST_CASE_SCENARIOS[0]);
    return () => {
      reqTokenRef.current += 1;
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      if (speechSupported) {
        window.speechSynthesis.cancel();
      }
      onSpeakingRef.current?.(false);
    };
  }, [runScenario, speechSupported]);

  const handleChangeAutoSpeak = (next: boolean) => {
    setAutoSpeak(next);
    if (!next && speechSupported) {
      window.speechSynthesis.cancel();
      updateSpeakingState(false);
    }
  };

  const humanGuidance = scenarioResult
    ? formatHumanSpokenGuidance(scenarioResult)
    : null;

  const handleToggleSpeak = () => {
    if (!speechSupported || !humanGuidance) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      updateSpeakingState(false);
      return;
    }
    speakScenarioGuidance(humanGuidance);
  };

  const selectedSpec =
    TEST_CASE_SCENARIOS.find((s) => s.id === selectedScenarioId) ||
    TEST_CASE_SCENARIOS[0];

  const overlayMatches =
    Boolean(scenarioResult?.has_image) &&
    Boolean(activeFileName) &&
    scenarioResult?.image_filename === activeFileName;
  const yoloBoxes = overlayMatches
    ? scenarioResult?.vision_output?.detections || []
    : [];
  const ocrBoxes = overlayMatches ? scenarioResult?.ocr_output?.lines || [] : [];
  const hasAnyBoxes = yoloBoxes.length > 0 || ocrBoxes.length > 0;
  const svgW = scenarioResult?.image_width || 640;
  const svgH = scenarioResult?.image_height || 480;

  return (
    <section
      aria-labelledby="test-scenarios-heading"
      className="mx-auto max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:px-8"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-mono text-xs font-medium uppercase tracking-wider text-emerald-400">
            Section 02 · Interactive Test Case Suite
          </span>
          <h2
            id="test-scenarios-heading"
            className="mt-1 font-sans text-3xl font-bold tracking-tight text-white"
          >
            5 Assistive Routing Scenarios
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full border border-white/[0.08] bg-[#11131A] px-3.5 py-1.5 font-mono text-xs text-slate-300">
            {isRunning
              ? `Running ${selectedSpec.title}...`
              : scenarioResult
                ? `Active Path: ${scenarioResult.plan.pathway_name}`
                : `Ready: ${selectedSpec.title}`}
          </span>
          <button
            type="button"
            onClick={() => void runScenario(selectedSpec)}
            disabled={isRunning}
            className="rounded-xl bg-emerald-500 px-4 py-2 font-sans text-xs font-semibold text-slate-950 transition-all duration-150 hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRunning ? "Running Scenario..." : "Run Scenario"}
          </button>
        </div>
      </div>

      {/* Interactive 6-Node 3D Flowchart */}
      <ArchitecturePipelineBar result={scenarioResult} isSubmitting={isRunning} />

      <div className="perspective-[1200px] grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Panel: All 5 Always-Clickable Interactive Scenario Cards */}
        <div className="spatial-card-3d flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-4">
          <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
            <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-white">
              1. Select Test Scenario (5)
            </h3>
            <span className="font-mono text-[11px] text-emerald-400">
              Instant Run
            </span>
          </div>

          <div className="space-y-2.5">
            {TEST_CASE_SCENARIOS.map((scn) => {
              const selected = scn.id === selectedScenarioId;
              return (
                <button
                  key={scn.id}
                  type="button"
                  onClick={() => void runScenario(scn)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-all duration-150 hover:border-white/25 active:scale-[0.98] ${
                    selected
                      ? "border-emerald-500/60 bg-emerald-500/12"
                      : "border-white/[0.08] bg-[#08090D]"
                  }`}
                >
                  <div className="min-w-0 flex-1 break-words">
                    <div className="font-sans text-xs font-semibold text-white">
                      {scn.title}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-slate-400">
                      {scn.subtitle}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10px]">
                      <span className="rounded bg-white/5 px-1.5 py-0.5 text-slate-300">
                        {scn.badgeText}
                      </span>
                      {scn.payload.safety_critical && (
                        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-300">
                          safety_critical
                        </span>
                      )}
                      {scn.payload.image_metadata?.low_light && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                          low_light
                        </span>
                      )}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg px-2.5 py-1 font-mono text-[10px] font-semibold ${
                      selected
                        ? "bg-emerald-500 text-slate-950"
                        : "bg-white/5 text-slate-300"
                    }`}
                  >
                    {selected && isRunning ? "Running" : "Run →"}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Scenario Metadata Summary */}
          <div className="mt-4 min-w-0 break-words rounded-xl border border-white/[0.08] bg-[#08090D] p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Active Prompt &amp; Parameters
            </div>
            <p className="mt-1.5 font-sans text-xs text-white">
              &ldquo;{selectedSpec.payload.task_description}&rdquo;
            </p>
            <div className="mt-2 flex flex-wrap gap-2 font-mono text-[10px] text-slate-400">
              <span>env: {selectedSpec.payload.environment}</span>
              <span>·</span>
              <span>budget: {selectedSpec.payload.max_latency_ms}ms</span>
            </div>
          </div>

          {backendError && (
            <div
              role="alert"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 break-words rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 font-mono text-xs text-rose-300"
            >
              <span>Backend error: {backendError}</span>
              <button
                type="button"
                onClick={() => void runScenario(selectedSpec)}
                className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30"
              >
                Retry
              </button>
            </div>
          )}
        </div>

        {/* Right Panel: Dedicated Scenario Preview + Vision Cone + Nodes + Guidance */}
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* Top Split: Visual Preview + 3D Vision Cone & Spoken Output */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
            {/* Preview Image + Bounding Boxes + 3D Vision Cone */}
            <div className="spatial-card-3d flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 md:col-span-6">
              <div className="mb-3 flex items-center justify-between border-b border-white/[0.08] pb-2.5">
                <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-white">
                  2. Scenario Frame &amp; 3D Cone
                </h3>
                <span className="font-mono text-[11px] text-emerald-400">
                  {scenarioResult?.image_width && scenarioResult?.image_height
                    ? `${scenarioResult.image_width}×${scenarioResult.image_height}`
                    : "Sample Frame"}
                </span>
              </div>

              {backendError && (
                <div
                  role="alert"
                  className="mb-3 flex flex-wrap items-center justify-between gap-2 break-words rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 font-mono text-xs text-rose-300"
                >
                  <span>{backendError}</span>
                  <button
                    type="button"
                    onClick={() => void runScenario(selectedSpec)}
                    className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30"
                  >
                    Retry
                  </button>
                </div>
              )}

              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[#08090D]">
                {previewUrl ? (
                  <div className="relative flex h-full w-full items-center justify-center bg-[#08090D]">
                    <img
                      src={previewUrl}
                      alt={selectedSpec.title}
                      className="max-h-full max-w-full object-contain"
                    />
                    {hasAnyBoxes && overlayMode !== "off" && (
                      <svg
                        viewBox={`0 0 ${svgW} ${svgH}`}
                        preserveAspectRatio="xMidYMid meet"
                        className="pointer-events-none absolute inset-0 h-full w-full"
                        aria-label="Scenario detection bounding boxes"
                      >
                        {(overlayMode === "all" || overlayMode === "yolo") &&
                          yoloBoxes.map((det, idx) => {
                            const [x1, y1, x2, y2] = det.bbox;
                            const bw = Math.max(2, x2 - x1);
                            const bh = Math.max(2, y2 - y1);
                            const labelText = `${det.label.toUpperCase()} ${Math.round(
                              det.confidence * 100
                            )}%`;
                            const fontSize = Math.max(12, Math.round(svgW * 0.024));
                            const tagW = Math.max(
                              70,
                              labelText.length * fontSize * 0.64
                            );
                            const tagH = fontSize + 8;
                            const tagY = y1 - tagH > 0 ? y1 - tagH : y1;
                            return (
                              <g key={`scn-yolo-${idx}`}>
                                <rect
                                  x={x1}
                                  y={y1}
                                  width={bw}
                                  height={bh}
                                  rx="4"
                                  fill="rgba(244, 63, 94, 0.14)"
                                  stroke="#F43F5E"
                                  strokeWidth={Math.max(2.5, svgW * 0.004)}
                                />
                                <rect
                                  x={x1}
                                  y={tagY}
                                  width={tagW}
                                  height={tagH}
                                  rx="3"
                                  fill="#F43F5E"
                                />
                                <text
                                  x={x1 + 5}
                                  y={tagY + fontSize + 1}
                                  fill="#FFFFFF"
                                  fontSize={fontSize}
                                  fontWeight="600"
                                  fontFamily="Geist Mono, monospace"
                                >
                                  {labelText}
                                </text>
                              </g>
                            );
                          })}

                        {(overlayMode === "all" || overlayMode === "ocr") &&
                          ocrBoxes.map((line, idx) => {
                            const [x1, y1, x2, y2] = line.bbox;
                            return (
                              <rect
                                key={`scn-ocr-${idx}`}
                                x={x1}
                                y={y1}
                                width={Math.max(2, x2 - x1)}
                                height={Math.max(2, y2 - y1)}
                                rx="3"
                                fill="rgba(245, 158, 11, 0.14)"
                                stroke="#F59E0B"
                                strokeWidth={Math.max(2, svgW * 0.0035)}
                              />
                            );
                          })}
                      </svg>
                    )}
                  </div>
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-mono text-xs text-slate-400">
                    Preparing scenario frame...
                  </div>
                )}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-rose-400">
                    <span className="inline-block h-2 w-2 rounded-full bg-rose-500" />
                    Objects
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-400">
                    <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
                    OCR Text
                  </span>
                </div>
                {hasAnyBoxes && (
                  <div className="flex items-center gap-1.5 uppercase text-slate-400">
                    {(["all", "yolo", "ocr", "off"] as OverlayMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setOverlayMode(mode)}
                        className={`rounded-md px-2 py-0.5 transition ${
                          overlayMode === mode
                            ? "bg-white/10 font-semibold text-white"
                            : "hover:text-white"
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <SpatialMiniRadar result={scenarioResult} isScanning={isRunning} />
            </div>

            {/* Active Execution Nodes Card */}
            <div className="spatial-card-3d flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 md:col-span-6">
              <div className="mb-3 flex items-center justify-between border-b border-white/[0.08] pb-2.5">
                <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-white">
                  3. Adaptive Decision Flow
                </h3>
                <span className="font-mono text-[11px] text-amber-400">Graph</span>
              </div>
              <RoutingLedgerPanel result={scenarioResult} isSubmitting={isRunning} />
            </div>
          </div>

          {/* Bottom Full-Width Spoken Guidance & Savings Card */}
          <div className="spatial-card-3d flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-5">
            <div className="mb-3 flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-white">
                4. Spoken Audio Guidance &amp; Savings
              </h3>
              <span className="font-mono text-[11px] text-emerald-400">
                Wearable
              </span>
            </div>
            <AudioSavingsPanel
              result={scenarioResult}
              metrics={metrics}
              isSubmitting={isRunning}
              isSpeaking={isSpeaking}
              autoSpeak={autoSpeak}
              speechSupported={speechSupported}
              onChangeAutoSpeak={handleChangeAutoSpeak}
              onToggleSpeak={handleToggleSpeak}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
