import React, { useEffect, useState } from "react";
import { SpatialHero3D, type SpatialSceneDescriptor } from "./SpatialHero3D";

export type AppSection =
  | "overview"
  | "live-camera"
  | "test-scenarios"
  | "benchmarks"
  | "architecture";

const HERO_3D_SCENES: SpatialSceneDescriptor[] = [
  {
    id: "street_crosswalk",
    key: "crosswalk",
    tag: "01 · Street Crosswalk",
    shortLabel: "01 Crosswalk",
    title: "YOLOv8n Fast Local Hazard Detection",
    caption:
      "Stop sign and approaching vehicle resolved on-device in 21ms while skipping heavy Cloud VLM.",
    hudBadge: "21ms · Cloud Skipped",
    latencyLabel: "21 ms local",
    guidanceCaption:
      "Caution: Stop sign and approaching vehicle ahead. Proceed carefully.",
    tone: "emerald",
  },
  {
    id: "medicine_dosage",
    key: "medicine",
    tag: "02 · Medicine Label",
    shortLabel: "02 Medicine",
    title: "PP-OCRv4 + Upward VLM Escalation",
    caption:
      "Amber OCR beam scans prescription dosage text, then escalates to overhead Cloud VLM for verification.",
    hudBadge: "OCR 74% → Escalated to Cloud VLM",
    latencyLabel: "Safety Verified",
    guidanceCaption:
      "Label reads: Take 1 tablet twice daily after meals. Verified by Cloud VLM.",
    tone: "coral",
  },
  {
    id: "low_battery_mode",
    key: "low_battery",
    tag: "03 · Low-Battery Mode",
    shortLabel: "03 Low Battery",
    title: "Strict 250ms Budget Cap Gate",
    caption:
      "Compact power-saving scan cone prunes Cloud VLM completely when wearable battery budget is tight.",
    hudBadge: "250ms Budget Cap · Cloud Pruned",
    latencyLabel: "< 250 ms cap",
    guidanceCaption:
      "Obstacle ahead under Battery Saver cap. Move slowly and verify clearance.",
    tone: "amber",
  },
  {
    id: "exit_sign",
    key: "exit_sign",
    tag: "04 · Emergency Exit Sign",
    shortLabel: "04 Exit Sign",
    title: "Dual Local Vision + OCR Beacon",
    caption:
      "Combines doorway localization with overhead illuminated exit sign reading locally with zero cloud tokens.",
    hudBadge: "Dual Local Path · Cloud Skipped",
    latencyLabel: "~90 ms local",
    guidanceCaption:
      "Ahead: Exit door and overhead illuminated EXIT sign detected straight ahead.",
    tone: "emerald",
  },
  {
    id: "crowded_unclear",
    key: "crowded",
    tag: "05 · Crowded / Unclear Scene",
    shortLabel: "05 Crowded",
    title: "Low-Confidence Scatter → Cloud VLM",
    caption:
      "Overlapping silhouettes trigger scattered low-confidence boxes and escalate straight to overhead Cloud VLM.",
    hudBadge: "Ambiguous Scene → Cloud VLM Escalated",
    latencyLabel: "Cloud Verified",
    guidanceCaption:
      "Caution: Multiple pedestrians crossing ahead in low visibility. Proceed slowly.",
    tone: "coral",
  },
];

interface HeroShowcaseProps {
  onNavigateSection: (section: AppSection) => void;
}

export const HeroShowcase: React.FC<HeroShowcaseProps> = ({
  onNavigateSection,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [autoCycle, setAutoCycle] = useState(true);

  useEffect(() => {
    if (!autoCycle) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % HERO_3D_SCENES.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [autoCycle]);

  const activeScene = HERO_3D_SCENES[activeIndex];

  const handleSelectScene = (idx: number) => {
    setAutoCycle(false);
    setActiveIndex(idx);
  };

  return (
    <section
      aria-labelledby="hero-headline"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16"
    >
      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left Column: Clear Mission Typography */}
        <div className="lg:col-span-5">
          <h1
            id="hero-headline"
            className="font-sans text-4xl font-bold tracking-tight text-white md:text-5xl md:leading-[1.1]"
          >
            AI Vision &amp; Real-Time Audio Guidance for the Visually Impaired.
          </h1>

          <p className="mt-5 text-lg leading-relaxed text-slate-300">
            Built for blind and low-vision users&mdash;A11yRoute turns smart glasses
            into an instant safety companion, detecting street hazards on-device in
            &lt;50ms and speaking clear voice warnings without waiting on slow cloud
            servers.
          </p>

          {/* 2 Clear Action Buttons */}
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigateSection("live-camera")}
              className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-6 py-3.5 font-sans text-sm font-semibold text-slate-950 transition-all duration-150 hover:bg-emerald-400 active:scale-[0.98]"
            >
              Try Live Camera →
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection("benchmarks")}
              className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/5 px-6 py-3.5 font-sans text-sm font-semibold text-white transition-all duration-150 hover:border-white/25 hover:bg-white/10 active:scale-[0.98]"
            >
              View Benchmark Proof →
            </button>
          </div>

          {/* 3 Clean Proof Pills */}
          <div className="mt-8 flex flex-wrap items-center gap-2.5">
            <span className="rounded-full border border-white/[0.08] bg-[#11131A] px-3.5 py-1.5 font-mono text-xs text-slate-300">
              <span className="font-semibold text-emerald-400">18x</span> Faster Local Safety
            </span>
            <span className="rounded-full border border-white/[0.08] bg-[#11131A] px-3.5 py-1.5 font-mono text-xs text-slate-300">
              <span className="font-semibold text-emerald-400">48.9%</span> Battery &amp; Compute Saved
            </span>
            <span className="rounded-full border border-white/[0.08] bg-[#11131A] px-3.5 py-1.5 font-mono text-xs text-slate-300">
              <span className="font-semibold text-amber-400">5-Model</span> Adaptive Graph
            </span>
          </div>
        </div>

        {/* Right Column: Live 3D Spatial Vision & Smart-Glasses Scene */}
        <div className="perspective-[1200px] lg:col-span-7">
          <SpatialHero3D scene={activeScene} />

          {/* 5 Clickable Scene Pills synced with the 3D viewport */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-2"
              role="tablist"
              aria-label="Interactive 3D Spatial Scenes"
            >
              {HERO_3D_SCENES.map((scene, idx) => {
                const selected = idx === activeIndex;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => handleSelectScene(idx)}
                    className={`rounded-full border px-3 py-1.5 font-mono text-[11px] font-medium transition-all duration-150 hover:border-white/25 active:scale-[0.98] ${
                      selected
                        ? "border-emerald-400/60 bg-emerald-500 text-slate-950 font-semibold"
                        : "border-white/10 bg-[#11131A] text-slate-300 hover:text-white"
                    }`}
                  >
                    {scene.shortLabel}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setAutoCycle((prev) => !prev)}
              className="rounded-full border border-white/10 bg-[#11131A] px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-slate-400 transition hover:text-white"
            >
              {autoCycle ? "Auto: ON" : "Auto: PAUSED"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
