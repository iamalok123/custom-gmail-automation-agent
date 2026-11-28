import secrets
from collections import deque
from typing import Any, cast

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer


class SessionManager:
    """Signs and verifies tamper-proof session, OAuth state, and one-time exchange tokens."""

    def __init__(self, secret_key: str) -> None:
        self._session_serializer = URLSafeTimedSerializer(secret_key, salt="cea-session-v1")
        self._oauth_serializer = URLSafeTimedSerializer(secret_key, salt="cea-oauth-state-v1")
        self._exchange_serializer = URLSafeTimedSerializer(
            secret_key, salt="cea-oauth-exchange-v1"
        )
        self._consumed_nonces: set[str] = set()
        self._nonce_order: deque[str] = deque()

    def create_session_token(self, user_id: str, email: str, token_version: int = 1) -> str:
        """Create a signed session token for cookie or Bearer header storage."""
        return self._session_serializer.dumps(
            {"user_id": user_id, "email": email, "token_version": token_version}
        )

    def verify_session_token(self, token: str, max_age_seconds: int) -> dict[str, Any] | None:
        """Verify and decode a signed session token, returning None if invalid/expired."""
        try:
            payload = self._session_serializer.loads(token, max_age=max_age_seconds)
            if isinstance(payload, dict) and "user_id" in payload and "email" in payload:
                raw_ver = payload.get("token_version", 1)
                return {
                    "user_id": str(payload["user_id"]),
                    "email": str(payload["email"]),
                    "token_version": int(raw_ver) if isinstance(raw_ver, (int, str)) else 1,
                }
        except (BadSignature, SignatureExpired, ValueError):
            return None
        return None

    def create_oauth_state_token(self, state: str, code_verifier: str) -> str:
        """Create a short-lived signed token holding OAuth CSRF state and PKCE verifier."""
        return self._oauth_serializer.dumps({"state": state, "code_verifier": code_verifier})

    def verify_oauth_state_token(
        self, token: str, max_age_seconds: int = 600
    ) -> dict[str, str] | None:
        """Verify and decode OAuth state + PKCE verifier token."""
        try:
            payload: Any = self._oauth_serializer.loads(token, max_age=max_age_seconds)
            if isinstance(payload, dict) and "state" in payload and "code_verifier" in payload:
                return cast(dict[str, str], payload)
        except (BadSignature, SignatureExpired):
            return None
        return None

    def create_exchange_code(self, user_id: str, email: str) -> str:
        """Create a 120-second single-use exchange code for cross-origin session handoff."""
        nonce = secrets.token_urlsafe(16)
        return self._exchange_serializer.dumps(
            {"user_id": user_id, "email": email, "nonce": nonce}
        )

    def consume_exchange_code(
        self, code: str, max_age_seconds: int = 120
    ) -> dict[str, str] | None:
        """Verify and consume a single-use exchange code, rejecting replays."""
        try:
            payload: Any = self._exchange_serializer.loads(code, max_age=max_age_seconds)
            if not isinstance(payload, dict):
                return None
            nonce = str(payload.get("nonce", ""))
            user_id = str(payload.get("user_id", ""))
            email = str(payload.get("email", ""))
            if not nonce or not user_id or not email or nonce in self._consumed_nonces:
                return None
            self._consumed_nonces.add(nonce)
            self._nonce_order.append(nonce)
            while len(self._nonce_order) > 1000:
                oldest = self._nonce_order.popleft()
                self._consumed_nonces.discard(oldest)
            return {"user_id": user_id, "email": email, "nonce": nonce}
        except (BadSignature, SignatureExpired):
            return None
