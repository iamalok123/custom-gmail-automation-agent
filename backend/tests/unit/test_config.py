import pytest
from cryptography.fernet import Fernet

from app.config import Settings


def test_settings_parses_allowed_emails_and_origins() -> None:
    settings = Settings(
        _env_file=None,  # type: ignore[call-arg]
        allowed_emails=" Owner@Company.com , second@gmail.com ",
        allowed_origins="http://localhost:5173, https://app.example.com ",
        max_attachment_mb=10,
        max_total_attachments_mb=15,
    )

    assert settings.allowed_emails_set == {"owner@company.com", "second@gmail.com"}
    assert settings.allowed_origins_list == ["http://localhost:5173", "https://app.example.com"]
    assert settings.max_attachment_bytes == 10 * 1024 * 1024
    assert settings.max_total_attachments_bytes == 15 * 1024 * 1024
    assert not settings.is_production


def test_production_settings_fail_fast_on_missing_secrets() -> None:
    with pytest.raises(ValueError, match="SESSION_SECRET_KEY"):
        Settings(
            _env_file=None,  # type: ignore[call-arg]
            environment="production",
            token_encryption_key=Fernet.generate_key().decode("utf-8"),
            allowed_emails="owner@company.com",
        )

    with pytest.raises(ValueError, match="TOKEN_ENCRYPTION_KEY"):
        Settings(
            _env_file=None,  # type: ignore[call-arg]
            environment="production",
            session_secret_key="a-very-strong-production-session-secret-key-32",
            allowed_emails="owner@company.com",
        )

    with pytest.raises(ValueError, match="ALLOWED_EMAILS"):
        Settings(
            _env_file=None,  # type: ignore[call-arg]
            environment="production",
            session_secret_key="a-very-strong-production-session-secret-key-32",
            token_encryption_key=Fernet.generate_key().decode("utf-8"),
        )

    valid_prod = Settings(
        _env_file=None,  # type: ignore[call-arg]
        environment="production",
        session_secret_key="a-very-strong-production-session-secret-key-32",
        token_encryption_key=Fernet.generate_key().decode("utf-8"),
        allowed_emails="owner@company.com",
    )
    assert valid_prod.is_production
