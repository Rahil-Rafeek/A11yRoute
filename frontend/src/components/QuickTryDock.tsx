import React from "react";
import { JUDGE_SCENARIOS, type JudgeTestScenario } from "./TaskSubmitPanel";

interface QuickTryDockProps {
  activeScenarioId: string;
  isSubmitting: boolean;
  isWebcamMode: boolean;
  isSpeaking: boolean;
  canSpeak: boolean;
  onRunScenario: (scenario: JudgeTestScenario) => void;
  onToggleWebcam: () => void;
  onToggleSpeak: () => void;
}

const SHORT_LABELS: Record<string, string> = {
  street_crosswalk: "01 Street Hazard",
  medicine_label: "02 Medicine Label",
  low_battery: "03 Low Battery",
  exit_sign: "04 Exit Sign",
  crowded_unclear: "05 Crowded Scene",
};

export const QuickTryDock: React.FC<QuickTryDockProps> = ({
  activeScenarioId,
  isSubmitting,
  isWebcamMode,
  isSpeaking,
  canSpeak,
  onRunScenario,
  onToggleWebcam,
  onToggleSpeak,
}) => {
  return (
    <div
      role="toolbar"
      aria-label="Quick-try control dock"
      className="fixed bottom-5 left-1/2 z-40 flex max-w-[95vw] -translate-x-1/2 items-center gap-2 overflow-x-auto rounded-full border border-white/15 bg-[#101218]/90 px-4 py-2 shadow-2xl backdrop-blur-xl"
    >
      {JUDGE_SCENARIOS.map((scn) => {
        const isSelected = activeScenarioId === scn.id && !isWebcamMode;
        return (
          <button
            key={scn.id}
            type="button"
            disabled={isSubmitting}
            onClick={() => onRunScenario(scn)}
            className={`shrink-0 rounded-full border px-3 py-1.5 font-sans text-xs font-medium transition-all duration-150 hover:border-white/25 active:scale-[0.98] disabled:opacity-50 ${
              isSelected
                ? "border-emerald-400/60 bg-emerald-500 text-slate-950 font-semibold"
                : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
            }`}
          >
            {SHORT_LABELS[scn.id] || scn.title}
          </button>
        );
      })}

      <span className="mx-1 h-4 w-px shrink-0 bg-white/15" aria-hidden="true" />

      <button
        type="button"
        onClick={onToggleWebcam}
        className={`shrink-0 rounded-full border px-3 py-1.5 font-sans text-xs font-semibold transition-all duration-150 hover:border-white/25 active:scale-[0.98] ${
          isWebcamMode
            ? "border-rose-400/60 bg-rose-500/20 text-rose-300"
            : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
        }`}
      >
        {isWebcamMode ? "Stop Webcam" : "Live Webcam"}
      </button>

      <button
        type="button"
        onClick={onToggleSpeak}
        disabled={!canSpeak}
        className={`shrink-0 rounded-full border px-3.5 py-1.5 font-sans text-xs font-semibold transition-all duration-150 hover:border-white/25 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${
          isSpeaking
            ? "border-rose-400/60 bg-rose-500 text-white"
            : "border-emerald-400/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
        }`}
      >
        {isSpeaking ? "Stop Audio" : "Listen"}
      </button>
    </div>
  );
};

