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
      className="studio-card animate-fade-slide-up space-y-5 rounded-2xl border border-slate-800/90 p-6 shadow-2xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
            <Boxes className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 id="registry-heading" className="text-base font-semibold text-white">
              Registered Execution Engines &amp; Capabilities
            </h2>
            <p className="text-xs text-slate-400">
              Production inference adapters and deterministic orchestration modules
              available to the adaptive planner.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-xs text-emerald-300">
          {models.length} engines online
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {models.map((m) => (
          <article
            key={m.id}
            className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4 transition hover:-translate-y-0.5 hover:border-cyan-500/40"
          >
            <div>
              <div className="mb-2.5 flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">{m.name}</h3>
                  <p className="font-mono text-[11px] text-cyan-300/90">
                    {m.id} · {m.component_type}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  {m.availability_status}
                </span>
              </div>

              <p className="mb-3 text-xs leading-relaxed text-slate-400">
                {m.documentation_note}
              </p>

              <div className="mb-3 space-y-2">
                <div className="flex flex-wrap gap-1">
                  {m.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-200"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1">
                  {m.supported_categories.map((cat) => (
                    <span
                      key={cat}
                      className="rounded border border-cyan-500/20 bg-cyan-950/25 px-1.5 py-0.5 font-mono text-[9px] text-cyan-300"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-2 space-y-1.5 border-t border-slate-800 pt-2.5 font-mono text-[11px] text-slate-400">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                  Ref Latency: {m.expected_latency_ms} ms
                </span>
                <span className="inline-flex items-center gap-1">
                  <Cpu className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                  Weight: {m.expected_cost_units.toFixed(1)} u
                </span>
              </div>
              <div className="inline-flex items-center gap-1 text-[10px] text-slate-500">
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
