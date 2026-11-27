from datetime import timedelta

import httpx
import pytest

from app.adapters.crypto.fernet_cipher import FernetTokenCipher
from app.adapters.email.gmail_provider import GmailApiProvider
from app.config import Settings
from app.domain.exceptions import ProviderAuthError, ProviderRateLimitError
from app.domain.models import EmailJob, SenderAccount, utc_now
from app.services.mime_builder import MimeBuilder
from app.services.pacer import interleave_by_domain
from tests.conftest import FakeAccountRepo


def _make_job(email: str) -> EmailJob:
    domain = email.split("@")[1]
    return EmailJob(
        id=email,
        campaign_id="c1",
        user_id="u1",
        recipient_email=email,
        recipient_name="Test",
        recipient_domain=domain,
        resolved_subject="Sub",
        resolved_body_html="<p>Hi</p>",
        resolved_body_text="Hi",
    )


def test_interleave_by_domain_mixes_domains_round_robin() -> None:
    jobs = [
        _make_job("1@companya.com"),
        _make_job("2@companya.com"),
        _make_job("3@companya.com"),
        _make_job("1@companyb.com"),
        _make_job("2@companyb.com"),
        _make_job("1@gmail.com"),
    ]
    ordered = interleave_by_domain(jobs)
    domains = [j.recipient_domain for j in ordered]
    assert domains == [
        "companya.com",
        "companyb.com",
        "gmail.com",
        "companya.com",
        "companyb.com",
        "companya.com",
    ]


async def test_gmail_provider_refreshes_expired_token_and_sends(test_settings: Settings) -> None:
    cipher = FernetTokenCipher(test_settings.token_encryption_key)
    account_repo = FakeAccountRepo()
    account = SenderAccount(
        id="acc-1",
        user_id="u1",
        email="owner@company.com",
        encrypted_access_token=cipher.encrypt("expired-token"),
        encrypted_refresh_token=cipher.encrypt("valid-refresh"),
        token_expiry=utc_now() - timedelta(minutes=5),
        status="active",
    )
    await account_repo.upsert_account(account)

    def handler(request: httpx.Request) -> httpx.Response:
        if "oauth2.googleapis.com/token" in str(request.url):
            return httpx.Response(200, json={"access_token": "fresh-access", "expires_in": 3600})
        assert request.headers["Authorization"] == "Bearer fresh-access"
        return httpx.Response(200, json={"id": "gmail-msg-1", "threadId": "gmail-thr-1"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = GmailApiProvider(
            settings=test_settings,
            account_repo=account_repo,
            cipher=cipher,
            mime_builder=MimeBuilder(),
            http_client=client,
        )
        res = await provider.send_message(
            account,
            to_email="alice@client.com",
            to_name="Alice",
            subject="Hello",
            body_html="<p>Hi</p>",
            body_text="Hi",
            attachments=[],
        )

    assert res.message_id == "gmail-msg-1"
    stored = await account_repo.get_by_user_id("u1")
    assert stored is not None
    assert cipher.decrypt(stored.encrypted_access_token) == "fresh-access"


async def test_gmail_provider_classifies_rate_limit_and_auth_errors(
    test_settings: Settings,
) -> None:
    cipher = FernetTokenCipher(test_settings.token_encryption_key)
    account_repo = FakeAccountRepo()
    account = SenderAccount(
        id="acc-1",
        user_id="u1",
        email="owner@company.com",
        encrypted_access_token=cipher.encrypt("valid-access"),
        encrypted_refresh_token=cipher.encrypt("revoked-refresh"),
        token_expiry=utc_now() + timedelta(minutes=30),
        status="active",
    )
    await account_repo.upsert_account(account)

    def rate_limit_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": "rateLimitExceeded"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(rate_limit_handler)) as client:
        provider = GmailApiProvider(
            settings=test_settings,
            account_repo=account_repo,
            cipher=cipher,
            mime_builder=MimeBuilder(),
            http_client=client,
        )
        with pytest.raises(ProviderRateLimitError):
            await provider.send_message(
                account,
                to_email="a@b.com",
                to_name="A",
                subject="S",
                body_html="",
                body_text="Hi",
                attachments=[],
            )

    def auth_fail_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": "invalid_grant"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(auth_fail_handler)) as client:
        provider = GmailApiProvider(
            settings=test_settings,
            account_repo=account_repo,
            cipher=cipher,
            mime_builder=MimeBuilder(),
            http_client=client,
        )
        with pytest.raises(ProviderAuthError):
            await provider.send_message(
                account,
                to_email="a@b.com",
                to_name="A",
                subject="S",
                body_html="",
                body_text="Hi",
                attachments=[],
            )
    stored = await account_repo.get_by_user_id("u1")
    assert stored is not None and stored.status == "reauth_required"
