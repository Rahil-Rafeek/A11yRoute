import React from "react";
import type { TaskExecutionResponse } from "../types/a11yroute";

interface SpatialMiniRadarProps {
  result: TaskExecutionResponse | null;
  isScanning: boolean;
}

interface RadarBlip {
  label: string;
  confidence: number;
  cx: number;
  cy: number;
  distanceM: string;
  sector: "LEFT" | "CENTER" | "RIGHT";
  isHazard: boolean;
}

const HAZARD_SET = new Set([
  "bus",
  "car",
  "truck",
  "motorcycle",
  "bicycle",
  "stop sign",
  "traffic light",
  "person",
]);

export const SpatialMiniRadar: React.FC<SpatialMiniRadarProps> = ({
  result,
  isScanning,
}) => {
  const imgW = result?.image_width || 640;
  const imgH = result?.image_height || 480;
  const detections = result?.vision_output?.detections || [];

  const blips: RadarBlip[] = detections.slice(0, 5).map((det) => {
    const [x1, y1, x2, y2] = det.bbox;
    const cxNorm = ((x1 + x2) / 2 / Math.max(1, imgW)) * 2 - 1; // -1 left .. +1 right
    const areaFrac = Math.min(
      0.85,
      Math.max(0.02, ((x2 - x1) * (y2 - y1)) / Math.max(1, imgW * imgH))
    );
    // Larger bbox => closer object (approx 1.2m to 6.5m)
    const estMeters = Math.max(1.1, 6.2 - Math.sqrt(areaFrac) * 6.5);
    const radiusPx = 18 + ((estMeters - 1.1) / 5.1) * 56;
    const angleRad = cxNorm * 0.56; // +/- ~32 degrees vision cone
    const cx = 110 + Math.sin(angleRad) * radiusPx;
    const cy = 94 - Math.cos(angleRad) * radiusPx;

    const sector: "LEFT" | "CENTER" | "RIGHT" =
      cxNorm < -0.22 ? "LEFT" : cxNorm > 0.22 ? "RIGHT" : "CENTER";

    return {
      label: det.label,
      confidence: det.confidence,
      cx,
      cy,
      distanceM: `${estMeters.toFixed(1)}m`,
      sector,
      isHazard: HAZARD_SET.has(det.label.toLowerCase()),
    };
  });

  const primaryBlip = blips[0];
  const hasOcr = Boolean(result?.ocr_output && result.ocr_output.line_count > 0);
  const vlmUsedOrBlocked =
    Boolean(result?.plan.escalated_at_runtime) ||
    Boolean(result?.plan.escalation_blocked_by_budget) ||
    Boolean(
      result?.execution_stages.some(
        (s) =>
          s.component_id === "vlm_contextual_reasoner" &&
          (s.status === "executed" || s.status === "escalated_executed")
      )
    );
  const hasHazard =
    blips.some((b) => b.isHazard) ||
    result?.risk.risk_level === "high" ||
    result?.risk.risk_level === "critical" ||
    vlmUsedOrBlocked;

  const minVisionConf =
    detections.length > 0
      ? Math.min(...detections.map((d) => d.confidence))
      : 1;
  const moderateConfidence =
    hasOcr ||
    minVisionConf < 0.65 ||
    result?.profile.complexity_level === "moderate";

  // Cone theme synced across scenarios & webcam: Coral Red (Hazard/VLM) > Amber (OCR/Moderate) > Emerald (Fast Local)
  const coneTone: "coral" | "amber" | "emerald" = hasHazard
    ? "coral"
    : moderateConfidence
      ? "amber"
      : "emerald";

  const tonePalette = {
    emerald: {
      hex: "#10B981",
      gradId: "coneGradEmerald",
      arc1: "rgba(16,185,129,0.22)",
      arc2: "rgba(16,185,129,0.28)",
      arc3: "rgba(16,185,129,0.34)",
      edge: "rgba(16,185,129,0.48)",
      center: "rgba(16,185,129,0.2)",
      textClass: "text-emerald-400",
      pillClass: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
      modeLabel: "FAST LOCAL",
    },
    amber: {
      hex: "#F59E0B",
      gradId: "coneGradAmber",
      arc1: "rgba(245,158,11,0.22)",
      arc2: "rgba(245,158,11,0.28)",
      arc3: "rgba(245,158,11,0.34)",
      edge: "rgba(245,158,11,0.48)",
      center: "rgba(245,158,11,0.2)",
      textClass: "text-amber-400",
      pillClass: "border-amber-500/30 bg-amber-500/15 text-amber-300",
      modeLabel: "OCR / MODERATE",
    },
    coral: {
      hex: "#F43F5E",
      gradId: "coneGradCoral",
      arc1: "rgba(244,63,94,0.22)",
      arc2: "rgba(244,63,94,0.30)",
      arc3: "rgba(244,63,94,0.38)",
      edge: "rgba(244,63,94,0.52)",
      center: "rgba(244,63,94,0.24)",
      textClass: "text-rose-400",
      pillClass: "border-rose-500/35 bg-rose-500/15 text-rose-300",
      modeLabel: vlmUsedOrBlocked ? "VLM ESCALATION" : "HAZARD ALERT",
    },
  }[coneTone];

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.08] bg-[#08090D] p-3">
      {/* 3D Perspective Mini-Radar Cone SVG */}
      <div className="perspective-[800px] relative h-[104px] w-[210px] shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#0B0D13]">
        <svg
          viewBox="0 0 220 102"
          className="h-full w-full"
          aria-label="3D spatial vision cone radar"
        >
          <defs>
            <linearGradient id={tonePalette.gradId} x1="0.5" y1="1" x2="0.5" y2="0">
              <stop offset="0%" stopColor={tonePalette.hex} stopOpacity="0.34" />
              <stop offset="100%" stopColor={tonePalette.hex} stopOpacity="0.04" />
            </linearGradient>
          </defs>

          {/* Subtle 3D tilted horizon grid */}
          <line x1="20" y1="42" x2="200" y2="42" stroke="rgba(255,255,255,0.04)" strokeWidth="1" />
          <line x1="35" y1="68" x2="185" y2="68" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />

          {/* Tilted perspective distance arcs */}
          <path d="M 46 34 Q 110 8 174 34" stroke={tonePalette.arc1} fill="none" />
          <path d="M 65 55 Q 110 36 155 55" stroke={tonePalette.arc2} fill="none" />
          <path d="M 85 75 Q 110 64 135 75" stroke={tonePalette.arc3} fill="none" />

          {/* Volumetric vision cone sector */}
          <polygon
            points="110,94 42,18 178,18"
            fill={`url(#${tonePalette.gradId})`}
            className={isScanning || coneTone === "coral" ? "animate-pulse" : ""}
          />
          <line x1="110" y1="94" x2="42" y2="18" stroke={tonePalette.edge} strokeWidth="1.2" />
          <line x1="110" y1="94" x2="178" y2="18" stroke={tonePalette.edge} strokeWidth="1.2" />
          <line x1="110" y1="94" x2="110" y2="16" stroke={tonePalette.center} strokeDasharray="3 3" />

          {/* Active OCR sweep arc */}
          {hasOcr && (
            <path
              d="M 70 46 Q 110 26 150 46"
              stroke="#F59E0B"
              strokeWidth="1.8"
              fill="none"
              strokeDasharray="4 3"
            />
          )}

          {/* Blips */}
          {blips.map((b, i) => (
            <g key={i}>
              <circle
                cx={b.cx}
                cy={b.cy}
                r={i === 0 ? 7 : 5}
                fill={b.isHazard ? "rgba(244,63,94,0.32)" : "rgba(16,185,129,0.28)"}
                className={i === 0 ? "animate-ping" : ""}
              />
              <circle
                cx={b.cx}
                cy={b.cy}
                r={i === 0 ? 3.8 : 2.8}
                fill={b.isHazard ? "#F43F5E" : "#10B981"}
              />
            </g>
          ))}

          {/* Wearer smart-glasses origin */}
          <circle cx="110" cy="94" r="4" fill="#F8FAFC" />
        </svg>

        <span
          className={`pointer-events-none absolute left-2 top-1 font-mono text-[9px] font-semibold uppercase tracking-wider ${tonePalette.textClass}`}
        >
          3D VISION CONE
        </span>
      </div>

      {/* Distance & Bearing Readout */}
      <div className="min-w-0 flex-1 break-words">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Spatial Bearing
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase ${tonePalette.pillClass}`}
          >
            {tonePalette.modeLabel}
          </span>
        </div>
        {isScanning ? (
          <div className={`mt-1 animate-pulse font-mono text-xs ${tonePalette.textClass}`}>
            Mapping depth...
          </div>
        ) : primaryBlip ? (
          <>
            <div className="mt-1 truncate font-sans text-xs font-bold uppercase text-white">
              {primaryBlip.label} · {primaryBlip.sector}
            </div>
            <div className={`mt-0.5 font-mono text-xs ${tonePalette.textClass}`}>
              ~{primaryBlip.distanceM} · {Math.round(primaryBlip.confidence * 100)}%
            </div>
          </>
        ) : hasOcr ? (
          <>
            <div className="mt-1 font-sans text-xs font-semibold text-amber-300">
              Text Plane Locked
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-400">
              Close-range OCR zone
            </div>
          </>
        ) : (
          <div className="mt-1 font-mono text-[11px] text-slate-400">
            Clear forward cone
          </div>
        )}
      </div>
    </div>
  );
};

