import React from "react";
import type { ModelComponent } from "../types/a11yroute";

interface ModelRegistryPanelProps {
  models: ModelComponent[];
}

export const ModelRegistryPanel: React.FC<ModelRegistryPanelProps> = ({
  models,
}) => {
  return (
    <section aria-labelledby="registry-heading" className="divide-y-2 divide-[#FACC15]">
      <div className="flex flex-wrap items-end justify-between gap-4 bg-[#121215] p-6">
        <div>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FACC15]">
            AI Engines Available on Device &amp; Cloud
          </span>
          <h2
            id="registry-heading"
            className="mt-1 font-sans text-2xl font-bold tracking-[-0.02em] text-[#FAFAFA]"
          >
            Registered AI Models
          </h2>
          <p className="mt-1 text-xs text-[#A1A1AA] md:text-sm">
            Lightweight local models run immediately on the wearable; Cloud AI is reserved strictly for uncertain or high-risk scenes.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 font-mono text-[11px] uppercase tracking-wider">
          <span className="bg-[#FACC15] px-2.5 py-0.5 font-semibold text-black">
            {models.length} Active Engines
          </span>
          <span className="text-[#A1A1AA]">
            ONNX CPU · 42.8 MB Local Footprint
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y-2 divide-[#FACC15] md:grid-cols-2 md:divide-x-2">
        {models.map((m, idx) => {
          const isCloudVlm = m.id === "vlm_contextual_reasoner";
          return (
            <article key={m.id} className="flex flex-col justify-between bg-[#09090B] p-6">
              <div>
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[#FACC15]">
                      Engine {String(idx + 1).padStart(2, "0")} ·{" "}
                      {m.component_type.toUpperCase()}
                    </span>
                    <h3 className="mt-1 font-sans text-lg font-bold tracking-[-0.01em] text-[#FAFAFA]">
                      {m.name}
                    </h3>
                    <p className="font-mono text-[11px] text-[#A1A1AA]">{m.id}</p>
                  </div>
                  <span
                    className={`shrink-0 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                      isCloudVlm
                        ? "bg-[#EF4444]/15 text-[#EF4444]"
                        : "bg-zinc-900 text-[#FACC15]"
                    }`}
                  >
                    {m.availability_status}
                  </span>
                </div>

                <p className="mb-4 text-xs leading-relaxed text-[#A1A1AA]">
                  {m.documentation_note}
                </p>

                <div className="mb-4 flex flex-wrap gap-1.5">
                  {m.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="bg-zinc-900 px-2.5 py-0.5 font-mono text-[10px] text-zinc-300"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#FACC15] pt-3 font-mono text-[11px] tabular-nums uppercase text-[#FAFAFA]">
                <span className="text-[#FACC15]">Target: {m.expected_latency_ms} ms</span>
                <span>Cost Weight: {m.expected_cost_units.toFixed(1)} u</span>
                <span className="text-[#A1A1AA]">{m.execution_method}</span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
