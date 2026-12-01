import React from "react";

interface RadialGaugeProps {
  value: number; // 0 to 100
  label: string;
  sublabel?: string;
  tone?: "cyan" | "emerald" | "amber" | "rose";
  size?: number;
}

const TONE_MAP = {
  cyan: { stroke: "#06B6D4", text: "text-cyan-300", glow: "rgba(6,182,212,0.35)" },
  emerald: { stroke: "#10B981", text: "text-emerald-300", glow: "rgba(16,185,129,0.35)" },
  amber: { stroke: "#F59E0B", text: "text-amber-300", glow: "rgba(245,158,11,0.35)" },
  rose: { stroke: "#F43F5E", text: "text-rose-300", glow: "rgba(244,63,94,0.35)" },
};

export const RadialGauge: React.FC<RadialGaugeProps> = ({
  value,
  label,
  sublabel,
  tone = "cyan",
  size = 68,
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const radius = (size - 10) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const palette = TONE_MAP[tone];

  return (
    <div className="flex items-center gap-3">
      <div className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(30, 41, 59, 0.9)"
            strokeWidth="5"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={palette.stroke}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{
              transition: "stroke-dashoffset 0.6s cubic-bezier(0.16, 1, 0.3, 1)",
              filter: `drop-shadow(0 0 6px ${palette.glow})`,
            }}
          />
        </svg>
        <span className={`absolute font-mono text-xs font-bold ${palette.text}`}>
          {clamped}%
        </span>
      </div>
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-200">{label}</div>
        {sublabel && (
          <div className="truncate font-mono text-[11px] uppercase text-slate-400">
            {sublabel}
          </div>
        )}
      </div>
    </div>
  );
};
