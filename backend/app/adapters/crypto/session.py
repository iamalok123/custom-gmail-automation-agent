from typing import Any, cast

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer


class SessionManager:
    """Signs and verifies tamper-proof HttpOnly session and OAuth state payloads."""

    def __init__(self, secret_key: str) -> None:
        self._session_serializer = URLSafeTimedSerializer(secret_key, salt="cea-session-v1")
        self._oauth_serializer = URLSafeTimedSerializer(secret_key, salt="cea-oauth-state-v1")

    def create_session_token(self, user_id: str, email: str) -> str:
        """Create a signed session token for cookie storage."""
        return self._session_serializer.dumps({"user_id": user_id, "email": email})

    def verify_session_token(self, token: str, max_age_seconds: int) -> dict[str, str] | None:
        """Verify and decode a signed session token, returning None if invalid/expired."""
        try:
            payload = self._session_serializer.loads(token, max_age=max_age_seconds)
            if isinstance(payload, dict) and "user_id" in payload and "email" in payload:
                return {"user_id": str(payload["user_id"]), "email": str(payload["email"])}
        except (BadSignature, SignatureExpired):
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
