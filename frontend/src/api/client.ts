import type {
  HealthResponse,
  ModelComponent,
  SystemMetrics,
  TaskExecutionResponse,
  TaskRequestPayload,
} from "../types/a11yroute";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errBody = await response.json();
      if (errBody?.message) {
        message = errBody.message;
      } else if (errBody?.detail) {
        message = typeof errBody.detail === "string" ? errBody.detail : JSON.stringify(errBody.detail);
      }
    } catch {
      // Ignore JSON parse errors on error payloads
    }
    throw new Error(message);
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
};

export { API_BASE_URL };

