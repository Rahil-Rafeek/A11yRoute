import React, { useEffect, useState } from "react";

export type AppSection = "overview" | "router" | "benchmarks" | "architecture";

interface HeroSceneSpec {
  id: string;
  tag: string;
  title: string;
  caption: string;
  imageUrl: string;
  badgeText: string;
  badgeTone: "emerald" | "coral" | "amber";
  hudOverlay: "crosswalk" | "medicine" | "low_battery" | "exit_sign" | "crowded";
  latencyLabel: string;
  savingsLabel: string;
}

const HERO_SCENES: HeroSceneSpec[] = [
  {
    id: "street_crosswalk",
    tag: "01 · Street Crosswalk",
    title: "YOLOv8n Fast Local Hazard Detection",
    caption:
      "Street bus and pedestrians detected instantly on device without waiting for a slow cloud round-trip.",
    imageUrl: "/samples/street_bus.jpg",
    badgeText: "Local YOLOv8n · 42ms · Cloud VLM Skipped (Battery Saved)",
    badgeTone: "emerald",
    hudOverlay: "crosswalk",
    latencyLabel: "42 ms local",
    savingsLabel: "91% cost saved",
  },
  {
    id: "medicine_dosage",
    tag: "02 · Medicine Dosage Label",
    title: "PP-OCRv4 + Low-Confidence VLM Escalation",
    caption:
      "OCR reads dosage text locally first and auto-escalates to Cloud VLM only when confidence drops below threshold.",
    imageUrl: "/samples/medicine_label.png",
    badgeText: "Low Confidence Detected → Auto-Escalated to Cloud VLM",
    badgeTone: "coral",
    hudOverlay: "medicine",
    latencyLabel: "OCR Conf: 74%",
    savingsLabel: "Safety Verified",
  },
  {
    id: "low_battery_mode",
    tag: "03 · Low-Battery Mode",
    title: "Strict 250ms Budget Pruning",
    caption:
      "Under strict battery-saver budgets, heavy cloud stages are pruned while flagging uncertainty clearly to the wearer.",
    imageUrl: "/samples/blurry_dark_frame.png",
    badgeText: "Budget Gate Active · Heavy Cloud Models Pruned",
    badgeTone: "amber",
    hudOverlay: "low_battery",
    latencyLabel: "< 250 ms cap",
    savingsLabel: "Cloud Pruned",
  },
  {
    id: "exit_sign",
    tag: "04 · Emergency Exit Sign",
    title: "YOLOv8n + PP-OCRv4 Local Cascade",
    caption:
      "Combines spatial doorway detection with optical sign reading locally while still avoiding heavy Cloud VLM calls.",
    imageUrl: "/samples/exit_door_scene.jpg",
    badgeText: "Detect + Read Local Cascade · Cloud VLM Skipped",
    badgeTone: "emerald",
    hudOverlay: "exit_sign",
    latencyLabel: "~90 ms local",
    savingsLabel: "62% cost saved",
  },
  {
    id: "crowded_unclear",
    tag: "05 · Crowded / Unclear Scene",
    title: "Low-Visibility Cloud VLM Escalation",
    caption:
      "Heavy night rain, headlight glare, and overlapping silhouettes cause low local confidence—auto-escalating to Cloud VLM.",
    imageUrl: "/samples/crowded_rain_scene.jpg",
    badgeText: "Rain Glare & Ambiguity → Auto-Escalated to Cloud VLM",
    badgeTone: "coral",
    hudOverlay: "crowded",
    latencyLabel: "Low Conf (41%)",
    savingsLabel: "Safety Verified",
  },
];

interface HeroShowcaseProps {
  onNavigateSection: (section: AppSection) => void;
}

export const HeroShowcase: React.FC<HeroShowcaseProps> = ({
  onNavigateSection,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % HERO_SCENES.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);

  const activeScene = HERO_SCENES[activeIndex];

  const badgeStyles =
    activeScene.badgeTone === "emerald"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
      : activeScene.badgeTone === "coral"
        ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
        : "border-amber-500/40 bg-amber-500/15 text-amber-300";

  return (
    <section
      aria-labelledby="hero-headline"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16"
    >
      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left Column: Value Proposition */}
        <div className="lg:col-span-6">
          <h1
            id="hero-headline"
            className="font-sans text-4xl font-bold tracking-tight text-white md:text-5xl md:leading-[1.1]"
          >
            Smart AI Routing for Assistive Wearables.
          </h1>

          <p className="mt-5 text-lg leading-relaxed text-slate-400">
            Instead of sending every camera frame to a slow, expensive Cloud AI,
            A11yRoute dynamically builds an optimal execution path&mdash;handling urgent
            street hazards locally in &lt;50ms and escalating to Cloud VLM only when
            uncertainty or risk demands it.
          </p>

          {/* 2 Clear Action Buttons */}
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigateSection("router")}
              className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-6 py-3.5 font-sans text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              Try Live Interactive Router →
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection("benchmarks")}
              className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/5 px-6 py-3.5 font-sans text-sm font-semibold text-white transition hover:bg-white/10"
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

        {/* Right Column: Animated Visual Scene Previewer (5 Clickable Scenes) */}
        <div className="lg:col-span-6">
          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 shadow-2xl shadow-black/50 transition-all duration-500">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-emerald-400">
                  {activeScene.tag}
                </span>
                <h2 className="mt-0.5 font-sans text-lg font-semibold text-white">
                  {activeScene.title}
                </h2>
              </div>

              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-slate-200">
                {activeScene.latencyLabel}
              </span>
            </div>

            <div
              key={activeScene.id}
              className="animate-fade-slide-up relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-white/10 bg-[#08090D]"
            >
              <img
                src={activeScene.imageUrl}
                alt={activeScene.tag}
                className="h-full w-full object-cover opacity-90 transition-all duration-500"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08090D]/90 via-transparent to-[#08090D]/30" />

              {activeScene.hudOverlay === "crosswalk" && (
                <svg
                  viewBox="0 0 640 400"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <rect
                    x="130"
                    y="68"
                    width="245"
                    height="195"
                    rx="8"
                    fill="rgba(244, 63, 94, 0.14)"
                    stroke="#F43F5E"
                    strokeWidth="3"
                  />
                  <rect x="130" y="42" width="168" height="24" rx="4" fill="#F43F5E" />
                  <text
                    x="140"
                    y="58"
                    fill="#FFFFFF"
                    fontSize="12"
                    fontWeight="600"
                    fontFamily="Geist Mono, monospace"
                  >
                    HAZARD: BUS 89%
                  </text>
                  <rect
                    x="415"
                    y="150"
                    width="90"
                    height="135"
                    rx="6"
                    fill="rgba(16, 185, 129, 0.12)"
                    stroke="#10B981"
                    strokeWidth="2.5"
                  />
                  <rect x="415" y="126" width="110" height="22" rx="4" fill="#10B981" />
                  <text
                    x="423"
                    y="141"
                    fill="#08090D"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="Geist Mono, monospace"
                  >
                    PEDESTRIAN 84%
                  </text>
                </svg>
              )}

              {activeScene.hudOverlay === "medicine" && (
                <svg
                  viewBox="0 0 640 400"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <rect
                    x="110"
                    y="85"
                    width="420"
                    height="210"
                    rx="10"
                    fill="rgba(245, 158, 11, 0.10)"
                    stroke="#F59E0B"
                    strokeWidth="2.5"
                    strokeDasharray="8 5"
                  />
                  <rect x="110" y="58" width="215" height="24" rx="4" fill="#F59E0B" />
                  <text
                    x="120"
                    y="74"
                    fill="#08090D"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="Geist Mono, monospace"
                  >
                    PP-OCRv4 · CONFIDENCE 74%
                  </text>
                  <rect x="335" y="58" width="195" height="24" rx="4" fill="#F43F5E" />
                  <text
                    x="344"
                    y="74"
                    fill="#FFFFFF"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="Geist Mono, monospace"
                  >
                    &lt; 78% GATE · ESCALATING
                  </text>
                </svg>
              )}

              {activeScene.hudOverlay === "low_battery" && (
                <svg
                  viewBox="0 0 640 400"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <rect
                    x="48"
                    y="44"
                    width="544"
                    height="312"
                    rx="10"
                    fill="rgba(245, 158, 11, 0.06)"
                    stroke="#F59E0B"
                    strokeWidth="2"
                    strokeDasharray="6 6"
                  />
                  <rect x="68" y="64" width="250" height="26" rx="6" fill="#F59E0B" />
                  <text
                    x="80"
                    y="81"
                    fill="#08090D"
                    fontSize="11.5"
                    fontWeight="700"
                    fontFamily="Geist Mono, monospace"
                  >
                    BATTERY SAVER · 250MS CAP
                  </text>
                  <rect x="68" y="102" width="290" height="24" rx="6" fill="#11131A" stroke="#10B981" />
                  <text
                    x="80"
                    y="118"
                    fill="#10B981"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="Geist Mono, monospace"
                  >
                    CLOUD VLM PRUNED · 0 CLOUD CALLS
                  </text>
                </svg>
              )}

              {activeScene.hudOverlay === "exit_sign" && (
                <svg
                  viewBox="0 0 640 400"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <rect
                    x="210"
                    y="45"
                    width="150"
                    height="65"
                    rx="6"
                    fill="rgba(245, 158, 11, 0.14)"
                    stroke="#F59E0B"
                    strokeWidth="2.5"
                  />
                  <rect x="210" y="21" width="142" height="22" rx="4" fill="#F59E0B" />
                  <text
                    x="218"
                    y="36"
                    fill="#08090D"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="Geist Mono, monospace"
                  >
                    OCR: EXIT SIGN
                  </text>
                  <rect
                    x="245"
                    y="128"
                    width="115"
                    height="195"
                    rx="8"
                    fill="rgba(16, 185, 129, 0.12)"
                    stroke="#10B981"
                    strokeWidth="2.5"
                  />
                  <rect x="245" y="104" width="118" height="22" rx="4" fill="#10B981" />
                  <text
                    x="253"
                    y="119"
                    fill="#08090D"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="Geist Mono, monospace"
                  >
                    DOOR / PERSON
                  </text>
                </svg>
              )}

              {activeScene.hudOverlay === "crowded" && (
                <svg
                  viewBox="0 0 640 400"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <rect
                    x="208"
                    y="152"
                    width="75"
                    height="155"
                    rx="6"
                    fill="rgba(245, 158, 11, 0.12)"
                    stroke="#F59E0B"
                    strokeWidth="2.5"
                    strokeDasharray="6 4"
                  />
                  <rect x="208" y="128" width="122" height="22" rx="4" fill="#F59E0B" />
                  <text
                    x="216"
                    y="143"
                    fill="#08090D"
                    fontSize="10.5"
                    fontWeight="700"
                    fontFamily="Geist Mono, monospace"
                  >
                    PEDESTRIAN 41% (?)
                  </text>

                  <rect
                    x="492"
                    y="168"
                    width="102"
                    height="56"
                    rx="6"
                    fill="rgba(244, 63, 94, 0.14)"
                    stroke="#F43F5E"
                    strokeWidth="2.5"
                    strokeDasharray="6 4"
                  />
                  <rect x="462" y="144" width="132" height="22" rx="4" fill="#F43F5E" />
                  <text
                    x="470"
                    y="159"
                    fill="#FFFFFF"
                    fontSize="10.5"
                    fontWeight="700"
                    fontFamily="Geist Mono, monospace"
                  >
                    GLARE · VEHICLE 38%
                  </text>
                </svg>
              )}

              <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-medium backdrop-blur-md ${badgeStyles}`}
                >
                  {activeScene.badgeText}
                </span>
                <span className="rounded-lg border border-white/10 bg-[#08090D]/80 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 backdrop-blur-md">
                  {activeScene.savingsLabel}
                </span>
              </div>
            </div>

            {/* Caption + 5 Clickable Scene Dots */}
            <div className="mt-4 flex items-center justify-between gap-4">
              <p className="text-xs leading-relaxed text-slate-400">
                {activeScene.caption}
              </p>

              <div className="flex shrink-0 items-center gap-2" role="tablist" aria-label="5 Showcase Scenes">
                {HERO_SCENES.map((scene, idx) => {
                  const selected = idx === activeIndex;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-label={`View ${scene.tag}`}
                      onClick={() => setActiveIndex(idx)}
                      className={`h-2.5 rounded-full transition-all duration-300 ${
                        selected
                          ? "w-7 bg-emerald-400"
                          : "w-2.5 bg-white/20 hover:bg-white/40"
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
