import React, { useEffect, useState } from "react";
import { SpatialHero3D, type SpatialSceneDescriptor } from "./SpatialHero3D";

export type AppSection =
  | "overview"
  | "live-camera"
  | "test-scenarios"
  | "benchmarks"
  | "architecture";

const HERO_HEADLINE =
  "AI Vision & Real-Time Audio Guidance for the Visually Impaired.";
const HERO_SUBTITLE =
  "Built for blind and low-vision users—A11yRoute turns smart glasses into an instant safety companion, detecting street hazards on-device in <50ms and speaking clear voice warnings without waiting on slow cloud servers.";

const HERO_3D_SCENES: SpatialSceneDescriptor[] = [
  {
    id: "street_crosswalk",
    key: "crosswalk",
    tag: "01 · Street Crosswalk",
    shortLabel: "01 Crosswalk",
    title: "YOLOWorld Fast Local Hazard Detection",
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
  const [entered, setEntered] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [headlineCount, setHeadlineCount] = useState(0);
  const [subtitleCount, setSubtitleCount] = useState(0);

  // Staggered entrance trigger on Overview mount
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Zero-shift letter-by-letter typewriter: headline (22ms/char) -> subtitle (12ms/char)
  useEffect(() => {
    let cancelled = false;
    let timerId: number | undefined;
    let hCount = 0;
    let sCount = 0;

    setHeadlineCount(0);
    setSubtitleCount(0);

    const stepSubtitle = () => {
      if (cancelled) return;
      sCount += 1;
      setSubtitleCount(sCount);
      if (sCount < HERO_SUBTITLE.length) {
        timerId = window.setTimeout(stepSubtitle, 12);
      }
    };

    const stepHeadline = () => {
      if (cancelled) return;
      hCount += 1;
      setHeadlineCount(hCount);
      if (hCount < HERO_HEADLINE.length) {
        timerId = window.setTimeout(stepHeadline, 22);
      } else {
        timerId = window.setTimeout(stepSubtitle, 12);
      }
    };

    timerId = window.setTimeout(stepHeadline, 22);

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const normX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const normY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setParallax({
      x: Math.max(-6, Math.min(6, normX * 6)),
      y: Math.max(-6, Math.min(6, normY * 6)),
    });
  };

  const headlineComplete = headlineCount >= HERO_HEADLINE.length;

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
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setParallax({ x: 0, y: 0 })}
      className="relative mx-auto max-w-7xl overflow-hidden px-4 py-12 sm:px-6 lg:px-8 lg:py-16"
    >
      {/* z-0 Atmospheric Radial Glow & Giant PERCEIVE Backdrop Layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[6%] top-1/2 z-0 h-[440px] w-[440px] -translate-y-1/2 rounded-full bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.16),rgba(15,23,42,0.08)_50%,transparent_75%)] blur-2xl"
      />
      <div
        aria-hidden="true"
        style={{
          transform: `translate3d(calc(-50% - ${parallax.x.toFixed(2)}px), ${(-parallax.y).toFixed(2)}px, 0)`,
        }}
        className="pointer-events-none absolute left-1/2 top-[14%] z-0 whitespace-nowrap select-none font-sans text-[12vw] font-black uppercase leading-none tracking-tighter text-emerald-500/[0.10] transition-transform duration-200 ease-out"
      >
        PERCEIVE
      </div>

      {/* Vertical Edge Telemetry Labels (far-right margin) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-2 top-10 z-0 hidden select-none font-mono text-[10px] uppercase tracking-[0.25em] text-slate-600 lg:block"
        style={{ writingMode: "vertical-rl" }}
      >
        EDGE INFERENCE
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-12 right-2 z-0 hidden select-none font-mono text-[10px] uppercase tracking-[0.25em] text-slate-600 lg:block"
        style={{ writingMode: "vertical-rl" }}
      >
        HANDS-FREE AUDIO
      </div>

      <div className="relative z-10 grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left Column: Clear Mission Typography with Zero-Shift Typewriter (100ms stagger) */}
        <div
          className={`transition-all duration-700 ease-out delay-100 lg:col-span-5 ${
            entered ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
          }`}
        >
          <h1
            id="hero-headline"
            aria-label={HERO_HEADLINE}
            className="relative font-sans text-4xl font-bold tracking-tight text-white md:text-5xl md:leading-[1.1]"
          >
            <span aria-hidden="true" className="invisible pointer-events-none select-none">
              {HERO_HEADLINE}
            </span>
            <span aria-hidden="true" className="absolute inset-0">
              {HERO_HEADLINE.slice(0, headlineCount)}
              {!headlineComplete && (
                <span className="ml-1 inline-block h-[1em] w-[2.5px] animate-pulse bg-emerald-400 align-middle" />
              )}
            </span>
          </h1>

          <p
            aria-label={HERO_SUBTITLE}
            className="relative mt-5 text-lg leading-relaxed text-slate-300"
          >
            <span aria-hidden="true" className="invisible pointer-events-none select-none">
              {HERO_SUBTITLE}
            </span>
            <span aria-hidden="true" className="absolute inset-0">
              {HERO_SUBTITLE.slice(0, subtitleCount)}
              {headlineComplete && (
                <span className="ml-1 inline-block h-[1em] w-[2.5px] animate-pulse bg-emerald-400 align-middle" />
              )}
            </span>
          </p>

          {/* Bottom Mission Actions & Proof Pills (300ms stagger) */}
          <div
            className={`transition-all duration-700 ease-out delay-300 ${
              entered ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
            }`}
          >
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
        </div>

        {/* Right Column: Live 3D Spatial Vision & Smart-Glasses Scene (200ms stagger + foreground parallax) */}
        <div
          className={`perspective-[1200px] transition-all duration-700 ease-out delay-200 lg:col-span-7 ${
            entered ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
          }`}
        >
          <div
            style={{
              transform: `translate3d(${parallax.x.toFixed(2)}px, ${parallax.y.toFixed(2)}px, 0)`,
            }}
            className="transition-transform duration-200 ease-out"
          >
            <SpatialHero3D scene={activeScene} />
          </div>

          {/* Dedicated Emerald HUD Readout Card Outside the 3D Viewport */}
          <div className="mt-3 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.07] px-4 py-3.5 shadow-[0_0_25px_rgba(16,185,129,0.08)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                {activeScene.tag} · {activeScene.title}
              </span>
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                {activeScene.latencyLabel}
              </span>
            </div>
            <p className="mt-1.5 font-sans text-sm font-medium text-white">
              &ldquo;{activeScene.guidanceCaption}&rdquo;
            </p>
          </div>

          {/* 5 Clickable Scene Pills synced with the 3D viewport (300ms stagger) */}
          <div
            className={`mt-3.5 flex flex-wrap items-center justify-between gap-2 transition-all duration-700 ease-out delay-300 ${
              entered ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
            }`}
          >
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
