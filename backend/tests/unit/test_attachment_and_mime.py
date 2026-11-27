import base64
from email import message_from_bytes

import pytest

from app.config import Settings
from app.domain.exceptions import ValidationError
from app.services.attachment_guard import AttachmentGuard, TransientAttachmentRegistry
from app.services.mime_builder import MimeBuilder


def test_attachment_guard_validates_pdf_magic_bytes_and_rejects_spoof(
    test_settings: Settings,
) -> None:
    guard = AttachmentGuard(test_settings)

    valid_pdf = guard.validate_and_build(
        filename="../../evil/resume.pdf",
        mime_type="application/pdf",
        data=b"%PDF-1.7\n%mock-pdf-bytes",
    )
    assert valid_pdf.filename == "resume.pdf"

    with pytest.raises(ValidationError, match="not a valid PDF"):
        guard.validate_and_build(
            filename="fake.pdf",
            mime_type="application/pdf",
            data=b"MZ-this-is-not-a-pdf",
        )


def test_transient_registry_scopes_and_purges_ram() -> None:
    registry = TransientAttachmentRegistry()
    guard = AttachmentGuard(Settings())

    global_pdf = guard.validate_and_build(
        filename="deck.pdf", mime_type="application/pdf", data=b"%PDF-1.4 global", scope="global"
    )
    vip_pdf = guard.validate_and_build(
        filename="vip.pdf",
        mime_type="application/pdf",
        data=b"%PDF-1.4 vip",
        scope="group",
        target_key="VIP",
    )

    registry.register("camp-1", [global_pdf, vip_pdf])
    assert registry.active_campaign_count() == 1

    vip_files = registry.resolve_for_recipient(
        "camp-1", group_tag="VIP", recipient_email="a@b.com"
    )
    assert [f.filename for f in vip_files] == ["deck.pdf", "vip.pdf"]

    default_files = registry.resolve_for_recipient(
        "camp-1", group_tag="default", recipient_email="a@b.com"
    )
    assert [f.filename for f in default_files] == ["deck.pdf"]

    registry.purge("camp-1")
    assert registry.active_campaign_count() == 0


def test_mime_builder_embeds_pdf_and_blocks_header_injection(test_settings: Settings) -> None:
    guard = AttachmentGuard(test_settings)
    pdf = guard.validate_and_build(
        filename="brochure.pdf", mime_type="application/pdf", data=b"%PDF-1.5 content"
    )
    builder = MimeBuilder()

    raw_b64 = builder.build_raw_message(
        from_email="owner@company.com",
        to_email="alice@client.com",
        to_name="Alice",
        subject="Proposal for Alice",
        body_html="<p>Hi Alice</p>",
        body_text="Hi Alice",
        attachments=[pdf],
    )
    decoded_msg = message_from_bytes(base64.urlsafe_b64decode(raw_b64))
    assert decoded_msg["Subject"] == "Proposal for Alice"
    filenames = [part.get_filename() for part in decoded_msg.walk() if part.get_filename()]
    assert filenames == ["brochure.pdf"]

    with pytest.raises(ValidationError, match="newline"):
        builder.build_raw_message(
            from_email="owner@company.com",
            to_email="alice@client.com",
            to_name="Alice",
            subject="Bad\r\nBcc: evil@attacker.com",
            body_html="",
            body_text="Hi",
            attachments=[],
        )
