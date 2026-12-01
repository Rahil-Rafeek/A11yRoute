"""FastAPI route definitions for A11yRoute."""

from typing import List

from fastapi import APIRouter, HTTPException, Query, Request, status

from app.core.config import get_settings
from app.orchestrator.engine import OrchestrationEngine
from app.schemas.task import (
    AvailabilityStatus,
    HealthResponse,
    ModelComponent,
    SystemMetrics,
    TaskExecutionResponse,
    TaskRequest,
)

router = APIRouter()


def get_orchestrator(request: Request) -> OrchestrationEngine:
    return request.app.state.orchestrator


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
    """Profile, assess risk, route, and orchestrate an incoming assistive task."""
    orchestrator = get_orchestrator(request)
    return orchestrator.process_task(payload)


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

