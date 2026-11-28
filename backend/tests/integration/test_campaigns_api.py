import json
from datetime import UTC, datetime

from fastapi.testclient import TestClient

from app.config import Settings
from app.container import AppContainer
from app.domain.models import SenderAccount, User
from app.main import create_app


async def _seed_authenticated_user(container: AppContainer) -> tuple[User, str]:
    user = User(id="user-1", email="owner@company.com", name="Owner", daily_send_limit=50)
    await container.user_repo.upsert_user(user)
    account = SenderAccount(
        id="acc-1",
        user_id=user.id,
        email="owner@company.com",
        encrypted_access_token=container.cipher.encrypt("acc"),
        encrypted_refresh_token=container.cipher.encrypt("ref"),
        status="active",
    )
    await container.account_repo.upsert_account(account)
    cookie = container.session_manager.create_session_token(user.id, str(user.email))
    return user, cookie


async def test_end_to_end_dispatch_with_in_memory_pdf_and_ram_purge(
    test_settings: Settings, test_container: AppContainer
) -> None:
    user, cookie = await _seed_authenticated_user(test_container)
    app = create_app(settings=test_settings, container_override=test_container)

    payload = {
        "title": "Mixed Outreach",
        "template_subject": "Hello {{name}}",
        "template_body_html": "<p>Hi {{name}},</p><p>Attached is the PDF.</p>",
        "items": [
            {"recipient_email": "alice@companya.com", "recipient_name": "Alice", "group_tag": "A"},
            {"recipient_email": "carol@companya.com", "recipient_name": "Carol", "group_tag": "A"},
            {
                "recipient_email": "bob@companyb.com",
                "recipient_name": "Bob",
                "group_tag": "B",
                "subject": "Custom Subject for Bob",
            },
        ],
        "attachment_manifest": [
            {"filename": "proposal.pdf", "scope": "global"},
        ],
    }

    with TestClient(app) as client:
        client.cookies.set(test_settings.session_cookie_name, cookie)
        # Cookie-authenticated dispatch without X-Requested-With must be rejected (CSRF).
        csrf_resp = client.post(
            "/api/v1/campaigns/dispatch",
            data={"payload_json": json.dumps(payload)},
        )
        assert csrf_resp.status_code == 403

        resp = client.post(
            "/api/v1/campaigns/dispatch",
            headers={"X-Requested-With": "XMLHttpRequest"},
            data={"payload_json": json.dumps(payload)},
            files=[("files", ("proposal.pdf", b"%PDF-1.7\n%test-pdf-body", "application/pdf"))],
        )
        assert resp.status_code == 202
        campaign_id = resp.json()["id"]

        await test_container.dispatch_service.wait_for_campaign(campaign_id)

        detail_resp = client.get(f"/api/v1/campaigns/{campaign_id}")
        assert detail_resp.status_code == 200
        detail = detail_resp.json()
        assert detail["campaign"]["status"] == "completed"
        assert detail["campaign"]["stats"]["sent"] == 3
        assert detail["campaign"]["attachment_audit"][0]["filename"] == "proposal.pdf"
        assert len(detail["jobs"]) == 3

    # Verify Zero-Storage PDF guarantee: RAM registry is completely empty after dispatch.
    assert test_container.attachment_registry.active_campaign_count() == 0

    # Verify daily quota incremented.
    today = datetime.now(UTC).strftime("%Y-%m-%d")
    assert await test_container.quota_repo.get_today_count(user.id, today) == 3

    # Verify sequential order is preserved (Company A -> Company A -> Company B, no interleaving).
    sent_calls = test_container.email_provider.sent_calls  # type: ignore[attr-defined]
    assert [c["to_email"] for c in sent_calls] == [
        "alice@companya.com",
        "carol@companya.com",
        "bob@companyb.com",
    ]
    assert [c["subject"] for c in sent_calls] == [
        "Hello Alice",
        "Hello Carol",
        "Custom Subject for Bob",
    ]
    assert all(c["attachment_names"] == ["proposal.pdf"] for c in sent_calls)


async def test_dispatch_enforces_daily_quota_limit(
    test_settings: Settings, test_container: AppContainer
) -> None:
    user, cookie = await _seed_authenticated_user(test_container)
    today = datetime.now(UTC).strftime("%Y-%m-%d")
    await test_container.quota_repo.increment_today(user.id, today, 50)

    app = create_app(settings=test_settings, container_override=test_container)
    payload = {
        "title": "Over Quota",
        "template_subject": "Hi {{name}}",
        "template_body_text": "Hello",
        "items": [{"recipient_email": "alice@acme.com", "recipient_name": "Alice"}],
    }

    with TestClient(app) as client:
        client.cookies.set(test_settings.session_cookie_name, cookie)
        resp = client.post(
            "/api/v1/campaigns/dispatch",
            headers={"X-Requested-With": "XMLHttpRequest"},
            data={"payload_json": json.dumps(payload)},
        )

    assert resp.status_code == 429
    assert resp.json()["code"] == "quota_exceeded"
    assert test_container.attachment_registry.active_campaign_count() == 0


async def test_templates_crud_endpoints(
    test_settings: Settings, test_container: AppContainer
) -> None:
    _user, cookie = await _seed_authenticated_user(test_container)
    app = create_app(settings=test_settings, container_override=test_container)

    with TestClient(app) as client:
        client.cookies.set(test_settings.session_cookie_name, cookie)
        client.headers.update({"X-Requested-With": "XMLHttpRequest"})
        create_resp = client.post(
            "/api/v1/templates",
            json={
                "name": "Intro",
                "subject_template": "Hi {{name}}",
                "body_html": "<p>Hello {{name}} at {{company}}</p>",
            },
        )
        assert create_resp.status_code == 201
        tpl_id = create_resp.json()["id"]
        assert create_resp.json()["detected_variables"] == ["name", "company"]

        list_resp = client.get("/api/v1/templates")
        assert list_resp.status_code == 200
        assert len(list_resp.json()) == 1

        del_resp = client.delete(f"/api/v1/templates/{tpl_id}")
        assert del_resp.status_code == 204


async def test_preview_custom_body_text_does_not_leak_template_html(
    test_settings: Settings, test_container: AppContainer
) -> None:
    _user, cookie = await _seed_authenticated_user(test_container)
    app = create_app(settings=test_settings, container_override=test_container)

    with TestClient(app) as client:
        client.cookies.set(test_settings.session_cookie_name, cookie)
        resp = client.post(
            "/api/v1/campaigns/preview",
            headers={"X-Requested-With": "XMLHttpRequest"},
            json={
                "template_subject": "Hi {{name}}",
                "template_body_html": "<p>Template HTML {{company}}</p>",
                "template_body_text": "Template text {{company}}",
                "items": [
                    {
                        "recipient_email": "bob@companyb.com",
                        "recipient_name": "Bob",
                        "subject": "Custom Bob Subject",
                        "body_text": "Totally custom body without company var",
                    }
                ],
            },
        )
    assert resp.status_code == 200
    preview = resp.json()[0]
    assert preview["resolved_subject"] == "Custom Bob Subject"
    assert preview["resolved_body_html"] == ""
    assert preview["resolved_body_text"] == "Totally custom body without company var"
    assert preview["missing_variables"] == []


async def test_dispatch_rejects_more_than_10_attachments(
    test_settings: Settings, test_container: AppContainer
) -> None:
    _user, cookie = await _seed_authenticated_user(test_container)
    app = create_app(settings=test_settings, container_override=test_container)
    payload = {
        "title": "Too Many Files",
        "template_subject": "Hi {{name}}",
        "template_body_text": "Hello",
        "items": [{"recipient_email": "alice@acme.com", "recipient_name": "Alice"}],
    }
    files = [
        ("files", (f"doc_{i}.pdf", b"%PDF-1.7\n%ok", "application/pdf"))
        for i in range(11)
    ]

    with TestClient(app) as client:
        client.cookies.set(test_settings.session_cookie_name, cookie)
        resp = client.post(
            "/api/v1/campaigns/dispatch",
            headers={"X-Requested-With": "XMLHttpRequest"},
            data={"payload_json": json.dumps(payload)},
            files=files,
        )

    assert resp.status_code == 422
    assert resp.json()["code"] == "validation_error"
