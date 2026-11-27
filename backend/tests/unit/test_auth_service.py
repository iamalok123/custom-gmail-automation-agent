from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from app.adapters.crypto.fernet_cipher import FernetTokenCipher
from app.config import Settings
from app.domain.exceptions import ForbiddenEmailError
from app.services.auth_service import AuthService
from tests.conftest import FakeAccountRepo, FakeUserRepo


def test_build_login_url_includes_pkce_and_gmail_send_scope(test_settings: Settings) -> None:
    service = AuthService(
        settings=test_settings,
        user_repo=FakeUserRepo(),
        account_repo=FakeAccountRepo(),
        cipher=FernetTokenCipher(test_settings.token_encryption_key),
    )

    url, state, verifier = service.build_login_url()
    parsed = urlparse(url)
    qs = parse_qs(parsed.query)

    assert parsed.hostname == "accounts.google.com"
    assert qs["state"] == [state]
    assert qs["code_challenge_method"] == ["S256"]
    assert len(verifier) >= 43
    assert "https://www.googleapis.com/auth/gmail.send" in qs["scope"][0]


async def test_handle_callback_allows_authorized_user_and_encrypts_tokens(
    test_settings: Settings,
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if "oauth2.googleapis.com/token" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "access_token": "plain-access-token",
                    "refresh_token": "plain-refresh-token",
                    "expires_in": 3600,
                    "scope": "openid email profile https://www.googleapis.com/auth/gmail.send",
                },
            )
        return httpx.Response(
            200,
            json={
                "email": "owner@company.com",
                "email_verified": True,
                "name": "Owner Name",
                "picture": "https://example.com/avatar.png",
            },
        )

    transport = httpx.MockTransport(handler)
    cipher = FernetTokenCipher(test_settings.token_encryption_key)
    user_repo = FakeUserRepo()
    account_repo = FakeAccountRepo()

    async with httpx.AsyncClient(transport=transport) as client:
        service = AuthService(
            settings=test_settings,
            user_repo=user_repo,
            account_repo=account_repo,
            cipher=cipher,
            http_client=client,
        )
        user, account = await service.handle_callback(code="auth-code", code_verifier="verifier")

    assert user.email == "owner@company.com"
    assert account.encrypted_access_token != "plain-access-token"
    assert cipher.decrypt(account.encrypted_access_token) == "plain-access-token"
    assert account.encrypted_refresh_token is not None
    assert cipher.decrypt(account.encrypted_refresh_token) == "plain-refresh-token"


async def test_handle_callback_rejects_disallowed_email(test_settings: Settings) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if "oauth2.googleapis.com/token" in str(request.url):
            return httpx.Response(200, json={"access_token": "tok", "expires_in": 3600})
        return httpx.Response(
            200,
            json={"email": "intruder@gmail.com", "email_verified": True, "name": "Intruder"},
        )

    transport = httpx.MockTransport(handler)
    user_repo = FakeUserRepo()
    account_repo = FakeAccountRepo()

    async with httpx.AsyncClient(transport=transport) as client:
        service = AuthService(
            settings=test_settings,
            user_repo=user_repo,
            account_repo=account_repo,
            cipher=FernetTokenCipher(test_settings.token_encryption_key),
            http_client=client,
        )
        with pytest.raises(ForbiddenEmailError):
            await service.handle_callback(code="auth-code", code_verifier="verifier")

    assert len(user_repo.by_email) == 0
    assert len(account_repo.by_user) == 0
