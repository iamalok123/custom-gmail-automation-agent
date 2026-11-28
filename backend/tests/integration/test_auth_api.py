from urllib.parse import parse_qs, urlparse

import httpx
from fastapi.testclient import TestClient

from app.config import Settings
from app.container import AppContainer
from app.main import create_app
from app.services.auth_service import AuthService


def test_auth_me_requires_session_cookie(
    test_settings: Settings, test_container: AppContainer
) -> None:
    app = create_app(settings=test_settings, container_override=test_container)
    with TestClient(app) as client:
        resp = client.get("/api/v1/auth/me")

    assert resp.status_code == 401
    assert resp.json()["code"] == "unauthorized"


def test_google_login_sets_state_cookie_and_redirects(
    test_settings: Settings, test_container: AppContainer
) -> None:
    app = create_app(settings=test_settings, container_override=test_container)
    with TestClient(app) as client:
        resp = client.get("/api/v1/auth/google/login", follow_redirects=False)

    assert resp.status_code == 302
    assert "accounts.google.com/o/oauth2/v2/auth" in resp.headers["location"]
    assert test_settings.oauth_state_cookie_name in resp.cookies


def test_google_callback_rejects_mismatched_state(
    test_settings: Settings, test_container: AppContainer
) -> None:
    app = create_app(settings=test_settings, container_override=test_container)
    state_cookie = test_container.session_manager.create_oauth_state_token(
        "expected-state", "verifier-123"
    )
    with TestClient(app) as client:
        client.cookies.set(test_settings.oauth_state_cookie_name, state_cookie)
        resp = client.get(
            "/api/v1/auth/google/callback?code=abc&state=wrong-state",
            follow_redirects=False,
        )

    assert resp.status_code == 400


def test_google_callback_success_issues_httponly_session_and_bearer_exchange(
    test_settings: Settings, test_container: AppContainer
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if "oauth2.googleapis.com/token" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "access_token": "acc-123",
                    "refresh_token": "ref-123",
                    "expires_in": 3600,
                    "scope": "openid email profile https://www.googleapis.com/auth/gmail.send",
                },
            )
        return httpx.Response(
            200,
            json={"email": "owner@company.com", "email_verified": True, "name": "Owner"},
        )

    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    test_container.auth_service = AuthService(
        settings=test_settings,
        user_repo=test_container.user_repo,
        account_repo=test_container.account_repo,
        cipher=test_container.cipher,
        http_client=mock_http,
    )

    state_cookie = test_container.session_manager.create_oauth_state_token(
        "valid-state", "verifier-123"
    )
    app = create_app(settings=test_settings, container_override=test_container)

    with TestClient(app) as client:
        client.cookies.set(test_settings.oauth_state_cookie_name, state_cookie)
        cb_resp = client.get(
            "/api/v1/auth/google/callback?code=valid-code&state=valid-state",
            follow_redirects=False,
        )
        assert cb_resp.status_code == 302
        location = cb_resp.headers["location"]
        assert location.startswith(test_settings.frontend_url)
        parsed_location = urlparse(location)
        assert parsed_location.query == ""
        auth_code = parse_qs(parsed_location.fragment)["auth_code"][0]
        assert test_settings.session_cookie_name in cb_resp.cookies

        me_resp = client.get("/api/v1/auth/me")
        assert me_resp.status_code == 200
        me_data = me_resp.json()
        assert me_data["email"] == "owner@company.com"
        assert me_data["gmail_connected"] is True
        assert me_data["daily_sent"] == 0
        assert me_data["daily_limit"] == 50

        # CSRF check: cookie-authenticated logout without X-Requested-With must be rejected.
        csrf_fail = client.post("/api/v1/auth/logout")
        assert csrf_fail.status_code == 403

        old_cookie = client.cookies.get(test_settings.session_cookie_name)
        logout_resp = client.post(
            "/api/v1/auth/logout",
            headers={"X-Requested-With": "XMLHttpRequest"},
        )
        assert logout_resp.status_code == 204
        assert client.get("/api/v1/auth/me").status_code == 401

        # Replaying the pre-logout token must fail because token_version was incremented.
        assert (
            client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {old_cookie}"},
            ).status_code
            == 401
        )

        # Verify cross-origin Bearer fallback using one-time auth_code without cookies.
        ex_resp = client.post("/api/v1/auth/exchange", json={"code": auth_code})
        assert ex_resp.status_code == 200
        bearer_token = ex_resp.json()["session_token"]

        # Replaying the same auth_code must fail.
        assert client.post("/api/v1/auth/exchange", json={"code": auth_code}).status_code == 401

        client.cookies.clear()
        bearer_me = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {bearer_token}"},
        )
        assert bearer_me.status_code == 200
        assert bearer_me.json()["email"] == "owner@company.com"
