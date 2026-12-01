import React from "react";
import { Boxes, CheckCircle2, Clock3 } from "lucide-react";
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
      className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Boxes className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          <div>
            <h2 id="registry-heading" className="text-base font-semibold text-white">
              Model &amp; Component Registry
            </h2>
            <p className="text-xs text-slate-400">
              Distinguishes executable Day 2 local models (YOLOv8n, PP-OCR ONNX) from Day 3 VLM escalation.
            </p>
          </div>
        </div>
        <span className="font-mono text-xs text-slate-400">
          {models.length} registered
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {models.map((m) => {
          const isExecutable = m.availability_status === "executable";
          return (
            <article
              key={m.id}
              className="flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-3.5"
            >
              <div>
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-white">{m.name}</h3>
                    <p className="font-mono text-[11px] text-slate-400">
                      {m.id} · {m.component_type}
                    </p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      isExecutable
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : "border-amber-500/40 bg-amber-500/10 text-amber-300"
                    }`}
                  >
                    {isExecutable ? (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Clock3 className="h-3 w-3" aria-hidden="true" />
                    )}
                    {m.availability_status}
                  </span>
                </div>

                <p className="mb-2.5 text-[11px] leading-relaxed text-slate-400">
                  {m.documentation_note}
                </p>

                <div className="mb-2 flex flex-wrap gap-1">
                  {m.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-2 font-mono text-[11px] text-slate-400">
                <span>Est: {m.expected_latency_ms} ms</span>
                <span>Cost: {m.expected_cost_units.toFixed(1)} u</span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};

