"""Pydantic schemas for A11yRoute requests, profiling, routing, registry, and metrics."""

from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class Modality(str, Enum):
    IMAGE = "image"
    TEXT = "text"
    IMAGE_TEXT = "image_text"
    VIDEO_FRAME = "video_frame"


class EnvironmentType(str, Enum):
    INDOOR = "indoor"
    OUTDOOR = "outdoor"
    STREET_CROSSING = "street_crossing"
    DOCUMENT = "document"
    UNKNOWN = "unknown"


class BudgetTier(str, Enum):
    LOW = "low"
    BALANCED = "balanced"
    HIGH = "high"


class TaskCategory(str, Enum):
    OBJECT_NAVIGATION = "object_navigation"
    DOCUMENT_READING = "document_reading"
    SCENE_REASONING = "scene_reasoning"
    MULTIMODAL_ASSIST = "multimodal_assist"
    GENERAL_QUERY = "general_query"


class ComplexityLevel(str, Enum):
    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"


class RiskLevel(str, Enum):
    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"
    CRITICAL = "critical"


class AvailabilityStatus(str, Enum):
    EXECUTABLE = "executable"
    CONFIGURED = "configured"
    UNAVAILABLE = "unavailable"


class ComponentType(str, Enum):
    RULE_PROFILER = "rule_profiler"
    DETECTOR = "detector"
    OCR = "ocr"
    VLM = "vlm"
    CLASSIFIER = "classifier"
    VERIFIER = "verifier"


class BudgetStatus(str, Enum):
    WITHIN_BUDGET = "within_budget"
    CONSTRAINED_FALLBACK = "constrained_fallback"
    OVER_BUDGET_WARNING = "over_budget_warning"


class ImageMetadata(BaseModel):
    """Optional metadata describing an incoming visual frame."""

    width: Optional[int] = Field(default=None, ge=1, le=16384)
    height: Optional[int] = Field(default=None, ge=1, le=16384)
    low_light: bool = False
    motion_blur: bool = False
    high_clutter: bool = False


class TaskRequest(BaseModel):
    """Incoming assistive-technology task submitted for adaptive routing."""

    task_description: str = Field(
        ...,
        min_length=3,
        max_length=2000,
        description="Natural language description of the user's assistive need.",
    )
    modality: Modality = Field(default=Modality.IMAGE)
    environment: EnvironmentType = Field(default=EnvironmentType.UNKNOWN)
    safety_critical: bool = Field(
        default=False,
        description="Whether errors could directly impact user physical or medical safety.",
    )
    budget_tier: BudgetTier = Field(default=BudgetTier.BALANCED)
    max_latency_ms: Optional[int] = Field(
        default=None,
        ge=50,
        le=30000,
        description="Optional explicit latency ceiling in milliseconds.",
    )
    max_cost_units: Optional[float] = Field(
        default=None,
        gt=0.0,
        le=100.0,
        description="Optional explicit computational cost ceiling.",
    )
    source: Optional[str] = Field(
        default=None,
        description="Origin of the visual frame ('static' | 'webcam')",
    )
    offline_mode: bool = Field(
        default=False,
        description="When True, simulate offline failover and skip Cloud VLM calls.",
    )
    image_metadata: Optional[ImageMetadata] = None


class ScoreFactor(BaseModel):
    """Single explainable factor contributing to complexity or risk."""

    name: str
    delta: float
    reason: str


class TaskProfile(BaseModel):
    """Result of the transparent rule-based task complexity profiler."""

    task_category: TaskCategory
    complexity_score: float = Field(..., ge=0.0, le=1.0)
    complexity_level: ComplexityLevel
    required_capabilities: List[str]
    routing_requirements: List[str]
    factors: List[ScoreFactor]


class RiskAssessment(BaseModel):
    """Result of the assistive-technology risk and uncertainty module."""

    risk_score: float = Field(..., ge=0.0, le=1.0)
    risk_level: RiskLevel
    requires_verification: bool
    uncertainty_flags: List[str]
    factors: List[ScoreFactor]


class BudgetConstraints(BaseModel):
    """Resolved computational budget for the task."""

    tier: BudgetTier
    max_latency_ms: int
    max_cost_units: float
    overridden_by_user: bool


class ModelComponent(BaseModel):
    """Entry in the A11yRoute model and component registry."""

    id: str
    name: str
    component_type: ComponentType
    supported_categories: List[TaskCategory]
    capabilities: List[str]
    expected_cost_units: float = Field(..., ge=0.0)
    expected_latency_ms: int = Field(..., ge=0)
    availability_status: AvailabilityStatus
    execution_method: str
    documentation_note: str


class PlanNode(BaseModel):
    """Single computational stage in the routed execution DAG/sequence."""

    step_index: int
    component_id: str
    component_name: str
    component_type: ComponentType
    role_in_plan: str
    availability_status: AvailabilityStatus
    expected_latency_ms: int
    expected_cost_units: float
    selection_reason: str
    depends_on: List[str] = Field(default_factory=list)
    triggered_by_escalation: bool = False
    escalation_reason: Optional[str] = None


class PlanEdge(BaseModel):
    """Directed dependency edge between stages in the execution plan."""

    source: str
    target: str
    condition: str = "always"


class ExecutionPlan(BaseModel):
    """Adaptive routing decision and structured execution graph."""

    pathway_id: str
    pathway_name: str
    nodes: List[PlanNode]
    edges: List[PlanEdge]
    estimated_total_latency_ms: int
    estimated_total_cost_units: float
    fixed_baseline_latency_ms: int
    fixed_baseline_cost_units: float
    estimated_latency_savings_pct: float
    estimated_cost_savings_pct: float
    budget_status: BudgetStatus
    skipped_components: List[str]
    decision_rationale: List[str]
    escalated_at_runtime: bool = False
    escalation_reasons: List[str] = Field(default_factory=list)
    escalation_blocked_by_budget: bool = False
    budget_block_reason: Optional[str] = None


class DetectedObject(BaseModel):
    """Single object detection emitted by YOLOv8."""

    label: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    bbox: List[float] = Field(..., min_length=4, max_length=4)
    verified_local: bool = True
    uncertain: bool = False
    needs_vlm_escalation: bool = False


class VisionOutput(BaseModel):
    """Structured real vision inference output."""

    detections: List[DetectedObject]
    object_count: int = Field(..., ge=0)
    verified_count: int = Field(default=0, ge=0)
    uncertain_count: int = Field(default=0, ge=0)
    needs_vlm_escalation: bool = False
    inference_ms: float = Field(..., ge=0.0)
    model_load_ms: Optional[float] = Field(default=None, ge=0.0)
    device: str = "cpu"
    image_width: Optional[int] = None
    image_height: Optional[int] = None


class OcrLine(BaseModel):
    """Single extracted text line with bounding box and confidence."""

    text: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    bbox: List[float] = Field(..., min_length=4, max_length=4)


class OcrOutput(BaseModel):
    """Structured real OCR inference output."""

    lines: List[OcrLine]
    line_count: int = Field(..., ge=0)
    full_text: str
    avg_confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    inference_ms: float = Field(..., ge=0.0)
    model_load_ms: Optional[float] = Field(default=None, ge=0.0)
    engine: str = "rapidocr_onnxruntime"


class VlmOutput(BaseModel):
    """Structured contextual reasoning output from VLM API or local evidence synthesizer."""

    assistive_response: str
    reasoning_summary: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    primary_objects: List[str] = Field(default_factory=list)
    safety_warnings: List[str] = Field(default_factory=list)
    evidence_sources: List[str] = Field(default_factory=list)
    provider_mode: str  # "gemini_api" | "openrouter_api" | "local_evidence_synthesizer"
    inference_latency_ms: float = Field(..., ge=0.0)


class BaselineComparison(BaseModel):
    """Side-by-side comparison of fixed all-stage baseline vs adaptive pathway."""

    fixed_pipeline_stages: List[str]
    fixed_pipeline_latency_ms: int
    fixed_pipeline_cost_units: float
    adaptive_executed_stages: List[str]
    adaptive_skipped_stages: List[str]
    adaptive_escalated_stages: List[str]
    adaptive_estimated_latency_ms: int
    adaptive_actual_latency_ms: float
    adaptive_cost_units: float
    latency_saved_vs_fixed_ms: float
    latency_savings_pct: float
    cost_units_saved: float
    cost_savings_pct: float
    unnecessary_stages_avoided: List[str]


class StageExecutionResult(BaseModel):
    """Execution status of an individual stage during orchestration."""

    component_id: str
    component_name: str
    status: str  # "executed" | "escalated_executed" | "missing_input" | "blocked_by_budget" | "planned_not_integrated" | "error"
    detail: str
    measured_ms: float
    output: Optional[Dict[str, Any]] = None
    triggered_by_escalation: bool = False
    escalation_reason: Optional[str] = None


class VerificationReport(BaseModel):
    """Deterministic structural and safety-policy verification of the routed plan."""

    plan_valid: bool
    capability_coverage_complete: bool
    missing_capabilities: List[str]
    safety_gate_satisfied: bool
    notes: List[str]


class TaskExecutionResponse(BaseModel):
    """Complete response returned for a submitted task."""

    task_id: str
    submitted_at: datetime
    task_description: str
    modality: Modality
    environment: EnvironmentType
    profile: TaskProfile
    risk: RiskAssessment
    budget: BudgetConstraints
    plan: ExecutionPlan
    execution_stages: List[StageExecutionResult]
    verification: VerificationReport
    orchestration_latency_ms: float
    actual_total_latency_ms: float = 0.0
    has_image: bool = False
    image_filename: Optional[str] = None
    image_width: Optional[int] = None
    image_height: Optional[int] = None
    vision_output: Optional[VisionOutput] = None
    ocr_output: Optional[OcrOutput] = None
    vlm_output: Optional[VlmOutput] = None
    assistive_response: Optional[str] = None
    safety_warnings: List[str] = Field(default_factory=list)
    baseline_comparison: Optional[BaselineComparison] = None


class HealthResponse(BaseModel):
    """System health and readiness summary."""

    status: str
    app_name: str
    version: str
    environment: str
    executable_components: int
    configured_components: int
    total_tasks_routed: int


class SystemMetrics(BaseModel):
    """Aggregate orchestration metrics computed from actual routed tasks."""

    total_tasks_routed: int
    avg_orchestration_latency_ms: float
    avg_actual_latency_ms: float = 0.0
    avg_estimated_latency_savings_pct: float
    avg_estimated_cost_savings_pct: float
    total_images_processed: int = 0
    total_escalations: int = 0
    total_budget_blocked_escalations: int = 0
    pathway_distribution: dict[str, int]
    category_distribution: dict[str, int]
    risk_distribution: dict[str, int]

