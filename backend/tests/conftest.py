from typing import Any

import pytest
from cryptography.fernet import Fernet

from app.adapters.crypto.fernet_cipher import FernetTokenCipher
from app.adapters.crypto.session import SessionManager
from app.config import Settings
from app.container import AppContainer
from app.domain.models import Campaign, EmailJob, EmailTemplate, SenderAccount, User
from app.services.auth_service import AuthService


class FakeUserRepo:
    def __init__(self) -> None:
        self.by_id: dict[str, User] = {}
        self.by_email: dict[str, User] = {}

    async def get_by_id(self, user_id: str) -> User | None:
        return self.by_id.get(user_id)

    async def get_by_email(self, email: str) -> User | None:
        return self.by_email.get(email.lower())

    async def upsert_user(self, user: User) -> User:
        normalized = user.model_copy(update={"email": str(user.email).lower()})
        self.by_id[normalized.id] = normalized
        self.by_email[str(normalized.email)] = normalized
        return normalized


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
    async def list_by_user(self, user_id: str) -> list[EmailTemplate]:
        return []

    async def create(self, template: EmailTemplate) -> EmailTemplate:
        return template

    async def delete(self, template_id: str, user_id: str) -> bool:
        return False


class FakeCampaignRepo:
    async def create(self, campaign: Campaign) -> Campaign:
        return campaign

    async def get_by_id(self, campaign_id: str, user_id: str) -> Campaign | None:
        return None

    async def list_by_user(self, user_id: str, limit: int = 25) -> list[Campaign]:
        return []

    async def update_progress(
        self, campaign_id: str, *, status: str, stats: dict[str, int], completed: bool = False
    ) -> None:
        return None


class FakeEmailJobRepo:
    async def create_many(self, jobs: list[EmailJob]) -> None:
        return None

    async def list_by_campaign(self, campaign_id: str, user_id: str) -> list[EmailJob]:
        return []

    async def update_job(self, job_id: str, fields: dict[str, Any]) -> None:
        return None


class FakeQuotaRepo:
    def __init__(self) -> None:
        self.counts: dict[tuple[str, str], int] = {}

    async def get_today_count(self, user_id: str, date_utc: str) -> int:
        return self.counts.get((user_id, date_utc), 0)

    async def increment_today(self, user_id: str, date_utc: str, delta: int = 1) -> int:
        key = (user_id, date_utc)
        self.counts[key] = self.counts.get(key, 0) + delta
        return self.counts[key]


@pytest.fixture
def test_settings() -> Settings:
    return Settings(
        environment="development",
        frontend_url="http://localhost:5173",
        backend_url="http://localhost:8000",
        allowed_origins="http://localhost:5173",
        allowed_emails="owner@company.com",
        max_daily_emails=50,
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
    auth_service = AuthService(
        settings=test_settings,
        user_repo=user_repo,
        account_repo=account_repo,
        cipher=cipher,
    )
    return AppContainer(
        settings=test_settings,
        cipher=cipher,
        session_manager=session_manager,
        user_repo=user_repo,
        account_repo=account_repo,
        template_repo=FakeTemplateRepo(),
        campaign_repo=FakeCampaignRepo(),
        job_repo=FakeEmailJobRepo(),
        quota_repo=FakeQuotaRepo(),
        auth_service=auth_service,
        db_manager=None,
    )
