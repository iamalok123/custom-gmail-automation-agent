from app.config import Settings


def test_settings_parses_allowed_emails_and_origins() -> None:
    settings = Settings(
        allowed_emails=" Owner@Company.com , second@gmail.com ",
        allowed_origins="http://localhost:5173, https://app.example.com ",
        max_attachment_mb=10,
        max_total_attachments_mb=15,
    )

    assert settings.allowed_emails_set == {"owner@company.com", "second@gmail.com"}
    assert settings.allowed_origins_list == ["http://localhost:5173", "https://app.example.com"]
    assert settings.max_attachment_bytes == 10 * 1024 * 1024
    assert settings.max_total_attachments_bytes == 15 * 1024 * 1024
    assert not settings.is_production
