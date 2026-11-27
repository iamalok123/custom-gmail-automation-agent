from fastapi.testclient import TestClient

from app.config import Settings
from app.container import AppContainer
from app.main import create_app


def test_health_and_healthz_return_ok_and_security_headers(
    test_settings: Settings, test_container: AppContainer
) -> None:
    """Verify /health (cron keep-alive) and /healthz respond 200 OK for GET and HEAD."""
    app = create_app(settings=test_settings, container_override=test_container)
    with TestClient(app) as client:
        for path in ("/health", "/healthz"):
            get_resp = client.get(path)
            assert get_resp.status_code == 200
            assert get_resp.json() == {"status": "ok", "service": "custom-email-agent-backend"}
            assert get_resp.headers["x-content-type-options"] == "nosniff"
            assert get_resp.headers["x-frame-options"] == "DENY"
            assert get_resp.headers["referrer-policy"] == "strict-origin-when-cross-origin"

            head_resp = client.head(path)
            assert head_resp.status_code == 200


def test_readiness_returns_ready(
    test_settings: Settings, test_container: AppContainer
) -> None:
    """Verify /api/v1/health/ready returns 200 ready."""
    app = create_app(settings=test_settings, container_override=test_container)
    with TestClient(app) as client:
        response = client.get("/api/v1/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "mongodb": True}
