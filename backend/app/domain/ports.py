from typing import Any, Protocol

from app.domain.models import (
    AttachmentPayload,
    Campaign,
    EmailJob,
    EmailTemplate,
    SenderAccount,
    SendResult,
    User,
)


class TokenCipher(Protocol):
    """Port for encrypting and decrypting sensitive credentials at rest."""

    def encrypt(self, plaintext: str) -> str: ...
    def decrypt(self, ciphertext: str) -> str: ...


class UserRepository(Protocol):
    """Port for user persistence."""

    async def get_by_id(self, user_id: str) -> User | None: ...
    async def get_by_email(self, email: str) -> User | None: ...
    async def upsert_user(self, user: User) -> User: ...
    async def increment_token_version(self, user_id: str) -> None: ...


class AccountRepository(Protocol):
    """Port for sender account persistence."""

    async def get_by_user_id(self, user_id: str) -> SenderAccount | None: ...
    async def upsert_account(self, account: SenderAccount) -> SenderAccount: ...
    async def mark_status(self, account_id: str, status: str) -> None: ...


class TemplateRepository(Protocol):
    """Port for reusable email template persistence."""

    async def list_by_user(self, user_id: str) -> list[EmailTemplate]: ...
    async def create(self, template: EmailTemplate) -> EmailTemplate: ...
    async def delete(self, template_id: str, user_id: str) -> bool: ...


class CampaignRepository(Protocol):
    """Port for campaign persistence."""

    async def create(self, campaign: Campaign) -> Campaign: ...
    async def get_by_id(self, campaign_id: str, user_id: str) -> Campaign | None: ...
    async def list_by_user(self, user_id: str, limit: int = 25) -> list[Campaign]: ...
    async def update_progress(
        self, campaign_id: str, *, status: str, stats: dict[str, int], completed: bool = False
    ) -> None: ...


class EmailJobRepository(Protocol):
    """Port for individual email job persistence."""

    async def create_many(self, jobs: list[EmailJob]) -> None: ...
    async def list_by_campaign(self, campaign_id: str, user_id: str) -> list[EmailJob]: ...
    async def update_job(self, job_id: str, fields: dict[str, Any]) -> None: ...


class QuotaRepository(Protocol):
    """Port for tracking daily per-user email send counts."""

    async def get_today_count(self, user_id: str, date_utc: str) -> int: ...
    async def increment_today(self, user_id: str, date_utc: str, delta: int = 1) -> int: ...
    async def reserve_today(self, user_id: str, date_utc: str, amount: int, limit: int) -> bool: ...
    async def release_today(self, user_id: str, date_utc: str, amount: int) -> int: ...


class NonceRepository(Protocol):
    """Port for persisting consumed one-time exchange nonces across restarts."""

    async def consume_once(self, nonce: str) -> bool: ...


class EmailProvider(Protocol):
    """Port for mail transport adapters (Gmail API, future SMTP/Resend)."""

    async def send_message(
        self,
        account: SenderAccount,
        *,
        to_email: str,
        to_name: str,
        subject: str,
        body_html: str,
        body_text: str,
        attachments: list[AttachmentPayload],
    ) -> SendResult: ...


class ProgressPublisher(Protocol):
    """Port for publishing real-time campaign dispatch events."""

    async def publish(self, campaign_id: str, event: dict[str, Any]) -> None: ...
