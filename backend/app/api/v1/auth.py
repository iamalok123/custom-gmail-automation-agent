from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

from app.api.deps import get_container, get_current_user
from app.api.middleware import limiter
from app.container import AppContainer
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
    """Handle Google OAuth 2.0 callback, verify PKCE + state, and issue HttpOnly session."""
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

    session_token = container.session_manager.create_session_token(user.id, str(user.email))
    response = RedirectResponse(
        url=container.settings.frontend_url,
        status_code=status.HTTP_302_FOUND,
    )
    cookie_secure = container.settings.is_production or (
        container.settings.session_cookie_samesite == "none"
    )
    response.delete_cookie(key=container.settings.oauth_state_cookie_name, path="/")
    response.set_cookie(
        key=container.settings.session_cookie_name,
        value=session_token,
        httponly=True,
        secure=cookie_secure,
        samesite=container.settings.session_cookie_samesite,
        max_age=container.settings.session_max_age_seconds,
        path="/",
    )
    return response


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
    response: Response,
    container: AppContainer = Depends(get_container),
) -> Response:
    """Clear the HttpOnly session cookie with matching SameSite/Secure attributes."""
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
