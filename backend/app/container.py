from dataclasses import dataclass

from app.adapters.crypto.fernet_cipher import FernetTokenCipher
from app.adapters.crypto.session import SessionManager
from app.adapters.db.mongo_client import MongoDatabaseManager
from app.adapters.db.repositories import (
    MongoAccountRepository,
    MongoCampaignRepository,
    MongoEmailJobRepository,
    MongoQuotaRepository,
    MongoTemplateRepository,
    MongoUserRepository,
)
from app.config import Settings
from app.domain.ports import (
    AccountRepository,
    CampaignRepository,
    EmailJobRepository,
    QuotaRepository,
    TemplateRepository,
    TokenCipher,
    UserRepository,
)
from app.services.auth_service import AuthService


@dataclass
class AppContainer:
    """Composition root holding wired dependencies (Dependency Inversion)."""

    settings: Settings
    cipher: TokenCipher
    session_manager: SessionManager
    user_repo: UserRepository
    account_repo: AccountRepository
    template_repo: TemplateRepository
    campaign_repo: CampaignRepository
    job_repo: EmailJobRepository
    quota_repo: QuotaRepository
    auth_service: AuthService
    db_manager: MongoDatabaseManager | None = None


def build_container(settings: Settings) -> AppContainer:
    """Construct production AppContainer from settings."""
    cipher = FernetTokenCipher(settings.token_encryption_key)
    session_manager = SessionManager(settings.session_secret_key)
    db_manager = MongoDatabaseManager(settings.mongodb_uri, settings.mongodb_db_name)
    db = db_manager.db

    user_repo = MongoUserRepository(db)
    account_repo = MongoAccountRepository(db)
    template_repo = MongoTemplateRepository(db)
    campaign_repo = MongoCampaignRepository(db)
    job_repo = MongoEmailJobRepository(db)
    quota_repo = MongoQuotaRepository(db)

    auth_service = AuthService(
        settings=settings,
        user_repo=user_repo,
        account_repo=account_repo,
        cipher=cipher,
    )

    return AppContainer(
        settings=settings,
        cipher=cipher,
        session_manager=session_manager,
        user_repo=user_repo,
        account_repo=account_repo,
        template_repo=template_repo,
        campaign_repo=campaign_repo,
        job_repo=job_repo,
        quota_repo=quota_repo,
        auth_service=auth_service,
        db_manager=db_manager,
    )
