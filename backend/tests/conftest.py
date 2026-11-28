from typing import Any

import pytest
from cryptography.fernet import Fernet

from app.adapters.crypto.fernet_cipher import FernetTokenCipher
from app.adapters.crypto.session import SessionManager
from app.adapters.events.sse_bus import SSEProgressBus
from app.config import Settings
from app.container import AppContainer
from app.domain.models import (
    AttachmentPayload,
    Campaign,
    CampaignStats,
    EmailJob,
    EmailTemplate,
    SenderAccount,
    SendResult,
    User,
)
from app.services.attachment_guard import AttachmentGuard, TransientAttachmentRegistry
from app.services.auth_service import AuthService
from app.services.bulk_parser import BulkInputParser
from app.services.dispatch_service import DispatchService
from app.services.mime_builder import MimeBuilder
from app.services.pacer import SendPacer
from app.services.template_engine import TemplateEngine


class FakeUserRepo:
    def __init__(self) -> None:
        self.by_id: dict[str, User] = {}
        self.by_email: dict[str, User] = {}

    async def get_by_id(self, user_id: str) -> User | None:
        return self.by_id.get(user_id)

    async def get_by_email(self, email: str) -> User | None:
        return self.by_email.get(email.lower())

    async def upsert_user(self, user: User) -> User:
        existing = self.by_email.get(str(user.email).lower())
        token_version = existing.token_version if existing else user.token_version
        normalized = user.model_copy(
            update={"email": str(user.email).lower(), "token_version": token_version}
        )
        self.by_id[normalized.id] = normalized
        self.by_email[str(normalized.email)] = normalized
        return normalized

    async def increment_token_version(self, user_id: str) -> None:
        user = self.by_id.get(user_id)
        if user is not None:
            updated = user.model_copy(update={"token_version": user.token_version + 1})
            self.by_id[user_id] = updated
            self.by_email[str(updated.email)] = updated


class FakeAccountRepo:
    def __init__(self) -> None:
        self.by_user: dict[str, SenderAccount] = {}

    async def get_by_user_id(self, user_id: str) -> SenderAccount | None:
        return self.by_user.get(user_id)

    async def upsert_account(self, account: SenderAccount) -> SenderAccount:
        self.by_user[account.user_id] = account
        return account

    async def mark_status(self, account_id: str, status: str) -> None:
        for uid, acc in self.by_user.items():
            if acc.id == account_id:
                self.by_user[uid] = acc.model_copy(update={"status": status})


class FakeTemplateRepo:
    def __init__(self) -> None:
        self.items: dict[str, EmailTemplate] = {}

    async def list_by_user(self, user_id: str) -> list[EmailTemplate]:
        return [t for t in self.items.values() if t.user_id == user_id]

    async def create(self, template: EmailTemplate) -> EmailTemplate:
        self.items[template.id] = template
        return template

    async def delete(self, template_id: str, user_id: str) -> bool:
        t = self.items.get(template_id)
        if t and t.user_id == user_id:
            del self.items[template_id]
            return True
        return False


class FakeCampaignRepo:
    def __init__(self) -> None:
        self.items: dict[str, Campaign] = {}

    async def create(self, campaign: Campaign) -> Campaign:
        self.items[campaign.id] = campaign
        return campaign

    async def get_by_id(self, campaign_id: str, user_id: str) -> Campaign | None:
        c = self.items.get(campaign_id)
        return c if c and c.user_id == user_id else None

    async def list_by_user(self, user_id: str, limit: int = 25) -> list[Campaign]:
        return [c for c in self.items.values() if c.user_id == user_id][:limit]

    async def update_progress(
        self, campaign_id: str, *, status: str, stats: dict[str, int], completed: bool = False
    ) -> None:
        c = self.items.get(campaign_id)
        if c:
            self.items[campaign_id] = c.model_copy(
                update={"status": status, "stats": CampaignStats(**stats)}
            )


class FakeEmailJobRepo:
    def __init__(self) -> None:
        self.items: dict[str, EmailJob] = {}

    async def create_many(self, jobs: list[EmailJob]) -> None:
        for job in jobs:
            self.items[job.id] = job

    async def list_by_campaign(self, campaign_id: str, user_id: str) -> list[EmailJob]:
        return [
            j
            for j in self.items.values()
            if j.campaign_id == campaign_id and j.user_id == user_id
        ]

    async def update_job(self, job_id: str, fields: dict[str, Any]) -> None:
        j = self.items.get(job_id)
        if j:
            self.items[job_id] = j.model_copy(update=fields)


class FakeQuotaRepo:
    def __init__(self) -> None:
        self.counts: dict[tuple[str, str], int] = {}

    async def get_today_count(self, user_id: str, date_utc: str) -> int:
        return self.counts.get((user_id, date_utc), 0)

    async def increment_today(self, user_id: str, date_utc: str, delta: int = 1) -> int:
        key = (user_id, date_utc)
        self.counts[key] = self.counts.get(key, 0) + delta
        return self.counts[key]

    async def reserve_today(self, user_id: str, date_utc: str, amount: int, limit: int) -> bool:
        key = (user_id, date_utc)
        current = self.counts.get(key, 0)
        if current + amount > limit:
            return False
        self.counts[key] = current + amount
        return True

    async def release_today(self, user_id: str, date_utc: str, amount: int) -> int:
        key = (user_id, date_utc)
        current = self.counts.get(key, 0)
        self.counts[key] = max(0, current - amount)
        return self.counts[key]


class FakeEmailProvider:
    def __init__(self) -> None:
        self.sent_calls: list[dict[str, Any]] = []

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
    ) -> SendResult:
        self.sent_calls.append(
            {
                "from": str(account.email),
                "to_email": to_email,
                "to_name": to_name,
                "subject": subject,
                "body_html": body_html,
                "body_text": body_text,
                "attachment_names": [a.filename for a in attachments],
                "attachment_sizes": [len(a.data) for a in attachments],
            }
        )
        idx = len(self.sent_calls)
        return SendResult(message_id=f"msg-{idx}", thread_id=f"thr-{idx}")


@pytest.fixture
def test_settings() -> Settings:
    return Settings(
        environment="development",
        frontend_url="http://localhost:5173",
        backend_url="http://localhost:8000",
        allowed_origins="http://localhost:5173",
        allowed_emails="owner@company.com",
        max_daily_emails=50,
        send_delay_seconds=0.0,
        session_secret_key="test-session-secret-key-at-least-32-chars-long",
        token_encryption_key=Fernet.generate_key().decode("utf-8"),
        google_client_id="test-google-client-id",
        google_client_secret="test-google-client-secret",
        google_redirect_uri="http://localhost:8000/api/v1/auth/google/callback",
    )


@pytest.fixture
def test_container(test_settings: Settings) -> AppContainer:
    cipher = FernetTokenCipher(test_settings.token_encryption_key)
    session_manager = SessionManager(test_settings.session_secret_key)
    user_repo = FakeUserRepo()
    account_repo = FakeAccountRepo()
    template_repo = FakeTemplateRepo()
    campaign_repo = FakeCampaignRepo()
    job_repo = FakeEmailJobRepo()
    quota_repo = FakeQuotaRepo()
    auth_service = AuthService(
        settings=test_settings,
        user_repo=user_repo,
        account_repo=account_repo,
        cipher=cipher,
    )
    template_engine = TemplateEngine()
    bulk_parser = BulkInputParser()
    attachment_guard = AttachmentGuard(test_settings)
    attachment_registry = TransientAttachmentRegistry()
    mime_builder = MimeBuilder()
    email_provider = FakeEmailProvider()
    sse_bus = SSEProgressBus()
    pacer = SendPacer(delay_seconds=test_settings.send_delay_seconds)
    dispatch_service = DispatchService(
        account_repo=account_repo,
        campaign_repo=campaign_repo,
        job_repo=job_repo,
        quota_repo=quota_repo,
        email_provider=email_provider,
        template_engine=template_engine,
        attachment_guard=attachment_guard,
        attachment_registry=attachment_registry,
        pacer=pacer,
        sse_bus=sse_bus,
    )
    return AppContainer(
        settings=test_settings,
        cipher=cipher,
        session_manager=session_manager,
        user_repo=user_repo,
        account_repo=account_repo,
        template_repo=template_repo,
        campaign_repo=campaign_repo,
        job_repo=job_repo,
        quota_repo=quota_repo,
        auth_service=auth_service,
        template_engine=template_engine,
        bulk_parser=bulk_parser,
        attachment_guard=attachment_guard,
        attachment_registry=attachment_registry,
        mime_builder=mime_builder,
        email_provider=email_provider,
        sse_bus=sse_bus,
        dispatch_service=dispatch_service,
        db_manager=None,
    )
