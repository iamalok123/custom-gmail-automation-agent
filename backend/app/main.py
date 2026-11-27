from fastapi import FastAPI
from fastapi.responses import JSONResponse


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    application = FastAPI(
        title="Custom Email Agent API",
        version="0.1.0",
        docs_url="/api/docs",
        redoc_url="/api/redoc",
    )

    @application.get("/healthz", tags=["health"])
    async def healthz() -> JSONResponse:
        """Liveness probe endpoint."""
        return JSONResponse({"status": "ok", "service": "custom-email-agent-backend"})

    return application


app = create_app()
