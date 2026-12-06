import React, { useEffect, useState } from "react";
import type { ModelComponent } from "../types/a11yroute";

interface ModelRegistryPanelProps {
  models: ModelComponent[];
}

type PacketTraceId = "street_hazard" | "blurry_medicine" | "low_battery";

interface LayerSpec {
  layerNumber: string;
  id: string;
  title: string;
  tierLabel: string;
  latencyLabel: string;
  footprintLabel: string;
  contractInput: string;
  contractOutput: string;
  defaultNote: string;
  defaultCaps: string[];
  tone: "emerald" | "amber" | "coral";
  isCloud?: boolean;
}

// Bottom-to-top 5-layer architecture: Layer 01 (Base) -> Layer 05 (Top Shield)
const LAYER_SPECS: LayerSpec[] = [
  {
    layerNumber: "Layer 05",
    id: "safety_policy_verifier",
    title: "Safety & Clarity Check",
    tierLabel: "Final Audio Gate",
    latencyLabel: "8 ms",
    footprintLabel: "Built-in · On Device",
    contractInput: "Selected route, scene detections, and safety priority",
    contractOutput: "Verified spoken warning or clear path confirmation",
    defaultNote:
      "Confirms safety requirements and battery limits before speaking guidance aloud.",
    defaultCaps: ["Safety Check", "Clarity Verification"],
    tone: "emerald",
  },
  {
    layerNumber: "Layer 04",
    id: "vlm_contextual_reasoner",
    title: "Deep Scene Assistant",
    tierLabel: "Cloud Backup Layer",
    latencyLabel: "950 ms",
    footprintLabel: "Cloud Assisted · Optional",
    contractInput: "Unclear scenes, dark frames, or complex surroundings",
    contractOutput: "Detailed scene explanation and safety cautions",
    defaultNote:
      "Used only when fast on-device checks are unsure or the scene is difficult to read.",
    defaultCaps: ["Scene Reasoning", "Low-Visibility Help", "Safety Context"],
    tone: "coral",
    isCloud: true,
  },
  {
    layerNumber: "Layer 03",
    id: "paddleocr_reader",
    title: "Text & Label Reader",
    tierLabel: "On-Device Layer",
    latencyLabel: "140 ms",
    footprintLabel: "Runs Locally · 18.4 MB",
    contractInput: "Close-up labels, signs, or printed text",
    contractOutput: "Extracted text lines and reading clarity score",
    defaultNote:
      "Reads street signs, exit doors, and medicine labels directly on the device.",
    defaultCaps: ["Text Reading", "Label Scanning", "Sign Recognition"],
    tone: "amber",
  },
  {
    layerNumber: "Layer 02",
    id: "yolov8n_detector",
    title: "Obstacle & Object Vision",
    tierLabel: "On-Device Layer",
    latencyLabel: "65 ms",
    footprintLabel: "Runs Locally · 12.2 MB",
    contractInput: "Live camera view or uploaded scene photo",
    contractOutput: "Detected obstacles, vehicles, people, and distances",
    defaultNote:
      "Spots vehicles, pedestrians, doors, and obstacles immediately without internet.",
    defaultCaps: ["Obstacle Detection", "Distance Direction", "Fast Local Scan"],
    tone: "emerald",
  },
  {
    layerNumber: "Layer 01",
    id: "fast_heuristic_triage",
    title: "Quick Scene Check",
    tierLabel: "Starting Gate",
    latencyLabel: "5 ms",
    footprintLabel: "Instant · On Device",
    contractInput: "User request, surroundings, and battery mode",
    contractOutput: "Fastest safe route for the current scene",
    defaultNote:
      "Checks what the scene needs and skips heavy steps whenever a fast local answer works.",
    defaultCaps: ["Scene Triage", "Intent Matching", "Battery Awareness"],
    tone: "emerald",
  },
];

interface TracePreset {
  id: PacketTraceId;
  buttonTitle: string;
  latencyTag: string;
  badgeText: string;
  sequence: string[]; // layer IDs lit in animation order
  airGapState: "bounced" | "pierced" | "locked";
  cloudState: "blocked" | "active" | "locked";
  compressed?: boolean;
  summary: string;
}

const PACKET_TRACES: TracePreset[] = [
  {
    id: "street_hazard",
    buttonTitle: "Case 1: Street Hazard",
    latencyTag: "21ms",
    badgeText: "01 → 02 → 05 · Stays Local",
    sequence: ["fast_heuristic_triage", "yolov8n_detector", "safety_policy_verifier"],
    airGapState: "bounced",
    cloudState: "blocked",
    summary:
      "Detects the hazard locally through Obstacle Vision and speaks the warning immediately without using the cloud.",
  },
  {
    id: "blurry_medicine",
    buttonTitle: "Case 2: Blurry Medicine",
    latencyTag: "498ms",
    badgeText: "01 → 03 → 04 → 05 · Double-Checked",
    sequence: [
      "fast_heuristic_triage",
      "paddleocr_reader",
      "vlm_contextual_reasoner",
      "safety_policy_verifier",
    ],
    airGapState: "pierced",
    cloudState: "active",
    summary:
      "Reads the label first, notices uncertainty, and brings in the Deep Scene Assistant to verify dosage safety.",
  },
  {
    id: "low_battery",
    buttonTitle: "Case 3: Low-Battery Mode",
    latencyTag: "58ms",
    badgeText: "01 → 02 → 05 · Power Saver",
    sequence: ["fast_heuristic_triage", "yolov8n_detector", "safety_policy_verifier"],
    airGapState: "locked",
    cloudState: "locked",
    compressed: true,
    summary:
      "Locks execution onto lightweight on-device layers only so wearable battery lasts through the day.",
  },
];

export const ModelRegistryPanel: React.FC<ModelRegistryPanelProps> = ({
  models,
}) => {
  const [selectedLayerId, setSelectedLayerId] = useState<string>("yolov8n_detector");
  const [exploded, setExploded] = useState<boolean>(true);
  const [activeTraceId, setActiveTraceId] = useState<PacketTraceId>("street_hazard");
  const [litStepIdx, setLitStepIdx] = useState<number>(3);
  const [traceRunCounter, setTraceRunCounter] = useState<number>(1);
  const [isManualHold, setIsManualHold] = useState<boolean>(false);

  const overrideTimerRef = React.useRef<number | null>(null);

  const activeTrace =
    PACKET_TRACES.find((t) => t.id === activeTraceId) || PACKET_TRACES[0];

  // Continuous auto-cycling photon packet trace loop (every 4.5s when not on 6s manual hold)
  useEffect(() => {
    if (isManualHold) return;
    const intervalId = window.setInterval(() => {
      setActiveTraceId((prev) => {
        const curIdx = PACKET_TRACES.findIndex((t) => t.id === prev);
        const nextIdx = (curIdx + 1) % PACKET_TRACES.length;
        const nextTrace = PACKET_TRACES[nextIdx];
        setExploded(!nextTrace.compressed);
        return nextTrace.id;
      });
      setTraceRunCounter((c) => c + 1);
    }, 4500);
    return () => window.clearInterval(intervalId);
  }, [isManualHold]);

  // Clean up 6s manual hold timeout on unmount
  useEffect(() => {
    return () => {
      if (overrideTimerRef.current !== null) {
        window.clearTimeout(overrideTimerRef.current);
      }
    };
  }, []);

  // Animate packet pulse upward through trace sequence on every cycle or manual trigger
  useEffect(() => {
    setLitStepIdx(0);
    const timers = activeTrace.sequence.map((_, idx) =>
      window.setTimeout(() => setLitStepIdx(idx + 1), (idx + 1) * 320)
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [activeTrace, traceRunCounter]);

  const triggerManualHoldWindow = () => {
    setIsManualHold(true);
    if (overrideTimerRef.current !== null) {
      window.clearTimeout(overrideTimerRef.current);
    }
    overrideTimerRef.current = window.setTimeout(() => {
      setIsManualHold(false);
    }, 6000);
  };

  const handleRunTrace = (trace: TracePreset) => {
    setActiveTraceId(trace.id);
    setTraceRunCounter((c) => c + 1);
    setExploded(!trace.compressed);
    triggerManualHoldWindow();
  };

  const handleSelectLayer = (layerId: string) => {
    setSelectedLayerId(layerId);
    triggerManualHoldWindow();
  };

  const modelMap = new Map(models.map((m) => [m.id, m]));
  const selectedLayer =
    LAYER_SPECS.find((l) => l.id === selectedLayerId) || LAYER_SPECS[3];
  const registeredModel = modelMap.get(selectedLayer.id);

  // Visual top-to-bottom order: Layer 05 -> Layer 04 (Cloud) -> [AIR-GAP] -> Layer 03 -> Layer 02 -> Layer 01
  const topLayers = LAYER_SPECS.slice(0, 2);
  const edgeLayers = LAYER_SPECS.slice(2);

  const renderWafer = (spec: LayerSpec, visualIndex: number) => {
    const seqIdx = activeTrace.sequence.indexOf(spec.id);
    const isInTrace = seqIdx !== -1;
    const isLit = isInTrace && litStepIdx > seqIdx;
    const isCloudDark =
      spec.isCloud &&
      (activeTrace.cloudState === "blocked" || activeTrace.cloudState === "locked");
    const isSelected = selectedLayerId === spec.id;

    let borderBg = "border-white/15 bg-[#11131A]/90";
    let accentText = "text-emerald-400";
    let statusTag = "Standby";

    if (isCloudDark) {
      borderBg = "border-white/[0.06] bg-[#0B0D13]/75 opacity-45";
      accentText = "text-slate-500";
      statusTag =
        activeTrace.cloudState === "locked"
          ? "Locked · Power Saver"
          : "Skipped locally";
    } else if (isLit) {
      if (spec.tone === "coral") {
        borderBg =
          "border-rose-400/80 bg-rose-500/20 shadow-[0_12px_32px_-8px_rgba(244,63,94,0.55)]";
        accentText = "text-rose-300";
        statusTag = "Deep check · Active";
      } else if (spec.tone === "amber") {
        borderBg =
          "border-amber-400/80 bg-amber-500/20 shadow-[0_12px_32px_-8px_rgba(245,158,11,0.5)]";
        accentText = "text-amber-300";
        statusTag = "Text scan · Active";
      } else {
        borderBg =
          "border-emerald-400/80 bg-emerald-500/20 shadow-[0_12px_32px_-8px_rgba(16,185,129,0.55)]";
        accentText = "text-emerald-300";
        statusTag = "On device · Active";
      }
    } else if (isSelected) {
      borderBg = "border-emerald-400/60 bg-[#151A26]/95";
    }

    const zOffset = exploded ? (5 - visualIndex) * 14 : 0;
    const pulseAnimClass = isLit ? "animate-[waferPulseGlow_2.2s_ease-in-out_infinite]" : "";

    return (
      <div
        key={spec.id}
        style={{
          animation: `waferFloat 4.2s ease-in-out ${visualIndex * 0.35}s infinite`,
        }}
      >
        <button
          type="button"
          onClick={() => handleSelectLayer(spec.id)}
          style={{
            transform: exploded
              ? `translateZ(${zOffset}px)`
              : "translateZ(0px)",
          }}
          className={`group relative w-full cursor-pointer rounded-2xl border px-5 py-3.5 text-left backdrop-blur-md transition-all duration-700 ease-out hover:-translate-y-1 ${borderBg} ${pulseAnimClass} ${
            isSelected ? "ring-2 ring-emerald-400/70 ring-offset-2 ring-offset-[#08090D]" : ""
          }`}
        >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className={`font-sans text-xs font-semibold tabular-nums ${accentText}`}>
              {spec.layerNumber}
            </span>
            <span className="font-sans text-sm font-semibold text-white">
              {spec.title}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-white/5 px-2.5 py-0.5 font-sans text-xs tabular-nums text-slate-300">
              {spec.latencyLabel}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-sans text-[11px] font-medium ${
                isCloudDark
                  ? "bg-white/5 text-slate-400"
                  : isLit
                    ? spec.tone === "coral"
                      ? "bg-rose-500 text-white"
                      : spec.tone === "amber"
                        ? "bg-amber-500 text-slate-950"
                        : "bg-emerald-500 text-slate-950"
                    : "bg-white/5 text-slate-400"
              }`}
            >
              {statusTag}
            </span>
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-sans text-xs text-slate-400">
          <span>{spec.tierLabel}</span>
          <span>{spec.footprintLabel}</span>
        </div>
        </button>
      </div>
    );
  };

  return (
    <section
      id="models"
      aria-labelledby="registry-heading"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
    >
      <style>{`
        @keyframes stackIsometricBreathe {
          0%, 100% {
            transform: rotateX(27deg) rotateZ(-8deg) translateY(0px) scale(0.96);
          }
          50% {
            transform: rotateX(31deg) rotateZ(-6deg) translateY(-6px) scale(0.97);
          }
        }
        @keyframes waferFloat {
          0%, 100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-4px);
          }
        }
        @keyframes waferPulseGlow {
          0%, 100% {
            filter: brightness(1);
          }
          50% {
            filter: brightness(1.18);
          }
        }
      `}</style>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-sans text-xs font-medium text-emerald-400">
            5-Layer Smart System
          </span>
          <h2
            id="registry-heading"
            className="mt-1 font-sans text-3xl font-bold tracking-tight text-white"
          >
            How A11yRoute Chooses the Right Assistant
          </h2>
          <p className="mt-2 max-w-2xl font-sans text-sm leading-relaxed text-slate-400">
            Fast on-device layers handle everyday scenes locally, while the cloud assistant steps in only when visibility is poor or safety needs a second check.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setExploded((v) => !v)}
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 font-sans text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25 active:scale-[0.98]"
          >
            {exploded ? "Compact View" : "Expanded View"}
          </button>
          <span className="rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 font-sans text-xs text-slate-300">
            On-Device Ready
          </span>
        </div>
      </div>

      {/* Main Split: Interactive 3D Exploded Stack (Left) + Packet Tracer & Inspector (Right) */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* 3D Exploded Isometric Stack */}
        <div className="perspective-[1400px] flex flex-col justify-center overflow-hidden rounded-2xl border border-white/[0.08] bg-[#08090D] p-6 sm:p-10 lg:col-span-7">
          <div
            style={{
              transform: exploded
                ? undefined
                : "rotateX(0deg) rotateZ(0deg) scale(1)",
              animation: exploded
                ? "stackIsometricBreathe 6s ease-in-out infinite"
                : undefined,
              transformStyle: "preserve-3d",
            }}
            className={`mx-auto w-full max-w-xl transition-all duration-700 ease-out ${
              exploded ? "space-y-4" : "space-y-2"
            }`}
          >
            {/* Layers 05 & 04 (Above Air-Gap) */}
            {topLayers.map((spec, idx) => renderWafer(spec, idx))}

            {/* Glowing Dashed ON-DEVICE / CLOUD BOUNDARY Plane */}
            <div
              className={`relative flex items-center justify-between rounded-xl border-2 border-dashed px-4 py-2.5 font-sans text-xs font-semibold transition-all duration-500 ${
                activeTrace.airGapState === "pierced"
                  ? "border-rose-400 bg-rose-500/15 text-rose-300 shadow-[0_0_24px_rgba(244,63,94,0.35)]"
                  : activeTrace.airGapState === "locked"
                    ? "border-amber-400/70 bg-amber-500/10 text-amber-300"
                    : "border-emerald-400/70 bg-emerald-500/10 text-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.25)]"
              }`}
            >
              <span>On-Device Boundary</span>
              <span>
                {activeTrace.airGapState === "pierced"
                  ? "Cloud Assisted"
                  : activeTrace.airGapState === "locked"
                    ? "Locked · Power Saver"
                    : "Stayed Local"}
              </span>
            </div>

            {/* Edge Layers 03, 02, 01 */}
            {edgeLayers.map((spec, idx) => renderWafer(spec, idx + 2))}
          </div>
        </div>

        {/* Right Side: Live Path Preview & Selected Layer Details */}
        <div className="flex min-w-0 flex-col justify-between gap-5 rounded-2xl border border-white/[0.08] bg-[#11131A] p-6 lg:col-span-5">
          {/* Interactive Path Triggers */}
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
              <span className="font-sans text-xs font-semibold text-emerald-400">
                Test a Live Path
              </span>
              <span className="font-sans text-xs text-slate-400">
                {isManualHold ? "Paused on selection" : "Auto-Preview"}
              </span>
            </div>

            <div className="space-y-2.5">
              {PACKET_TRACES.map((trace) => {
                const active = trace.id === activeTraceId;
                return (
                  <button
                    key={trace.id}
                    type="button"
                    onClick={() => handleRunTrace(trace)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition active:scale-[0.98] ${
                      active
                        ? trace.id === "blurry_medicine"
                          ? "border-rose-400/60 bg-rose-500/12"
                          : trace.id === "low_battery"
                            ? "border-amber-400/60 bg-amber-500/12"
                            : "border-emerald-400/60 bg-emerald-500/12"
                        : "border-white/[0.08] bg-[#08090D] hover:border-white/25"
                    }`}
                  >
                    <div>
                      <div className="font-sans text-xs font-semibold text-white">
                        {trace.buttonTitle} ({trace.latencyTag})
                      </div>
                      <div className="font-sans text-xs text-slate-400">
                        {trace.badgeText}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1 font-sans text-xs font-medium text-white">
                      Preview →
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="mt-3 rounded-xl border border-white/[0.08] bg-[#08090D] p-3 font-sans text-xs leading-relaxed text-slate-300">
              {activeTrace.summary}
            </p>
          </div>

          {/* Selected Layer Details */}
          <div className="rounded-xl border border-white/[0.08] bg-[#08090D] p-4">
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
              <span className="font-sans text-xs font-semibold text-emerald-400">
                {selectedLayer.layerNumber} Details
              </span>
              <span className="font-sans text-xs text-slate-400">
                {selectedLayer.tierLabel}
              </span>
            </div>

            <h3 className="font-sans text-base font-semibold text-white">
              {selectedLayer.title}
            </h3>
            <p className="mt-1 font-sans text-xs leading-relaxed text-slate-400">
              {selectedLayer.defaultNote}
            </p>

            <div className="mt-3 grid grid-cols-2 gap-2.5 font-sans text-xs">
              <div className="rounded-lg border border-white/[0.06] bg-[#11131A] p-2.5">
                <div className="text-xs text-slate-400">Target Speed</div>
                <div className="mt-0.5 font-semibold tabular-nums text-white">
                  {registeredModel
                    ? `${registeredModel.expected_latency_ms} ms`
                    : selectedLayer.latencyLabel}
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#11131A] p-2.5">
                <div className="text-xs text-slate-400">Energy Weight</div>
                <div className="mt-0.5 font-semibold tabular-nums text-emerald-400">
                  {registeredModel
                    ? `${registeredModel.expected_cost_units.toFixed(1)} units`
                    : "On Device"}
                </div>
              </div>
            </div>

            <div className="mt-3 space-y-1.5 font-sans text-xs">
              <div className="text-slate-300">
                <span className="font-medium text-slate-500">Takes in:</span> {selectedLayer.contractInput}
              </div>
              <div className="text-slate-300">
                <span className="font-medium text-slate-500">Delivers:</span> {selectedLayer.contractOutput}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {selectedLayer.defaultCaps.map((cap) => (
                <span
                  key={cap}
                  className="rounded-md bg-white/5 px-2.5 py-0.5 font-sans text-xs text-slate-300"
                >
                  {cap}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
