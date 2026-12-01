import React from "react";
import { Boxes, CheckCircle2, Clock, Cpu, Sparkles } from "lucide-react";
import type { ModelComponent } from "../types/a11yroute";

interface ModelRegistryPanelProps {
  models: ModelComponent[];
}

export const ModelRegistryPanel: React.FC<ModelRegistryPanelProps> = ({
  models,
}) => {
  return (
    <section
      aria-labelledby="registry-heading"
      className="ceramic-panel animate-fade-slide-up space-y-5 rounded-2xl p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD7] pb-4">
        <div className="flex items-center gap-3">
          <div className="recessed-well flex h-9 w-9 items-center justify-center rounded-lg text-[#141413]">
            <Boxes className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="registry-heading"
              className="font-display text-base font-bold tracking-tight text-[#141413]"
            >
              Model Registry &amp; Execution Capabilities
            </h2>
            <p className="text-xs text-[#575550]">
              Hardware-profiled inference engines and deterministic verification modules
              registered with the adaptive planner.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-3 py-1 font-mono text-xs font-semibold text-[#15803D]">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {models.length} ENGINES READY
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {models.map((m) => (
          <article
            key={m.id}
            className="flex flex-col justify-between rounded-xl border border-[#E2DFD7] bg-[#FFFFFF] p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-[#141413]/40"
          >
            <div>
              <div className="mb-2.5 flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#141413]">
                    {m.name}
                  </h3>
                  <p className="font-mono text-[11px] text-[#575550]">
                    {m.id} · {m.component_type}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#15803D]">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  {m.availability_status}
                </span>
              </div>

              <p className="mb-3 text-xs leading-relaxed text-[#575550]">
                {m.documentation_note}
              </p>

              <div className="mb-3 space-y-2">
                <div className="flex flex-wrap gap-1">
                  {m.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="recessed-well rounded-md px-2 py-0.5 font-mono text-[10px] text-[#141413]"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1">
                  {m.supported_categories.map((cat) => (
                    <span
                      key={cat}
                      className="rounded border border-[#BFDBFE] bg-[#DBEAFE] px-1.5 py-0.5 font-mono text-[9px] font-medium text-[#1D4ED8]"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-2 space-y-1.5 border-t border-[#E2DFD7] pt-2.5 font-mono text-[11px] text-[#575550]">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3 text-[#8A867E]" aria-hidden="true" />
                  Ref Latency: <strong className="text-[#141413]">{m.expected_latency_ms} ms</strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Cpu className="h-3 w-3 text-[#8A867E]" aria-hidden="true" />
                  Weight: <strong className="text-[#141413]">{m.expected_cost_units.toFixed(1)} u</strong>
                </span>
              </div>
              <div className="inline-flex items-center gap-1 text-[10px] text-[#8A867E]">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {m.execution_method}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
