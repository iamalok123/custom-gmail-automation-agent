from fastapi import Depends, Request

from app.container import AppContainer
from app.domain.exceptions import UnauthorizedError
from app.domain.models import User


def get_container(request: Request) -> AppContainer:
    """Retrieve the wired AppContainer from FastAPI app state."""
    container: AppContainer = request.app.state.container
    return container


async def get_current_user(
    request: Request,
    container: AppContainer = Depends(get_container),
) -> User:
    """Authenticate current user from the signed HttpOnly session cookie."""
    cookie_token = request.cookies.get(container.settings.session_cookie_name)
    if not cookie_token:
        raise UnauthorizedError("Missing session cookie.")

    payload = container.session_manager.verify_session_token(
        cookie_token, max_age_seconds=container.settings.session_max_age_seconds
    )
    if payload is None:
        raise UnauthorizedError("Session expired or invalid.")

    user = await container.user_repo.get_by_id(payload["user_id"])
    if user is None:
        raise UnauthorizedError("User account not found.")

    if user.email.lower() not in container.settings.allowed_emails_set:
        raise UnauthorizedError("User is no longer in the allowed emails list.")

    return user
