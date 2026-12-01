import React from "react";
import type { ModelComponent } from "../types/a11yroute";

interface ModelRegistryPanelProps {
  models: ModelComponent[];
}

export const ModelRegistryPanel: React.FC<ModelRegistryPanelProps> = ({
  models,
}) => {
  return (
    <section aria-labelledby="registry-heading" className="divide-y divide-[#181816]">
      <div className="flex flex-wrap items-end justify-between gap-4 p-6">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
            01 // COMPONENT SPECIFICATION
          </span>
          <h2
            id="registry-heading"
            className="mt-1 font-sans text-2xl font-semibold tracking-[-0.02em] text-[#181816]"
          >
            Registered Execution Engines
          </h2>
          <p className="mt-1 text-xs text-[#6B6860]">
            Edge perception, contextual reasoning, and verification engines registered
            with the adaptive planner.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 font-mono text-[11px] uppercase tracking-[0.12em]">
          <span className="border border-[#181816] px-2.5 py-0.5 font-semibold text-[#181816]">
            {models.length} ENGINES EXECUTABLE
          </span>
          <span className="text-[#6B6860]">
            ONNX CPU · FOOTPRINT: 42.8 MB · JETSON / PI READY
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-[#181816] md:grid-cols-2 md:divide-x">
        {models.map((m, idx) => (
          <article key={m.id} className="flex flex-col justify-between p-6">
            <div>
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#6B6860]">
                    ENGINE {String(idx + 1).padStart(2, "0")} ·{" "}
                    {m.component_type.toUpperCase()}
                  </span>
                  <h3 className="mt-1 font-sans text-lg font-semibold tracking-[-0.01em] text-[#181816]">
                    {m.name}
                  </h3>
                  <p className="font-mono text-[11px] text-[#6B6860]">{m.id}</p>
                </div>
                <span className="shrink-0 border border-[#181816] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#181816]">
                  {m.availability_status}
                </span>
              </div>

              <p className="mb-4 text-xs leading-relaxed text-[#6B6860]">
                {m.documentation_note}
              </p>

              <div className="mb-4 flex flex-wrap gap-1.5">
                {m.capabilities.map((cap) => (
                  <span
                    key={cap}
                    className="border border-[#181816]/40 px-2 py-0.5 font-mono text-[10px] text-[#181816]"
                  >
                    {cap}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#181816] pt-3 font-mono text-[11px] tabular-nums uppercase text-[#181816]">
              <span>REF: {m.expected_latency_ms} MS</span>
              <span>WEIGHT: {m.expected_cost_units.toFixed(1)} U</span>
              <span className="text-[#6B6860]">{m.execution_method}</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
