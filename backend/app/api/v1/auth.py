from datetime import UTC, datetime
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

from app.api.deps import (
    _extract_session_token,
    enforce_cookie_csrf,
    get_container,
    get_current_user,
)
from app.api.middleware import limiter
from app.container import AppContainer
from app.domain.exceptions import UnauthorizedError
from app.domain.models import User

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


class AuthMeResponse(BaseModel):
    """Authenticated user profile, Gmail connection status, and today's quota."""

    id: str
    email: str
    name: str
    avatar_url: str | None
    gmail_connected: bool
    gmail_status: str
    daily_sent: int
    daily_limit: int


class ExchangeCodeRequest(BaseModel):
    code: str


class ExchangeCodeResponse(BaseModel):
    session_token: str


def _set_session_cookie(response: Response, container: AppContainer, session_token: str) -> None:
    cookie_secure = container.settings.is_production or (
        container.settings.session_cookie_samesite == "none"
    )
    response.set_cookie(
        key=container.settings.session_cookie_name,
        value=session_token,
        httponly=True,
        secure=cookie_secure,
        samesite=container.settings.session_cookie_samesite,
        max_age=container.settings.session_max_age_seconds,
        path="/",
    )


@router.get("/google/login")
@limiter.limit("20/minute")
async def google_login(
    request: Request,
    container: AppContainer = Depends(get_container),
) -> RedirectResponse:
    """Initiate Google OAuth 2.0 PKCE flow with a signed state cookie."""
    auth_url, state, code_verifier = container.auth_service.build_login_url()
    state_cookie = container.session_manager.create_oauth_state_token(state, code_verifier)

    response = RedirectResponse(url=auth_url, status_code=status.HTTP_302_FOUND)
    response.set_cookie(
        key=container.settings.oauth_state_cookie_name,
        value=state_cookie,
        httponly=True,
        secure=container.settings.is_production,
        samesite="lax",
        max_age=600,
        path="/",
    )
    return response


@router.get("/google/callback")
@limiter.limit("20/minute")
async def google_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    container: AppContainer = Depends(get_container),
) -> RedirectResponse:
    """Handle Google OAuth 2.0 callback, verify PKCE + state, and issue session."""
    if error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Google OAuth error: {error}",
        )
    if not code or not state:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing OAuth authorization code or state.",
        )

    raw_state_cookie = request.cookies.get(container.settings.oauth_state_cookie_name)
    if not raw_state_cookie:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing OAuth state cookie.",
        )

    verified = container.session_manager.verify_oauth_state_token(raw_state_cookie)
    if verified is None or verified["state"] != state:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired OAuth state.",
        )

    user, _account = await container.auth_service.handle_callback(
        code=code,
        code_verifier=verified["code_verifier"],
    )

    session_token = container.session_manager.create_session_token(
        user.id, str(user.email), user.token_version
    )
    exchange_code = container.session_manager.create_exchange_code(user.id, str(user.email))

    base_frontend = container.settings.frontend_url.rstrip("/")
    redirect_url = f"{base_frontend}#{urlencode({'auth_code': exchange_code})}"

    response = RedirectResponse(url=redirect_url, status_code=status.HTTP_302_FOUND)
    response.delete_cookie(key=container.settings.oauth_state_cookie_name, path="/")
    _set_session_cookie(response, container, session_token)
    return response


@router.post("/exchange", response_model=ExchangeCodeResponse)
@limiter.limit("30/minute")
async def exchange_session_code(
    request: Request,
    body: ExchangeCodeRequest,
    response: Response,
    container: AppContainer = Depends(get_container),
) -> ExchangeCodeResponse:
    """Exchange a short-lived single-use auth_code for a signed session token."""
    payload = container.session_manager.consume_exchange_code(body.code)
    if payload is None:
        raise UnauthorizedError("Invalid or expired authentication exchange code.")

    if container.nonce_repo is not None:
        fresh_nonce = await container.nonce_repo.consume_once(payload["nonce"])
        if not fresh_nonce:
            raise UnauthorizedError("Authentication exchange code has already been redeemed.")

    user = await container.user_repo.get_by_id(payload["user_id"])
    if user is None or user.email.lower() not in container.settings.allowed_emails_set:
        raise UnauthorizedError("Authorized user not found.")

    session_token = container.session_manager.create_session_token(
        user.id, str(user.email), user.token_version
    )
    _set_session_cookie(response, container, session_token)
    return ExchangeCodeResponse(session_token=session_token)


@router.get("/me", response_model=AuthMeResponse)
async def get_me(
    user: User = Depends(get_current_user),
    container: AppContainer = Depends(get_container),
) -> AuthMeResponse:
    """Return current user profile, Gmail connection status, and daily quota usage."""
    account = await container.account_repo.get_by_user_id(user.id)
    today_utc = datetime.now(UTC).strftime("%Y-%m-%d")
    daily_sent = await container.quota_repo.get_today_count(user.id, today_utc)

    return AuthMeResponse(
        id=user.id,
        email=str(user.email),
        name=user.name,
        avatar_url=user.avatar_url,
        gmail_connected=account is not None and account.status == "active",
        gmail_status=account.status if account else "disconnected",
        daily_sent=daily_sent,
        daily_limit=user.daily_send_limit,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    container: AppContainer = Depends(get_container),
) -> Response:
    """Revoke active session token version and clear the HttpOnly session cookie."""
    raw_token, is_cookie_auth = _extract_session_token(
        request, container.settings.session_cookie_name
    )
    enforce_cookie_csrf(request, container, is_cookie_auth=is_cookie_auth)

    if raw_token:
        payload = container.session_manager.verify_session_token(
            raw_token, max_age_seconds=container.settings.session_max_age_seconds
        )
        if payload is not None:
            await container.user_repo.increment_token_version(str(payload["user_id"]))

    cookie_secure = container.settings.is_production or (
        container.settings.session_cookie_samesite == "none"
    )
    response.delete_cookie(
        key=container.settings.session_cookie_name,
        httponly=True,
        secure=cookie_secure,
        samesite=container.settings.session_cookie_samesite,
        path="/",
    )
    response.status_code = status.HTTP_204_NO_CONTENT
    return response
