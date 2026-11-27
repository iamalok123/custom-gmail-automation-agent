import os
import re
from typing import Literal

from app.config import Settings
from app.domain.exceptions import ValidationError
from app.domain.models import AttachmentAudit, AttachmentPayload

ALLOWED_MIME_TYPES = {
    "application/pdf",
    "text/plain",
    "text/csv",
    "image/png",
    "image/jpeg",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

_FILENAME_SAFE_RE = re.compile(r"[^a-zA-Z0-9._\- ()]")


def sanitize_filename(raw_name: str) -> str:
    """Strip directory traversal and control characters from attachment filenames."""
    base = os.path.basename(raw_name.replace("\\", "/")).strip()
    cleaned = _FILENAME_SAFE_RE.sub("_", base).strip(". ")
    return cleaned or "attachment.bin"


def validate_magic_bytes(data: bytes, mime_type: str, filename: str) -> None:
    """Verify file magic bytes match the declared MIME type / extension."""
    lower_name = filename.lower()
    if mime_type == "application/pdf" or lower_name.endswith(".pdf"):
        if not data.startswith(b"%PDF-"):
            raise ValidationError(
                f"File '{filename}' is not a valid PDF (missing %PDF- signature)."
            )
    elif mime_type == "image/png" or lower_name.endswith(".png"):
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValidationError(f"File '{filename}' is not a valid PNG image.")
    elif mime_type == "image/jpeg" or lower_name.endswith((".jpg", ".jpeg")):
        if not data.startswith(b"\xff\xd8\xff"):
            raise ValidationError(f"File '{filename}' is not a valid JPEG image.")
    elif lower_name.endswith(".docx") and not data.startswith(b"PK\x03\x04"):
        raise ValidationError(f"File '{filename}' is not a valid DOCX archive.")


class AttachmentGuard:
    """Validates in-memory attachments against MIME, magic-byte, and size limits."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def validate_and_build(
        self,
        *,
        filename: str,
        mime_type: str,
        data: bytes,
        scope: Literal["global", "group", "recipient"] = "global",
        target_key: str | None = None,
    ) -> AttachmentPayload:
        safe_name = sanitize_filename(filename)
        normalized_mime = (mime_type or "application/octet-stream").split(";")[0].strip().lower()
        if normalized_mime not in ALLOWED_MIME_TYPES:
            raise ValidationError(
                f"Attachment type '{normalized_mime}' is not allowed for '{safe_name}'."
            )

        if not data:
            raise ValidationError(f"Attachment '{safe_name}' is empty.")

        if len(data) > self._settings.max_attachment_bytes:
            raise ValidationError(
                f"Attachment '{safe_name}' exceeds {self._settings.max_attachment_mb} MB limit."
            )

        validate_magic_bytes(data, normalized_mime, safe_name)

        return AttachmentPayload(
            filename=safe_name,
            mime_type=normalized_mime,
            data=data,
            scope=scope,
            target_key=target_key,
        )

    def validate_batch_totals(self, payloads: list[AttachmentPayload]) -> None:
        """Ensure total per-message attachment size stays safely under Gmail's 25 MB MIME cap."""
        total = sum(len(item.data) for item in payloads)
        if total > self._settings.max_total_attachments_bytes:
            raise ValidationError(
                f"Total attachments ({total} bytes) exceed "
                f"{self._settings.max_total_attachments_mb} MB limit."
            )

    @staticmethod
    def to_audit_metadata(payloads: list[AttachmentPayload]) -> list[AttachmentAudit]:
        """Extract metadata-only records for MongoDB audit logging (zero binary bytes)."""
        return [
            AttachmentAudit(
                filename=item.filename,
                mime_type=item.mime_type,
                size_bytes=len(item.data),
                scope=item.scope,
                target_key=item.target_key,
            )
            for item in payloads
        ]


class TransientAttachmentRegistry:
    """Holds attachment bytes strictly in RAM for active dispatches; purged on completion."""

    def __init__(self) -> None:
        self._store: dict[str, list[AttachmentPayload]] = {}

    def register(self, campaign_id: str, payloads: list[AttachmentPayload]) -> None:
        if payloads:
            self._store[campaign_id] = list(payloads)

    def resolve_for_recipient(
        self, campaign_id: str, *, group_tag: str, recipient_email: str
    ) -> list[AttachmentPayload]:
        items = self._store.get(campaign_id, [])
        email_lower = recipient_email.lower()
        matched: list[AttachmentPayload] = []
        for item in items:
            if (
                item.scope == "global"
                or (item.scope == "group" and item.target_key == group_tag)
                or (
                    item.scope == "recipient"
                    and item.target_key
                    and item.target_key.lower() == email_lower
                )
            ):
                matched.append(item)
        return matched

    def purge(self, campaign_id: str) -> None:
        """Immediately release all in-memory attachment bytes for a campaign."""
        self._store.pop(campaign_id, None)

    def active_campaign_count(self) -> int:
        return len(self._store)
