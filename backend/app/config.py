from functools import lru_cache
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: Literal["development", "staging", "production"] = "development"
    frontend_url: str = "http://localhost:5173"
    backend_url: str = "http://localhost:8000"
    allowed_origins: str = "http://localhost:5173"

    # Access Control & Anti-Spam Pacing
    allowed_emails: str = ""
    max_daily_emails: int = Field(default=50, ge=1, le=500)
    send_delay_seconds: float = Field(default=6.0, ge=0.0, le=60.0)

    # Cryptography & Sessions
    session_secret_key: str = Field(
        default="dev-only-insecure-session-secret-change-in-prod-32chars",
        min_length=32,
    )
    token_encryption_key: str = Field(default="")
    session_cookie_name: str = "cea_session"
    oauth_state_cookie_name: str = "cea_oauth_state"
    session_cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    session_max_age_seconds: int = Field(default=60 * 60 * 24 * 7, ge=300)

    # Google OAuth 2.0
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/api/v1/auth/google/callback"

    # MongoDB
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db_name: str = "custom_email_agent"

    # In-Memory Attachment Limits (Zero-Storage Policy)
    max_attachment_mb: int = Field(default=15, ge=1, le=20)
    max_total_attachments_mb: int = Field(default=18, ge=1, le=20)

    @model_validator(mode="after")
    def validate_production_secrets(self) -> "Settings":
        """Fail fast in production if secrets, OAuth credentials, or URLs are missing/local."""
        if self.environment == "production":
            if self.session_secret_key.startswith("dev-only-"):
                raise ValueError(
                    "SESSION_SECRET_KEY must be set to a strong random secret in production."
                )
            if not self.token_encryption_key:
                raise ValueError("TOKEN_ENCRYPTION_KEY must be set in production.")
            if not self.allowed_emails_set:
                raise ValueError("ALLOWED_EMAILS must contain at least one email in production.")
            if not self.google_client_id or self.google_client_id.startswith(("dev-", "mock")):
                raise ValueError("GOOGLE_CLIENT_ID must be set to a valid client ID in production.")
            if not self.google_client_secret or self.google_client_secret.startswith(
                ("dev-", "mock")
            ):
                raise ValueError("GOOGLE_CLIENT_SECRET must be set in production.")
            for name, url in (
                ("GOOGLE_REDIRECT_URI", self.google_redirect_uri),
                ("FRONTEND_URL", self.frontend_url),
                ("MONGODB_URI", self.mongodb_uri),
            ):
                lowered = url.lower()
                if "localhost" in lowered or "127.0.0.1" in lowered:
                    raise ValueError(f"{name} must not point to localhost in production.")
        return self

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def allowed_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def allowed_emails_set(self) -> set[str]:
        return {email.strip().lower() for email in self.allowed_emails.split(",") if email.strip()}

    @property
    def max_attachment_bytes(self) -> int:
        return self.max_attachment_mb * 1024 * 1024

    @property
    def max_total_attachments_bytes(self) -> int:
        return self.max_total_attachments_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
