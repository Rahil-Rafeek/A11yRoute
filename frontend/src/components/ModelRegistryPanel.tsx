import React from "react";
import type { ModelComponent } from "../types/a11yroute";

interface ModelRegistryPanelProps {
  models: ModelComponent[];
}

export const ModelRegistryPanel: React.FC<ModelRegistryPanelProps> = ({
  models,
}) => {
  return (
    <section
      id="models"
      aria-labelledby="registry-heading"
      className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8"
    >
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-mono text-xs font-medium uppercase tracking-wider text-emerald-400">
            Section 03 · 5-Component System Architecture
          </span>
          <h2
            id="registry-heading"
            className="mt-1 font-sans text-3xl font-bold tracking-tight text-white"
          >
            Modular Edge-to-Cloud Inference Engines
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Five registered components compose dynamically into lightweight local paths or verified Cloud VLM escalations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-medium text-emerald-400">
            {models.length} Active Engines
          </span>
          <span className="rounded-full border border-white/[0.08] bg-[#11131A] px-3 py-1 text-slate-300">
            ONNX CPU · 42.8 MB Local Footprint
          </span>
        </div>
      </div>

      {/* Clean 3 + 2 Responsive Grid */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-6">
        {models.map((m, idx) => {
          const isCloudVlm = m.id === "vlm_contextual_reasoner";
          const isOcr = m.id === "paddleocr_reader";
          const colSpanClass = idx < 3 ? "lg:col-span-2" : "lg:col-span-3";

          const roleAccent = isCloudVlm
            ? "text-rose-400"
            : isOcr
              ? "text-amber-400"
              : "text-emerald-400";
          const statusPill = isCloudVlm
            ? "bg-rose-500/15 text-rose-300"
            : isOcr
              ? "bg-amber-500/15 text-amber-300"
              : "bg-emerald-500/15 text-emerald-300";

          return (
            <article
              key={m.id}
              className={`flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#11131A] p-6 transition hover:border-white/20 ${colSpanClass}`}
            >
              <div>
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <span className={`font-mono text-[11px] uppercase tracking-wider ${roleAccent}`}>
                      Stage 0{idx + 1} · {m.component_type}
                    </span>
                    <h3 className="mt-1 font-sans text-lg font-bold text-white">
                      {m.name}
                    </h3>
                    <p className="font-mono text-[11px] text-slate-400">{m.id}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${statusPill}`}
                  >
                    {m.availability_status}
                  </span>
                </div>

                <p className="mb-4 text-xs leading-relaxed text-slate-400">
                  {m.documentation_note}
                </p>

                <div className="mb-4 flex flex-wrap gap-1.5">
                  {m.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="rounded-lg bg-white/5 px-2.5 py-1 font-mono text-[10px] text-slate-300"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3.5 font-mono text-[11px] text-slate-300">
                <span>
                  Target:{" "}
                  <strong className="text-white">{m.expected_latency_ms} ms</strong>
                </span>
                <span>
                  Weight:{" "}
                  <strong className="text-white">{m.expected_cost_units.toFixed(1)} u</strong>
                </span>
                <span className="text-slate-400">{m.execution_method}</span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
