import { useCallback, useEffect, useState } from "react";
import { api, API_BASE_URL } from "./api/client";
import { A11yLogo } from "./components/A11yLogo";
import { BenchmarkLabPanel } from "./components/BenchmarkLabPanel";
import { type AppSection, HeroShowcase } from "./components/HeroShowcase";
import { HistoryMetricsPanel } from "./components/HistoryMetricsPanel";
import { LiveCameraSection } from "./components/LiveCameraSection";
import { ModelRegistryPanel } from "./components/ModelRegistryPanel";
import { TestScenariosSection } from "./components/TestScenariosSection";
import type {
  BenchmarkRunReport,
  ModelComponent,
  SystemMetrics,
  TaskExecutionResponse,
} from "./types/a11yroute";

const NAV_ITEMS: Array<{ id: AppSection; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "live-camera", label: "Live Camera" },
  { id: "test-scenarios", label: "Test Scenarios" },
  { id: "benchmarks", label: "Benchmark Proof" },
  { id: "architecture", label: "5-Model Architecture" },
];

export function App() {
  const [activeSection, setActiveSection] = useState<AppSection>("overview");
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [models, setModels] = useState<ModelComponent[]>([]);
  const [history, setHistory] = useState<TaskExecutionResponse[]>([]);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [benchmarkReport, setBenchmarkReport] =
    useState<BenchmarkRunReport | null>(null);
  const [isRunningBenchmark, setIsRunningBenchmark] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const navigateToSection = useCallback((section: AppSection) => {
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const refreshTelemetry = useCallback(async () => {
    try {
      const [hist, met] = await Promise.all([
        api.getHistory(25),
        api.getMetrics(),
      ]);
      setHistory(hist);
      setMetrics(met);
    } catch {
      // Ignore background telemetry refresh errors
    }
  }, []);

  const loadDashboardData = useCallback(async () => {
    try {
      setError(null);
      const [, m, hist, met] = await Promise.all([
        api.getHealth(),
        api.getModels(),
        api.getHistory(25),
        api.getMetrics(),
      ]);
      setModels(m);
      setHistory(hist);
      setMetrics(met);

      try {
        const latestBench = await api.getLatestBenchmark();
        setBenchmarkReport(latestBench);
      } catch {
        // No benchmark run persisted yet
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `Runtime unreachable at ${API_BASE_URL}: ${err.message}`
          : "Failed to connect to A11yRoute backend."
      );
    }
  }, []);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const handleRunBenchmark = async () => {
    try {
      setIsRunningBenchmark(true);
      setError(null);
      const report = await api.runBenchmarkSuite();
      setBenchmarkReport(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run benchmark.");
    } finally {
      setIsRunningBenchmark(false);
    }
  };

  const handleSelectLogEntry = () => {
    navigateToSection("test-scenarios");
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#08090D] text-[#F8FAFC]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-emerald-500 focus:px-4 focus:py-2 focus:font-sans focus:text-xs focus:font-semibold focus:text-slate-950"
      >
        Skip to main content
      </a>

      {/* Sticky Glass Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#08090D]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => navigateToSection("overview")}
            className="flex items-center gap-3 text-left transition-all duration-150 active:scale-[0.98]"
          >
            <A11yLogo className="h-9 w-9 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-sans text-lg font-bold tracking-tight text-white">
                  A11yRoute
                </span>
                {isSpeaking && (
                  <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-rose-400">
                    Speaking
                  </span>
                )}
              </div>
              <p className="hidden text-xs text-slate-400 sm:block">
                Self-Optimizing AI Inference Runtime for Assistive Wearables
              </p>
            </div>
          </button>

          <nav
            role="tablist"
            aria-label="Presentation sections"
            className="flex flex-wrap items-center gap-1.5"
          >
            {NAV_ITEMS.map((item) => {
              const selected = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => navigateToSection(item.id)}
                  className={`rounded-xl border px-3.5 py-2 font-sans text-xs font-semibold transition-all duration-150 active:scale-[0.98] sm:text-sm ${
                    selected
                      ? "border-emerald-400/50 bg-emerald-500 text-slate-950"
                      : "border-transparent text-slate-300 hover:border-white/25 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {error && (
          <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 font-mono text-xs text-rose-300"
            >
              [Runtime Notice] {error}
            </div>
          </div>
        )}

        <div key={activeSection} className="animate-fade-slide-up">
          {activeSection === "overview" && (
            <>
              <HeroShowcase onNavigateSection={navigateToSection} />

              <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
                <div className="flex justify-end border-t border-white/[0.08] pt-6">
                  <button
                    type="button"
                    onClick={() => navigateToSection("live-camera")}
                    className="rounded-xl border border-white/10 bg-[#11131A] px-5 py-3 font-sans text-sm font-semibold text-white transition-all duration-150 hover:border-white/25 hover:bg-white/5 active:scale-[0.98]"
                  >
                    Continue to Live Camera →
                  </button>
                </div>
              </div>
            </>
          )}

          {activeSection === "live-camera" && (
            <>
              <LiveCameraSection
                metrics={metrics}
                onTelemetryUpdated={refreshTelemetry}
                onSpeakingChange={setIsSpeaking}
              />

              <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-6">
                  <button
                    type="button"
                    onClick={() => navigateToSection("overview")}
                    className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 font-sans text-xs font-semibold text-slate-300 transition-all duration-150 hover:border-white/25 hover:bg-white/10 hover:text-white active:scale-[0.98]"
                  >
                    ← Back to Overview
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection("test-scenarios")}
                    className="rounded-xl border border-white/10 bg-[#11131A] px-5 py-3 font-sans text-sm font-semibold text-white transition-all duration-150 hover:border-white/25 hover:bg-white/5 active:scale-[0.98]"
                  >
                    Continue to Test Scenarios →
                  </button>
                </div>
              </div>
            </>
          )}

          {activeSection === "test-scenarios" && (
            <>
              <TestScenariosSection
                metrics={metrics}
                onTelemetryUpdated={refreshTelemetry}
                onSpeakingChange={setIsSpeaking}
              />

              <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-6">
                  <button
                    type="button"
                    onClick={() => navigateToSection("live-camera")}
                    className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 font-sans text-xs font-semibold text-slate-300 transition-all duration-150 hover:border-white/25 hover:bg-white/10 hover:text-white active:scale-[0.98]"
                  >
                    ← Back to Live Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection("benchmarks")}
                    className="rounded-xl border border-white/10 bg-[#11131A] px-5 py-3 font-sans text-sm font-semibold text-white transition-all duration-150 hover:border-white/25 hover:bg-white/5 active:scale-[0.98]"
                  >
                    Continue to Benchmark Proof →
                  </button>
                </div>
              </div>
            </>
          )}

          {activeSection === "benchmarks" && (
            <>
              <BenchmarkLabPanel
                report={benchmarkReport}
                isRunning={isRunningBenchmark}
                onRunBenchmark={handleRunBenchmark}
                exportJsonUrl={api.getBenchmarkExportUrl("json")}
                exportCsvUrl={api.getBenchmarkExportUrl("csv")}
              />

              <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-6">
                  <button
                    type="button"
                    onClick={() => navigateToSection("test-scenarios")}
                    className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 font-sans text-xs font-semibold text-slate-300 transition-all duration-150 hover:border-white/25 hover:bg-white/10 hover:text-white active:scale-[0.98]"
                  >
                    ← Back to Test Scenarios
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection("architecture")}
                    className="rounded-xl border border-white/10 bg-[#11131A] px-5 py-3 font-sans text-sm font-semibold text-white transition-all duration-150 hover:border-white/25 hover:bg-white/5 active:scale-[0.98]"
                  >
                    Continue to 5-Model Architecture →
                  </button>
                </div>
              </div>
            </>
          )}

          {activeSection === "architecture" && (
            <>
              <ModelRegistryPanel models={models} />
              <HistoryMetricsPanel
                metrics={metrics}
                history={history}
                onSelectHistory={handleSelectLogEntry}
              />

              <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-6">
                  <button
                    type="button"
                    onClick={() => navigateToSection("benchmarks")}
                    className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 font-sans text-xs font-semibold text-slate-300 transition-all duration-150 hover:border-white/25 hover:bg-white/10 hover:text-white active:scale-[0.98]"
                  >
                    ← Back to Benchmark Proof
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection("overview")}
                    className="rounded-xl border border-white/10 bg-[#11131A] px-5 py-3 font-sans text-sm font-semibold text-white transition-all duration-150 hover:border-white/25 hover:bg-white/5 active:scale-[0.98]"
                  >
                    Return to Overview →
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
