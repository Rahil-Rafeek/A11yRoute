import type {
  BenchmarkRunReport,
  HealthResponse,
  ModelComponent,
  SystemMetrics,
  TaskExecutionResponse,
  TaskRequestPayload,
} from "../types/a11yroute";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";

async function parseErrorResponse(response: Response): Promise<never> {
  let message = `HTTP ${response.status} (${response.statusText || "Request failed"})`;
  try {
    const errBody = await response.json();
    if (errBody?.message) {
      message = `HTTP ${response.status}: ${errBody.message}${
        errBody?.details ? ` — ${JSON.stringify(errBody.details)}` : ""
      }`;
    } else if (errBody?.detail) {
      message = `HTTP ${response.status}: ${
        typeof errBody.detail === "string"
          ? errBody.detail
          : JSON.stringify(errBody.detail)
      }`;
    }
  } catch {
    // Ignore JSON parse errors on error payloads
  }
  throw new Error(message);
}

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    await parseErrorResponse(response);
  }

  return (await response.json()) as T;
}

export const api = {
  getHealth: () => requestJson<HealthResponse>("/health"),
  getModels: () => requestJson<ModelComponent[]>("/api/v1/models"),
  getHistory: (limit = 15) =>
    requestJson<TaskExecutionResponse[]>(`/api/v1/history?limit=${limit}`),
  getMetrics: () => requestJson<SystemMetrics>("/api/v1/metrics"),
  routeTask: (payload: TaskRequestPayload) =>
    requestJson<TaskExecutionResponse>("/api/v1/tasks/route", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  routeTaskWithImage: async (
    payload: TaskRequestPayload,
    imageFile: File | null,
    options?: { signal?: AbortSignal; timeoutMs?: number }
  ): Promise<TaskExecutionResponse> => {
    const formData = new FormData();
    formData.append("task_description", payload.task_description);
    formData.append("modality", payload.modality);
    formData.append("environment", payload.environment);
    formData.append("safety_critical", String(payload.safety_critical));
    formData.append("budget_tier", payload.budget_tier);
    formData.append("max_latency_ms", String(payload.max_latency_ms ?? 2500));
    if (payload.max_cost_units !== undefined) {
      formData.append("max_cost_units", String(payload.max_cost_units));
    }
    if (payload.source) {
      formData.append("source", payload.source);
    }
    formData.append("offline_mode", String(Boolean(payload.offline_mode)));
    if (payload.image_metadata) {
      formData.append("low_light", String(payload.image_metadata.low_light));
      formData.append("motion_blur", String(payload.image_metadata.motion_blur));
      formData.append("high_clutter", String(payload.image_metadata.high_clutter));
    }
    if (imageFile) {
      formData.append("image", imageFile);
    }

    const timeoutMs = options?.timeoutMs ?? 12000;
    const controller = new AbortController();
    let timedOut = false;

    const externalSignal = options?.signal;
    const handleExternalAbort = () => {
      controller.abort(externalSignal?.reason);
    };
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort(externalSignal.reason);
      } else {
        externalSignal.addEventListener("abort", handleExternalAbort, { once: true });
      }
    }

    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/api/v1/tasks/route-with-image`, {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });
    } catch (err) {
      if (timedOut) {
        throw new Error(
          `Inference request timed out after ${Math.round(timeoutMs / 1000)}s.`
        );
      }
      throw err;
    } finally {
      window.clearTimeout(timeoutId);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", handleExternalAbort);
      }
    }
    if (!response.ok) {
      await parseErrorResponse(response);
    }
    return (await response.json()) as TaskExecutionResponse;
  },
  runBenchmarkSuite: () =>
    requestJson<BenchmarkRunReport>("/api/v1/benchmark/run", {
      method: "POST",
    }),
  getLatestBenchmark: () =>
    requestJson<BenchmarkRunReport>("/api/v1/benchmark/latest"),
  getBenchmarkExportUrl: (format: "json" | "csv" = "json") =>
    `${API_BASE_URL}/api/v1/benchmark/export?format=${format}`,
};

export { API_BASE_URL };
