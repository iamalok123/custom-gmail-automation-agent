from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field


def utc_now() -> datetime:
    """Return current UTC timestamp."""
    return datetime.now(UTC)


class User(BaseModel):
    """Application user (single-user lock by default, extendable to multi-user)."""

    id: str
    email: EmailStr
    name: str = ""
    avatar_url: str | None = None
    daily_send_limit: int = 50
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


class SenderAccount(BaseModel):
    """Connected mail transport credentials (tokens stored encrypted at rest)."""

    id: str
    user_id: str
    provider: Literal["gmail_oauth"] = "gmail_oauth"
    email: EmailStr
    encrypted_access_token: str
    encrypted_refresh_token: str | None = None
    token_expiry: datetime | None = None
    scopes: list[str] = Field(default_factory=list)
    status: Literal["active", "reauth_required"] = "active"
    updated_at: datetime = Field(default_factory=utc_now)


class EmailTemplate(BaseModel):
    """Reusable subject + body template with {{variable}} placeholders."""

    id: str
    user_id: str
    name: str = Field(min_length=1, max_length=120)
    subject_template: str = Field(min_length=1, max_length=300)
    body_html: str = ""
    body_text: str = ""
    detected_variables: list[str] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


class AttachmentPayload(BaseModel):
    """Ephemeral in-memory attachment payload (never persisted to disk or DB)."""

    filename: str
    mime_type: str
    data: bytes
    scope: Literal["global", "group", "recipient"] = "global"
    target_key: str | None = None


class AttachmentAudit(BaseModel):
    """Lightweight metadata logged in MongoDB without storing binary file contents."""

    filename: str
    mime_type: str
    size_bytes: int
    scope: Literal["global", "group", "recipient"] = "global"
    target_key: str | None = None


class EmailDraft(BaseModel):
    """Unified per-recipient draft produced by any authoring mode."""

    recipient_email: EmailStr
    recipient_name: str = ""
    group_tag: str = "default"
    subject: str = Field(min_length=1, max_length=300)
    body_html: str = ""
    body_text: str = ""
    variables: dict[str, str] = Field(default_factory=dict)
    attachment_names: list[str] = Field(default_factory=list)


class PacingConfig(BaseModel):
    """Sending cadence configuration to protect domain deliverability."""

    min_delay_sec: float = Field(default=3.0, ge=0.0, le=60.0)
    max_delay_sec: float = Field(default=6.0, ge=0.0, le=120.0)
    interleave_domains: bool = True


class CampaignStats(BaseModel):
    """Aggregated progress counters for a campaign."""

    total: int = 0
    sent: int = 0
    failed: int = 0
    pending: int = 0


class Campaign(BaseModel):
    """Batch dispatch campaign record."""

    id: str
    user_id: str
    sender_account_id: str
    title: str
    status: Literal["dispatching", "completed", "partial_failure", "cancelled"] = "dispatching"
    pacing: PacingConfig = Field(default_factory=PacingConfig)
    attachment_audit: list[AttachmentAudit] = Field(default_factory=list)
    stats: CampaignStats = Field(default_factory=CampaignStats)
    created_at: datetime = Field(default_factory=utc_now)
    completed_at: datetime | None = None


class EmailJob(BaseModel):
    """Individual recipient dispatch state within a campaign."""

    id: str
    campaign_id: str
    user_id: str
    recipient_email: EmailStr
    recipient_name: str = ""
    recipient_domain: str
    group_tag: str = "default"
    resolved_subject: str
    resolved_body_html: str
    resolved_body_text: str
    attachment_names: list[str] = Field(default_factory=list)
    status: Literal["pending", "sending", "sent", "failed"] = "pending"
    gmail_message_id: str | None = None
    gmail_thread_id: str | None = None
    error_code: str | None = None
    error_message: str | None = None
    attempts: int = 0
    sent_at: datetime | None = None


class SendResult(BaseModel):
    """Uniform receipt returned by any EmailProvider implementation."""

    message_id: str
    thread_id: str | None = None
