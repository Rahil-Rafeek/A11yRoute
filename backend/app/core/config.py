"""Core configuration management for A11yRoute backend."""

from functools import lru_cache
from pathlib import Path
from typing import List, Optional

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_ROOT.parent


class Settings(BaseSettings):
    """Application settings loaded from environment variables or defaults."""

    app_name: str = Field(default="A11yRoute", description="Application name")
    app_env: str = Field(default="development", description="Runtime environment")
    app_version: str = Field(default="0.3.0", description="Semantic version")
    api_prefix: str = Field(default="/api/v1", description="API route prefix")
    log_level: str = Field(default="INFO", description="Logging level")

    backend_host: str = Field(default="127.0.0.1", description="Host bind address")
    backend_port: int = Field(default=8000, description="Backend server port")
    cors_origins: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173,http://[::1]:5173,http://localhost:5174,http://127.0.0.1:5174,http://localhost:4173,http://127.0.0.1:4173",
        description="Comma-separated allowed CORS origins",
    )

    default_max_latency_ms: int = Field(
        default=800, ge=50, description="Default balanced latency budget in ms"
    )
    default_max_cost_units: float = Field(
        default=5.0, gt=0, description="Default balanced compute cost budget"
    )

    # Day 2: Persistence & Local ML Inference Configuration
    database_path: str = Field(
        default=str(BACKEND_ROOT / "a11yroute.db"),
        description="SQLite database file path for execution history and telemetry",
    )
    yolo_model_path: str = Field(
        default=str(BACKEND_ROOT / "yolov8n.pt"),
        description="Path to local YOLOv8n weights file",
    )
    yolo_conf_threshold: float = Field(
        default=0.55, ge=0.05, le=0.95, description="Confidence threshold for YOLO object detections"
    )
    max_upload_bytes: int = Field(
        default=10 * 1024 * 1024, ge=1024, description="Maximum uploaded image size in bytes"
    )

    # Day 3: Optional Free-Tier VLM API Configuration
    gemini_api_key: Optional[str] = Field(
        default=None, description="Optional Google Gemini API key for VLM escalation"
    )
    gemini_model: str = Field(
        default="gemini-2.5-flash", description="Gemini model identifier"
    )
    openrouter_api_key: Optional[str] = Field(
        default=None, description="Optional OpenRouter API key for VLM fallback"
    )
    openrouter_model: str = Field(
        default="google/gemini-2.5-flash", description="OpenRouter VLM model identifier"
    )
    vlm_timeout_seconds: float = Field(
        default=15.0, ge=2.0, le=60.0, description="Timeout for external VLM API calls"
    )

    model_config = SettingsConfigDict(
        env_file=(str(BACKEND_ROOT / ".env"), str(REPO_ROOT / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        """Return parsed list of CORS origins."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()

