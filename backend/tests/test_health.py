from fastapi.testclient import TestClient

from app.config import Settings
from app.container import AppContainer
from app.main import create_app


def test_healthz_returns_ok_and_security_headers(
    test_settings: Settings, test_container: AppContainer
) -> None:
    """Verify /healthz responds 200 OK with required security headers."""
    app = create_app(settings=test_settings, container_override=test_container)
    with TestClient(app) as client:
        response = client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "custom-email-agent-backend"}
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"


def test_readiness_returns_ready(
    test_settings: Settings, test_container: AppContainer
) -> None:
    """Verify /api/v1/health/ready returns 200 ready."""
    app = create_app(settings=test_settings, container_override=test_container)
    with TestClient(app) as client:
        response = client.get("/api/v1/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "mongodb": True}
