from datetime import UTC, datetime, timedelta

import httpx

from app.config import Settings
from app.domain.exceptions import (
    ProviderAuthError,
    ProviderPermanentError,
    ProviderRateLimitError,
)
from app.domain.models import AttachmentPayload, SenderAccount, SendResult, utc_now
from app.domain.ports import AccountRepository, TokenCipher
from app.services.mime_builder import MimeBuilder

GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
GMAIL_SEND_ENDPOINT = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


class GmailApiProvider:
    """Async Gmail API transport with encrypted OAuth2 token refresh."""

    def __init__(
        self,
        settings: Settings,
        account_repo: AccountRepository,
        cipher: TokenCipher,
        mime_builder: MimeBuilder,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._account_repo = account_repo
        self._cipher = cipher
        self._mime_builder = mime_builder
        self._http_client = http_client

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
        access_token = await self._get_valid_access_token(account)
        raw_message = self._mime_builder.build_raw_message(
            from_email=str(account.email),
            to_email=to_email,
            to_name=to_name,
            subject=subject,
            body_html=body_html,
            body_text=body_text,
            attachments=attachments,
        )

        resp = await self._post_send(access_token, raw_message)
        if resp.status_code == 401:
            access_token = await self._refresh_access_token(account)
            resp = await self._post_send(access_token, raw_message)

        if resp.status_code in (200, 201):
            data = resp.json()
            return SendResult(
                message_id=str(data.get("id", "")),
                thread_id=data.get("threadId"),
            )

        if resp.status_code == 401:
            await self._account_repo.mark_status(account.id, "reauth_required")
            raise ProviderAuthError("Gmail authorization expired. Please reconnect Gmail.")

        if resp.status_code in (429, 500, 502, 503, 504):
            raise ProviderRateLimitError(f"Gmail transient error ({resp.status_code}).")

        raise ProviderPermanentError(f"Gmail rejected message ({resp.status_code}).")

    async def _get_valid_access_token(self, account: SenderAccount) -> str:
        expiry = _ensure_utc(account.token_expiry)
        if expiry is not None and expiry > utc_now() + timedelta(seconds=60):
            return self._cipher.decrypt(account.encrypted_access_token)
        return await self._refresh_access_token(account)

    async def _refresh_access_token(self, account: SenderAccount) -> str:
        if not account.encrypted_refresh_token:
            await self._account_repo.mark_status(account.id, "reauth_required")
            raise ProviderAuthError("Missing Gmail refresh token. Please reconnect Gmail.")

        refresh_token = self._cipher.decrypt(account.encrypted_refresh_token)
        payload = {
            "client_id": self._settings.google_client_id,
            "client_secret": self._settings.google_client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        }

        if self._http_client is not None:
            resp = await self._http_client.post(GOOGLE_TOKEN_ENDPOINT, data=payload)
        else:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(GOOGLE_TOKEN_ENDPOINT, data=payload)

        if resp.status_code != 200:
            await self._account_repo.mark_status(account.id, "reauth_required")
            raise ProviderAuthError("Unable to refresh Gmail token. Please reconnect Gmail.")

        data = resp.json()
        new_access_token = str(data.get("access_token", ""))
        if not new_access_token:
            raise ProviderAuthError("Google refresh response did not include an access token.")

        raw_expires = data.get("expires_in", 3600)
        expires_in = int(raw_expires) if isinstance(raw_expires, (int, float, str)) else 3600

        updated = account.model_copy(
            update={
                "encrypted_access_token": self._cipher.encrypt(new_access_token),
                "token_expiry": utc_now() + timedelta(seconds=expires_in),
                "status": "active",
                "updated_at": utc_now(),
            }
        )
        await self._account_repo.upsert_account(updated)
        return new_access_token

    async def _post_send(self, access_token: str, raw_message: str) -> httpx.Response:
        headers = {"Authorization": f"Bearer {access_token}"}
        body = {"raw": raw_message}
        if self._http_client is not None:
            return await self._http_client.post(GMAIL_SEND_ENDPOINT, headers=headers, json=body)
        async with httpx.AsyncClient(timeout=20.0) as client:
            return await client.post(GMAIL_SEND_ENDPOINT, headers=headers, json=body)
