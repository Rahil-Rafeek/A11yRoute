"""Core configuration management for A11yRoute backend."""

from functools import lru_cache
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or defaults."""

    app_name: str = Field(default="A11yRoute", description="Application name")
    app_env: str = Field(default="development", description="Runtime environment")
    app_version: str = Field(default="0.1.0", description="Semantic version")
    api_prefix: str = Field(default="/api/v1", description="API route prefix")
    log_level: str = Field(default="INFO", description="Logging level")

    backend_host: str = Field(default="127.0.0.1", description="Host bind address")
    backend_port: int = Field(default=8000, description="Backend server port")
    cors_origins: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173",
        description="Comma-separated allowed CORS origins",
    )

    default_max_latency_ms: int = Field(
        default=800, ge=50, description="Default balanced latency budget in ms"
    )
    default_max_cost_units: float = Field(
        default=5.0, gt=0, description="Default balanced compute cost budget"
    )

    model_config = SettingsConfigDict(
        env_file=".env",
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

