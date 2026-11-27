from fastapi import APIRouter, Depends, Response
from fastapi.responses import JSONResponse

from app.api.deps import get_container
from app.container import AppContainer

router = APIRouter(tags=["health"])


@router.get("/health")
@router.get("/healthz")
async def health() -> JSONResponse:
    """Lightweight liveness endpoint for Render cron keep-alive and container probes."""
    return JSONResponse({"status": "ok", "service": "custom-email-agent-backend"})


@router.head("/health", status_code=200)
@router.head("/healthz", status_code=200)
async def health_head() -> Response:
    """HEAD probe support for external cron monitors (e.g. cron-job.org / UptimeRobot)."""
    return Response(status_code=200)


@router.get("/api/v1/health/ready")
async def readiness(container: AppContainer = Depends(get_container)) -> JSONResponse:
    """Readiness probe verifying MongoDB connectivity."""
    db_ok = True
    if container.db_manager is not None:
        db_ok = await container.db_manager.ping()

    status_code = 200 if db_ok else 503
    return JSONResponse(
        {"status": "ready" if db_ok else "degraded", "mongodb": db_ok},
        status_code=status_code,
    )
