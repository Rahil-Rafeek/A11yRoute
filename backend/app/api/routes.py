"""FastAPI route definitions for A11yRoute."""

import csv
import io
from pathlib import Path
from typing import List, Optional, Tuple

from fastapi import (
    APIRouter,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from PIL import Image, UnidentifiedImageError

from app.benchmark.runner import BenchmarkRunner
from app.core.config import get_settings
from app.orchestrator.engine import OrchestrationEngine
from app.schemas.benchmark import BenchmarkRunReport
from app.schemas.task import (
    AvailabilityStatus,
    BudgetTier,
    EnvironmentType,
    HealthResponse,
    ImageMetadata,
    Modality,
    ModelComponent,
    SystemMetrics,
    TaskExecutionResponse,
    TaskRequest,
)

router = APIRouter()

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_IMAGE_CONTENT_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
}


def get_orchestrator(request: Request) -> OrchestrationEngine:
    return request.app.state.orchestrator


async def _validate_and_load_image(
    upload: UploadFile,
    max_bytes: int,
) -> Tuple[Image.Image, str]:
    """Validate uploaded image extension, MIME type, size, and decode safely in memory."""
    filename = upload.filename or "uploaded_image"
    ext = Path(filename).suffix.lower()
    content_type = (upload.content_type or "").lower().split(";")[0].strip()

    if ext and ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"Unsupported image extension '{ext}'. "
                "Allowed formats: .jpg, .jpeg, .png, .webp."
            ),
        )

    if (
        content_type
        and content_type != "application/octet-stream"
        and content_type not in ALLOWED_IMAGE_CONTENT_TYPES
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"Unsupported image content-type '{content_type}'. "
                "Allowed types: image/jpeg, image/png, image/webp."
            ),
        )

    raw = await upload.read(max_bytes + 1)
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Uploaded image file is empty.",
        )
    if len(raw) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Uploaded image exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
        )

    try:
        img = Image.open(io.BytesIO(raw))
        img.load()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid or corrupted image file: {exc}",
        ) from exc

    return img.convert("RGB"), filename


@router.get("/health", response_model=HealthResponse, tags=["System"])
def health_check(request: Request) -> HealthResponse:
    """Return service readiness and component availability counts."""
    settings = get_settings()
    orchestrator = get_orchestrator(request)
    counts = orchestrator.registry.counts_by_status()
    return HealthResponse(
        status="healthy",
        app_name=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        executable_components=counts[AvailabilityStatus.EXECUTABLE.value],
        configured_components=counts[AvailabilityStatus.CONFIGURED.value],
        total_tasks_routed=orchestrator.tracker.total_count(),
    )


@router.post(
    "/api/v1/tasks/route",
    response_model=TaskExecutionResponse,
    status_code=status.HTTP_200_OK,
    tags=["Orchestration"],
)
def route_task(payload: TaskRequest, request: Request) -> TaskExecutionResponse:
    """Profile, assess risk, route, and orchestrate an incoming JSON task."""
    orchestrator = get_orchestrator(request)
    return orchestrator.process_task(payload)


@router.post(
    "/api/v1/tasks/route-with-image",
    response_model=TaskExecutionResponse,
    status_code=status.HTTP_200_OK,
    tags=["Orchestration"],
)
async def route_task_with_image(
    request: Request,
    task_description: str = Form(..., min_length=3, max_length=2000),
    modality: Modality = Form(default=Modality.IMAGE),
    environment: EnvironmentType = Form(default=EnvironmentType.UNKNOWN),
    safety_critical: bool = Form(default=False),
    budget_tier: BudgetTier = Form(default=BudgetTier.BALANCED),
    max_latency_ms: Optional[int] = Form(default=None, ge=50, le=30000),
    max_cost_units: Optional[float] = Form(default=None, gt=0.0, le=100.0),
    low_light: bool = Form(default=False),
    motion_blur: bool = Form(default=False),
    high_clutter: bool = Form(default=False),
    source: Optional[str] = Form(default=None),
    offline_mode: bool = Form(default=False),
    image: Optional[UploadFile] = File(default=None),
) -> TaskExecutionResponse:
    """Profile, route, and execute an assistive task with an optional uploaded image."""
    settings = get_settings()
    orchestrator = get_orchestrator(request)

    loaded_image: Optional[Image.Image] = None
    image_filename: Optional[str] = None
    if image is not None and (image.filename or image.size):
        loaded_image, image_filename = await _validate_and_load_image(
            image, max_bytes=settings.max_upload_bytes
        )

    payload = TaskRequest(
        task_description=task_description,
        modality=modality,
        environment=environment,
        safety_critical=safety_critical,
        budget_tier=budget_tier,
        max_latency_ms=max_latency_ms,
        max_cost_units=max_cost_units,
        source=source,
        offline_mode=offline_mode,
        image_metadata=ImageMetadata(
            width=loaded_image.width if loaded_image is not None else None,
            height=loaded_image.height if loaded_image is not None else None,
            low_light=low_light,
            motion_blur=motion_blur,
            high_clutter=high_clutter,
        ),
    )
    return orchestrator.process_task(
        payload,
        image=loaded_image,
        image_filename=image_filename,
    )


@router.get("/api/v1/models", response_model=List[ModelComponent], tags=["Registry"])
def list_models(request: Request) -> List[ModelComponent]:
    """List all registered AI and orchestration components."""
    orchestrator = get_orchestrator(request)
    return orchestrator.registry.list_all()


@router.get(
    "/api/v1/models/{component_id}",
    response_model=ModelComponent,
    tags=["Registry"],
)
def get_model(component_id: str, request: Request) -> ModelComponent:
    """Retrieve a single registered component by ID."""
    orchestrator = get_orchestrator(request)
    component = orchestrator.registry.get(component_id)
    if component is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model component '{component_id}' not found in registry.",
        )
    return component


@router.get(
    "/api/v1/history",
    response_model=List[TaskExecutionResponse],
    tags=["Telemetry"],
)
def get_history(
    request: Request,
    limit: int = Query(default=20, ge=1, le=100),
) -> List[TaskExecutionResponse]:
    """Return recent routed task executions."""
    orchestrator = get_orchestrator(request)
    return orchestrator.tracker.list_history(limit=limit)


@router.get("/api/v1/metrics", response_model=SystemMetrics, tags=["Telemetry"])
def get_metrics(request: Request) -> SystemMetrics:
    """Return aggregate routing and telemetry metrics."""
    orchestrator = get_orchestrator(request)
    return orchestrator.tracker.metrics()


@router.post(
    "/api/v1/benchmark/run",
    response_model=BenchmarkRunReport,
    status_code=status.HTTP_200_OK,
    tags=["Benchmark"],
)
def run_benchmark_suite(request: Request) -> BenchmarkRunReport:
    """Execute the reproducible assistive benchmark suite (Fixed vs Adaptive)."""
    orchestrator = get_orchestrator(request)
    runner = BenchmarkRunner(orchestrator)
    return runner.run_suite(persist=True)


@router.get(
    "/api/v1/benchmark/latest",
    response_model=BenchmarkRunReport,
    tags=["Benchmark"],
)
def get_latest_benchmark(request: Request) -> BenchmarkRunReport:
    """Retrieve the latest persisted benchmark suite run from SQLite."""
    orchestrator = get_orchestrator(request)
    report = orchestrator.tracker._store.get_latest_benchmark_run()
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No benchmark runs recorded yet. POST /api/v1/benchmark/run first.",
        )
    return report


@router.get("/api/v1/benchmark/export", tags=["Benchmark"])
def export_latest_benchmark(
    request: Request,
    format: str = Query(default="json", pattern="^(json|csv)$"),
) -> Response:
    """Export the latest persisted benchmark suite run as JSON or CSV."""
    orchestrator = get_orchestrator(request)
    report = orchestrator.tracker._store.get_latest_benchmark_run()
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No benchmark runs recorded yet. POST /api/v1/benchmark/run first.",
        )

    if format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "scenario_id",
                "scenario_name",
                "expected_behavior",
                "adaptive_pathway_id",
                "fixed_actual_latency_ms",
                "adaptive_actual_latency_ms",
                "latency_saved_ms",
                "latency_savings_pct",
                "fixed_cost_units",
                "adaptive_cost_units",
                "cost_saved_units",
                "cost_savings_pct",
                "fixed_model_invocations",
                "adaptive_model_invocations",
                "escalated_at_runtime",
                "escalation_blocked_by_budget",
                "safety_gate_satisfied",
            ]
        )
        for s in report.scenarios:
            writer.writerow(
                [
                    s.scenario_id,
                    s.scenario_name,
                    s.expected_behavior,
                    s.adaptive_pathway_id,
                    s.fixed_actual_latency_ms,
                    s.adaptive_actual_latency_ms,
                    s.latency_saved_ms,
                    s.latency_savings_pct,
                    s.fixed_cost_units,
                    s.adaptive_cost_units,
                    s.cost_saved_units,
                    s.cost_savings_pct,
                    s.fixed_model_invocations,
                    s.adaptive_model_invocations,
                    s.escalated_at_runtime,
                    s.escalation_blocked_by_budget,
                    s.safety_gate_satisfied,
                ]
            )
        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={
                "Content-Disposition": f'attachment; filename="a11yroute_benchmark_{report.run_id}.csv"'
            },
        )

    return Response(
        content=report.model_dump_json(indent=2),
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="a11yroute_benchmark_{report.run_id}.json"'
        },
    )
