"""FastAPI application entry point for A11yRoute."""

import logging
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import router
from app.core.config import get_settings
from app.core.logging import setup_logging
from app.orchestrator.engine import OrchestrationEngine

settings = get_settings()
logger = setup_logging(settings.log_level)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize shared orchestration engine on startup (lazy ML model loading)."""
    db_path = getattr(app.state, "db_path", None)
    app.state.orchestrator = OrchestrationEngine(db_path=db_path)
    counts = app.state.orchestrator.registry.counts_by_status()
    logger.info(
        "Started %s v%s (%s) | executable=%d configured=%d | db=%s",
        settings.app_name,
        settings.app_version,
        settings.app_env,
        counts["executable"],
        counts["configured"],
        app.state.orchestrator.tracker._store.db_path,
    )
    yield
    logger.info("Shutting down %s", settings.app_name)


def create_app(db_path: Optional[str] = None) -> FastAPI:
    """Construct and configure the FastAPI application instance."""
    current_settings = get_settings()
    application = FastAPI(
        title="A11yRoute API",
        description=(
            "Adaptive AI Inference Orchestration for Assistive Technology "
            "(SNH-AI-02: NeuroRoute)"
        ),
        version=current_settings.app_version,
        lifespan=lifespan,
    )
    if db_path is not None:
        application.state.db_path = db_path

    application.add_middleware(
        CORSMiddleware,
        allow_origins=current_settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        logger.warning("Validation error on %s: %s", request.url.path, exc.errors())
        return JSONResponse(
            status_code=422,
            content={
                "error": "validation_error",
                "message": "Invalid task request payload.",
                "details": exc.errors(),
            },
        )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(
        request: Request, exc: Exception
    ) -> JSONResponse:
        logger.exception("Unhandled error on %s: %s", request.url.path, exc)
        return JSONResponse(
            status_code=500,
            content={
                "error": "internal_server_error",
                "message": "An unexpected orchestration error occurred.",
            },
        )

    application.include_router(router)
    return application


app = create_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=settings.backend_host,
        port=settings.backend_port,
        reload=True,
    )
