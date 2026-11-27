import base64
from email import encoders
from email.mime.base import MIMEBase
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr

from app.domain.exceptions import ValidationError
from app.domain.models import AttachmentPayload


def _assert_no_header_injection(value: str, field_name: str) -> str:
    if "\r" in value or "\n" in value:
        raise ValidationError(f"Invalid newline character detected in '{field_name}'.")
    return value


class MimeBuilder:
    """Builds RFC-compliant multipart MIME messages encoded as base64url for Gmail API."""

    def build_raw_message(
        self,
        *,
        from_email: str,
        to_email: str,
        to_name: str,
        subject: str,
        body_html: str,
        body_text: str,
        attachments: list[AttachmentPayload],
    ) -> str:
        safe_from = _assert_no_header_injection(from_email.strip(), "from_email")
        safe_to_email = _assert_no_header_injection(to_email.strip(), "to_email")
        safe_to_name = _assert_no_header_injection(to_name.strip(), "to_name")
        safe_subject = _assert_no_header_injection(subject.strip(), "subject")

        root = MIMEMultipart("mixed")
        root["From"] = safe_from
        root["To"] = formataddr((safe_to_name, safe_to_email)) if safe_to_name else safe_to_email
        root["Subject"] = safe_subject

        alternative = MIMEMultipart("alternative")
        alternative.attach(MIMEText(body_text or "", "plain", "utf-8"))
        if body_html:
            alternative.attach(MIMEText(body_html, "html", "utf-8"))
        root.attach(alternative)

        for item in attachments:
            maintype, _, subtype = item.mime_type.partition("/")
            part = MIMEBase(maintype or "application", subtype or "octet-stream")
            part.set_payload(item.data)
            encoders.encode_base64(part)
            part.add_header("Content-Disposition", "attachment", filename=item.filename)
            root.attach(part)

        return base64.urlsafe_b64encode(root.as_bytes()).decode("ascii")
