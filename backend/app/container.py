from dataclasses import dataclass

from app.adapters.crypto.fernet_cipher import FernetTokenCipher
from app.adapters.crypto.session import SessionManager
from app.adapters.db.mongo_client import MongoDatabaseManager
from app.adapters.db.repositories import (
    MongoAccountRepository,
    MongoCampaignRepository,
    MongoEmailJobRepository,
    MongoNonceRepository,
    MongoQuotaRepository,
    MongoTemplateRepository,
    MongoUserRepository,
)
from app.adapters.email.gmail_provider import GmailApiProvider
from app.adapters.events.sse_bus import SSEProgressBus
from app.config import Settings
from app.domain.ports import (
    AccountRepository,
    CampaignRepository,
    EmailJobRepository,
    EmailProvider,
    NonceRepository,
    QuotaRepository,
    TemplateRepository,
    TokenCipher,
    UserRepository,
)
from app.services.attachment_guard import AttachmentGuard, TransientAttachmentRegistry
from app.services.auth_service import AuthService
from app.services.bulk_parser import BulkInputParser
from app.services.dispatch_service import DispatchService
from app.services.mime_builder import MimeBuilder
from app.services.pacer import SendPacer
from app.services.template_engine import TemplateEngine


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
    template_engine: TemplateEngine
    bulk_parser: BulkInputParser
    attachment_guard: AttachmentGuard
    attachment_registry: TransientAttachmentRegistry
    mime_builder: MimeBuilder
    email_provider: EmailProvider
    sse_bus: SSEProgressBus
    dispatch_service: DispatchService
    db_manager: MongoDatabaseManager | None = None
    nonce_repo: NonceRepository | None = None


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
    nonce_repo = MongoNonceRepository(db)

    auth_service = AuthService(
        settings=settings,
        user_repo=user_repo,
        account_repo=account_repo,
        cipher=cipher,
    )
    template_engine = TemplateEngine()
    bulk_parser = BulkInputParser()
    attachment_guard = AttachmentGuard(settings)
    attachment_registry = TransientAttachmentRegistry()
    mime_builder = MimeBuilder()
    email_provider = GmailApiProvider(
        settings=settings,
        account_repo=account_repo,
        cipher=cipher,
        mime_builder=mime_builder,
    )
    sse_bus = SSEProgressBus()
    pacer = SendPacer(delay_seconds=settings.send_delay_seconds)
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
        template_engine=template_engine,
        bulk_parser=bulk_parser,
        attachment_guard=attachment_guard,
        attachment_registry=attachment_registry,
        mime_builder=mime_builder,
        email_provider=email_provider,
        sse_bus=sse_bus,
        dispatch_service=dispatch_service,
        db_manager=db_manager,
        nonce_repo=nonce_repo,
    )
