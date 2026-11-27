from fastapi.testclient import TestClient

from app.main import app


def test_healthz_returns_ok() -> None:
    """Verify the /healthz liveness endpoint responds with 200 OK."""
    client = TestClient(app)
    response = client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "custom-email-agent-backend"}
