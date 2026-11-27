from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse

from app.api.middleware import configure_security
from app.api.v1.auth import router as auth_router
from app.api.v1.campaigns import router as campaigns_router
from app.api.v1.health import router as health_router
from app.api.v1.templates import router as templates_router
from app.config import Settings, get_settings
from app.container import AppContainer, build_container
from app.domain.exceptions import (
    DomainError,
    ForbiddenEmailError,
    ProviderAuthError,
    QuotaExceededError,
    UnauthorizedError,
    ValidationError,
)


def _register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(UnauthorizedError)
    async def unauthorized_handler(_request: Request, exc: UnauthorizedError) -> JSONResponse:
        return JSONResponse(
            {"detail": exc.message, "code": exc.code},
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    @app.exception_handler(ForbiddenEmailError)
    async def forbidden_handler(_request: Request, exc: ForbiddenEmailError) -> JSONResponse:
        return JSONResponse(
            {"detail": exc.message, "code": exc.code},
            status_code=status.HTTP_403_FORBIDDEN,
        )

    @app.exception_handler(ProviderAuthError)
    async def provider_auth_handler(_request: Request, exc: ProviderAuthError) -> JSONResponse:
        return JSONResponse(
            {"detail": exc.message, "code": exc.code},
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    @app.exception_handler(QuotaExceededError)
    async def quota_handler(_request: Request, exc: QuotaExceededError) -> JSONResponse:
        return JSONResponse(
            {"detail": exc.message, "code": exc.code},
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    @app.exception_handler(ValidationError)
    async def validation_handler(_request: Request, exc: ValidationError) -> JSONResponse:
        return JSONResponse(
            {"detail": exc.message, "code": exc.code},
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    @app.exception_handler(DomainError)
    async def domain_handler(_request: Request, exc: DomainError) -> JSONResponse:
        return JSONResponse(
            {"detail": exc.message, "code": exc.code},
            status_code=status.HTTP_400_BAD_REQUEST,
        )


def create_app(
    settings: Settings | None = None,
    container_override: AppContainer | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    resolved_settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        if container_override is not None:
            application.state.container = container_override
        else:
            container = build_container(resolved_settings)
            application.state.container = container
            if container.db_manager is not None:
                await container.db_manager.ensure_indexes()

        yield

        active_container: AppContainer | None = getattr(application.state, "container", None)
        if active_container and active_container.db_manager is not None:
            active_container.db_manager.close()

    application = FastAPI(
        title="Custom Email Agent API",
        version="0.1.0",
        docs_url="/api/docs" if not resolved_settings.is_production else None,
        redoc_url="/api/redoc" if not resolved_settings.is_production else None,
        lifespan=lifespan,
    )

    configure_security(application, resolved_settings)
    _register_exception_handlers(application)
    application.include_router(health_router)
    application.include_router(auth_router)
    application.include_router(templates_router)
    application.include_router(campaigns_router)

    return application


app = create_app()
