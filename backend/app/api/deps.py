from fastapi import Depends, HTTPException, Request, status

from app.container import AppContainer
from app.domain.exceptions import UnauthorizedError
from app.domain.models import User


def _extract_session_token(request: Request, cookie_name: str) -> tuple[str | None, bool]:
    """Read signed session token and whether it came from an ambient cookie."""
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        bearer = auth_header[7:].strip()
        if bearer:
            return bearer, False

    cookie_token = request.cookies.get(cookie_name)
    if cookie_token:
        return cookie_token, True

    return None, False


def get_container(request: Request) -> AppContainer:
    """Retrieve the wired AppContainer from FastAPI app state."""
    container: AppContainer = request.app.state.container
    return container


def enforce_cookie_csrf(
    request: Request,
    container: AppContainer,
    *,
    is_cookie_auth: bool,
) -> None:
    """Enforce Origin allowlist and custom-header CSRF protection on cookie-auth mutations."""
    if request.method not in {"POST", "PUT", "PATCH", "DELETE"}:
        return

    origin = request.headers.get("origin")
    if origin and origin not in container.settings.allowed_origins_list:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-origin state-changing request rejected.",
        )

    if is_cookie_auth and not request.headers.get("x-requested-with"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing anti-CSRF header on cookie-authenticated request.",
        )


async def get_current_user(
    request: Request,
    container: AppContainer = Depends(get_container),
) -> User:
    """Authenticate current user from signed HttpOnly cookie or Bearer session token."""
    raw_token, is_cookie_auth = _extract_session_token(
        request, container.settings.session_cookie_name
    )
    if not raw_token:
        raise UnauthorizedError("Missing session credentials.")

    enforce_cookie_csrf(request, container, is_cookie_auth=is_cookie_auth)

    payload = container.session_manager.verify_session_token(
        raw_token, max_age_seconds=container.settings.session_max_age_seconds
    )
    if payload is None:
        raise UnauthorizedError("Session expired or invalid.")

    user = await container.user_repo.get_by_id(str(payload["user_id"]))
    if user is None:
        raise UnauthorizedError("User account not found.")

    if int(payload.get("token_version", 1)) != user.token_version:
        raise UnauthorizedError("Session has been revoked.")

    if user.email.lower() not in container.settings.allowed_emails_set:
        raise UnauthorizedError("User is no longer in the allowed emails list.")

    return user
