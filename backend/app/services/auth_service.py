import base64
import hashlib
import secrets
from datetime import timedelta
from urllib.parse import urlencode
from uuid import uuid4

import httpx

from app.config import Settings
from app.domain.exceptions import ForbiddenEmailError, ProviderAuthError, ValidationError
from app.domain.models import SenderAccount, User, utc_now
from app.domain.ports import AccountRepository, TokenCipher, UserRepository

GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo"
GMAIL_SCOPES = [
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/gmail.send",
]


def _generate_pkce_pair() -> tuple[str, str]:
    """Return (code_verifier, code_challenge) for OAuth 2.0 PKCE S256."""
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


class AuthService:
    """Handles Google OAuth 2.0 PKCE flow, allowlist enforcement, and encrypted token storage."""

    def __init__(
        self,
        settings: Settings,
        user_repo: UserRepository,
        account_repo: AccountRepository,
        cipher: TokenCipher,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._user_repo = user_repo
        self._account_repo = account_repo
        self._cipher = cipher
        self._http_client = http_client

    def build_login_url(self) -> tuple[str, str, str]:
        """Build Google OAuth2 consent URL and return (auth_url, state, code_verifier)."""
        if not self._settings.google_client_id or not self._settings.google_client_secret:
            raise ValidationError("Google OAuth client credentials are not configured.")

        state = secrets.token_urlsafe(32)
        code_verifier, code_challenge = _generate_pkce_pair()

        params = {
            "client_id": self._settings.google_client_id,
            "redirect_uri": self._settings.google_redirect_uri,
            "response_type": "code",
            "scope": " ".join(GMAIL_SCOPES),
            "access_type": "offline",
            "prompt": "consent",
            "include_granted_scopes": "true",
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
        }
        return f"{GOOGLE_AUTH_ENDPOINT}?{urlencode(params)}", state, code_verifier

    async def handle_callback(self, code: str, code_verifier: str) -> tuple[User, SenderAccount]:
        """Exchange authorization code for tokens, enforce allowlist, and persist encrypted."""
        token_payload = await self._exchange_code(code, code_verifier)
        access_token = str(token_payload.get("access_token", ""))
        if not access_token:
            raise ProviderAuthError("Google did not return an access token.")

        userinfo = await self._fetch_userinfo(access_token)
        email = str(userinfo.get("email", "")).strip().lower()
        email_verified = bool(userinfo.get("email_verified", False))
        if not email or not email_verified:
            raise ProviderAuthError("Google account email is missing or unverified.")

        # Fail closed: only explicitly allowlisted emails may sign in.
        if email not in self._settings.allowed_emails_set:
            raise ForbiddenEmailError(email)

        existing_user = await self._user_repo.get_by_email(email)
        user = User(
            id=existing_user.id if existing_user else str(uuid4()),
            email=email,
            name=str(userinfo.get("name", "")),
            avatar_url=userinfo.get("picture"),
            daily_send_limit=self._settings.max_daily_emails,
        )
        saved_user = await self._user_repo.upsert_user(user)

        existing_account = await self._account_repo.get_by_user_id(saved_user.id)
        raw_refresh = token_payload.get("refresh_token")
        encrypted_refresh = (
            self._cipher.encrypt(str(raw_refresh))
            if raw_refresh
            else (existing_account.encrypted_refresh_token if existing_account else None)
        )

        raw_expires = token_payload.get("expires_in", 3600)
        expires_in = int(raw_expires) if isinstance(raw_expires, (int, float, str)) else 3600
        account = SenderAccount(
            id=existing_account.id if existing_account else str(uuid4()),
            user_id=saved_user.id,
            provider="gmail_oauth",
            email=saved_user.email,
            encrypted_access_token=self._cipher.encrypt(access_token),
            encrypted_refresh_token=encrypted_refresh,
            token_expiry=utc_now() + timedelta(seconds=expires_in),
            scopes=str(token_payload.get("scope", "")).split(),
            status="active",
        )
        saved_account = await self._account_repo.upsert_account(account)
        return saved_user, saved_account

    async def _exchange_code(self, code: str, code_verifier: str) -> dict[str, object]:
        data = {
            "code": code,
            "client_id": self._settings.google_client_id,
            "client_secret": self._settings.google_client_secret,
            "redirect_uri": self._settings.google_redirect_uri,
            "grant_type": "authorization_code",
            "code_verifier": code_verifier,
        }
        return await self._post_form(GOOGLE_TOKEN_ENDPOINT, data)

    async def _fetch_userinfo(self, access_token: str) -> dict[str, object]:
        headers = {"Authorization": f"Bearer {access_token}"}
        if self._http_client is not None:
            resp = await self._http_client.get(GOOGLE_USERINFO_ENDPOINT, headers=headers)
        else:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.get(GOOGLE_USERINFO_ENDPOINT, headers=headers)

        if resp.status_code != 200:
            raise ProviderAuthError("Failed to verify Google user profile.")
        payload: dict[str, object] = resp.json()
        return payload

    async def _post_form(self, url: str, data: dict[str, str]) -> dict[str, object]:
        if self._http_client is not None:
            resp = await self._http_client.post(url, data=data)
        else:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(url, data=data)

        if resp.status_code != 200:
            raise ProviderAuthError("Google OAuth token exchange failed.")
        payload: dict[str, object] = resp.json()
        return payload
