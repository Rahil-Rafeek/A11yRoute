export type Modality = "image" | "text" | "image_text" | "video_frame";
export type EnvironmentType =
  | "indoor"
  | "outdoor"
  | "street_crossing"
  | "document"
  | "unknown";
export type BudgetTier = "low" | "balanced" | "high";
export type AvailabilityStatus = "executable" | "configured" | "unavailable";
export type BudgetStatus =
  | "within_budget"
  | "constrained_fallback"
  | "over_budget_warning";

export interface ImageMetadata {
  low_light: boolean;
  motion_blur: boolean;
  high_clutter: boolean;
}

export interface TaskRequestPayload {
  task_description: string;
  modality: Modality;
  environment: EnvironmentType;
  safety_critical: boolean;
  budget_tier: BudgetTier;
  max_latency_ms?: number;
  max_cost_units?: number;
  image_metadata?: ImageMetadata;
}

export interface ScoreFactor {
  name: string;
  delta: number;
  reason: string;
}

export interface TaskProfile {
  task_category: string;
  complexity_score: number;
  complexity_level: "low" | "moderate" | "high";
  required_capabilities: string[];
  routing_requirements: string[];
  factors: ScoreFactor[];
}

export interface RiskAssessment {
  risk_score: number;
  risk_level: "low" | "moderate" | "high" | "critical";
  requires_verification: boolean;
  uncertainty_flags: string[];
  factors: ScoreFactor[];
}

export interface BudgetConstraints {
  tier: BudgetTier;
  max_latency_ms: number;
  max_cost_units: number;
  overridden_by_user: boolean;
}

export interface ModelComponent {
  id: string;
  name: string;
  component_type: string;
  supported_categories: string[];
  capabilities: string[];
  expected_cost_units: number;
  expected_latency_ms: number;
  availability_status: AvailabilityStatus;
  execution_method: string;
  documentation_note: string;
}

export interface PlanNode {
  step_index: number;
  component_id: string;
  component_name: string;
  component_type: string;
  role_in_plan: string;
  availability_status: AvailabilityStatus;
  expected_latency_ms: number;
  expected_cost_units: number;
  selection_reason: string;
  depends_on: string[];
}

export interface PlanEdge {
  source: string;
  target: string;
  condition: string;
}

export interface ExecutionPlan {
  pathway_id: string;
  pathway_name: string;
  nodes: PlanNode[];
  edges: PlanEdge[];
  estimated_total_latency_ms: number;
  estimated_total_cost_units: number;
  fixed_baseline_latency_ms: number;
  fixed_baseline_cost_units: number;
  estimated_latency_savings_pct: number;
  estimated_cost_savings_pct: number;
  budget_status: BudgetStatus;
  skipped_components: string[];
  decision_rationale: string[];
}

export interface StageExecutionResult {
  component_id: string;
  component_name: string;
  status: string;
  detail: string;
  measured_ms: number;
}

export interface VerificationReport {
  plan_valid: boolean;
  capability_coverage_complete: boolean;
  missing_capabilities: string[];
  safety_gate_satisfied: boolean;
  notes: string[];
}

export interface TaskExecutionResponse {
  task_id: string;
  submitted_at: string;
  task_description: string;
  modality: Modality;
  environment: EnvironmentType;
  profile: TaskProfile;
  risk: RiskAssessment;
  budget: BudgetConstraints;
  plan: ExecutionPlan;
  execution_stages: StageExecutionResult[];
  verification: VerificationReport;
  orchestration_latency_ms: number;
}

export interface HealthResponse {
  status: string;
  app_name: string;
  version: string;
  environment: string;
  executable_components: number;
  configured_components: number;
  total_tasks_routed: number;
}

export interface SystemMetrics {
  total_tasks_routed: number;
  avg_orchestration_latency_ms: number;
  avg_estimated_latency_savings_pct: number;
  avg_estimated_cost_savings_pct: number;
  pathway_distribution: Record<string, number>;
  category_distribution: Record<string, number>;
  risk_distribution: Record<string, number>;
}

