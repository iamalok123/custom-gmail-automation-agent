import html
import re

import nh3

PLACEHOLDER_PATTERN = re.compile(r"\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}")
_TAG_STRIPPER = re.compile(r"<[^>]+>")


def extract_variables(text: str) -> list[str]:
    """Extract unique placeholder names preserving first-seen order."""
    seen: dict[str, None] = {}
    for match in PLACEHOLDER_PATTERN.finditer(text):
        seen.setdefault(match.group(1), None)
    return list(seen.keys())


def sanitize_html(raw_html: str) -> str:
    """Sanitize composed HTML to prevent XSS while preserving safe email formatting."""
    return nh3.clean(
        raw_html,
        tags={
            "p",
            "br",
            "strong",
            "b",
            "em",
            "i",
            "u",
            "s",
            "ul",
            "ol",
            "li",
            "a",
            "blockquote",
            "h1",
            "h2",
            "h3",
            "span",
            "div",
        },
        attributes={"a": {"href", "title", "target"}},
        url_schemes={"http", "https", "mailto"},
    )


def html_to_plain_text(raw_html: str) -> str:
    """Convert simple HTML email body into a readable plain-text fallback."""
    text = re.sub(r"<br\s*/?>", "\n", raw_html, flags=re.IGNORECASE)
    text = re.sub(r"</p>|</div>|</li>|</h[1-3]>", "\n", text, flags=re.IGNORECASE)
    text = _TAG_STRIPPER.sub("", text)
    return html.unescape(re.sub(r"\n{3,}", "\n\n", text)).strip()


class TemplateEngine:
    """Renders {{variable}} placeholders safely across subject, HTML, and plain text."""

    def find_missing_variables(
        self,
        *,
        subject_template: str,
        body_html: str,
        body_text: str,
        variables: dict[str, str],
    ) -> list[str]:
        """Return list of required placeholders missing or empty in variables."""
        required = extract_variables(f"{subject_template}\n{body_html}\n{body_text}")
        return [var for var in required if not str(variables.get(var, "")).strip()]

    def render_text(self, template: str, variables: dict[str, str]) -> str:
        """Substitute {{var}} in plain text or subject without HTML escaping."""

        def _replace(match: re.Match[str]) -> str:
            key = match.group(1)
            return str(variables.get(key, match.group(0)))

        return PLACEHOLDER_PATTERN.sub(_replace, template)

    def render_html(self, template_html: str, variables: dict[str, str]) -> str:
        """Sanitize HTML template and substitute HTML-escaped {{var}} values."""
        safe_template = sanitize_html(template_html)

        def _replace(match: re.Match[str]) -> str:
            key = match.group(1)
            if key not in variables:
                return match.group(0)
            return html.escape(str(variables[key]), quote=True)

        return PLACEHOLDER_PATTERN.sub(_replace, safe_template)
