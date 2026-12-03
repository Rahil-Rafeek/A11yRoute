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
  width?: number;
  height?: number;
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
  source?: "static" | "webcam";
  offline_mode?: boolean;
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
  triggered_by_escalation?: boolean;
  escalation_reason?: string | null;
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
  escalated_at_runtime?: boolean;
  escalation_reasons?: string[];
  escalation_blocked_by_budget?: boolean;
  budget_block_reason?: string | null;
}

export interface DetectedObject {
  label: string;
  confidence: number;
  bbox: number[];
  verified_local?: boolean;
  uncertain?: boolean;
  needs_vlm_escalation?: boolean;
}

export interface VisionOutput {
  detections: DetectedObject[];
  object_count: number;
  verified_count?: number;
  uncertain_count?: number;
  needs_vlm_escalation?: boolean;
  inference_ms: number;
  model_load_ms?: number | null;
  device: string;
  image_width?: number | null;
  image_height?: number | null;
}

export interface OcrLine {
  text: string;
  confidence: number;
  bbox: number[];
}

export interface OcrOutput {
  lines: OcrLine[];
  line_count: number;
  full_text: string;
  avg_confidence?: number | null;
  inference_ms: number;
  model_load_ms?: number | null;
  engine: string;
}

export interface VlmOutput {
  assistive_response: string;
  reasoning_summary: string;
  confidence: number;
  primary_objects?: string[];
  safety_warnings: string[];
  evidence_sources: string[];
  provider_mode: string;
  inference_latency_ms: number;
}

export interface BaselineComparison {
  fixed_pipeline_stages: string[];
  fixed_pipeline_latency_ms: number;
  fixed_pipeline_cost_units: number;
  adaptive_executed_stages: string[];
  adaptive_skipped_stages: string[];
  adaptive_escalated_stages: string[];
  adaptive_estimated_latency_ms: number;
  adaptive_actual_latency_ms: number;
  adaptive_cost_units: number;
  latency_saved_vs_fixed_ms: number;
  latency_savings_pct: number;
  cost_units_saved: number;
  cost_savings_pct: number;
  unnecessary_stages_avoided: string[];
}

export interface StageExecutionResult {
  component_id: string;
  component_name: string;
  status: string;
  detail: string;
  measured_ms: number;
  output?: Record<string, unknown> | null;
  triggered_by_escalation?: boolean;
  escalation_reason?: string | null;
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
  actual_total_latency_ms: number;
  has_image: boolean;
  image_filename?: string | null;
  image_width?: number | null;
  image_height?: number | null;
  vision_output?: VisionOutput | null;
  ocr_output?: OcrOutput | null;
  vlm_output?: VlmOutput | null;
  assistive_response?: string | null;
  safety_warnings?: string[];
  baseline_comparison?: BaselineComparison | null;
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
  avg_actual_latency_ms: number;
  avg_estimated_latency_savings_pct: number;
  avg_estimated_cost_savings_pct: number;
  total_images_processed: number;
  total_escalations?: number;
  total_budget_blocked_escalations?: number;
  pathway_distribution: Record<string, number>;
  category_distribution: Record<string, number>;
  risk_distribution: Record<string, number>;
}

export interface ScenarioBenchmarkResult {
  scenario_id: string;
  scenario_name: string;
  expected_behavior: string;
  has_image: boolean;
  image_asset?: string | null;
  fixed_stages_executed: string[];
  fixed_actual_latency_ms: number;
  fixed_cost_units: number;
  fixed_model_invocations: number;
  adaptive_pathway_id: string;
  adaptive_pathway_name: string;
  adaptive_stages_executed: string[];
  adaptive_skipped_stages: string[];
  adaptive_actual_latency_ms: number;
  adaptive_cost_units: number;
  adaptive_model_invocations: number;
  escalated_at_runtime: boolean;
  escalation_blocked_by_budget: boolean;
  escalation_reasons: string[];
  safety_gate_satisfied: boolean;
  latency_saved_ms: number;
  latency_savings_pct: number;
  cost_saved_units: number;
  cost_savings_pct: number;
  model_calls_saved: number;
}

export interface BenchmarkAggregateMetrics {
  total_scenarios: number;
  fixed_total_latency_ms: number;
  fixed_avg_latency_ms: number;
  adaptive_total_latency_ms: number;
  adaptive_avg_latency_ms: number;
  total_latency_saved_ms: number;
  avg_latency_savings_pct: number;
  fixed_total_cost_units: number;
  fixed_avg_cost_units: number;
  adaptive_total_cost_units: number;
  adaptive_avg_cost_units: number;
  total_cost_saved_units: number;
  avg_cost_savings_pct: number;
  fixed_total_model_invocations: number;
  adaptive_total_model_invocations: number;
  model_invocations_saved_pct: number;
  escalation_count: number;
  escalation_rate_pct: number;
  budget_blocked_count: number;
  budget_blocked_rate_pct: number;
  safety_gate_compliance_rate_pct: number;
  pathway_distribution: Record<string, number>;
}

export interface BenchmarkRunReport {
  run_id: string;
  executed_at: string;
  suite_duration_ms: number;
  scenarios: ScenarioBenchmarkResult[];
  aggregate: BenchmarkAggregateMetrics;
}
