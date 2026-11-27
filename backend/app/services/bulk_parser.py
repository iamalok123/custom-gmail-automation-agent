import csv
import io
import json
from typing import Any, Literal

from pydantic import BaseModel, EmailStr
from pydantic import ValidationError as PydanticValidationError


class ParsedRecipientRow(BaseModel):
    """Normalized row produced by bulk input parsing."""

    recipient_email: EmailStr
    recipient_name: str = ""
    group_tag: str = "default"
    subject: str = ""
    body_text: str = ""
    variables: dict[str, str] = {}


class BulkParseError(BaseModel):
    """Row-level parsing or validation error."""

    row_number: int
    raw_preview: str
    error: str


class BulkParseResult(BaseModel):
    """Result of parsing bulk-pasted recipient or custom-email input."""

    rows: list[ParsedRecipientRow]
    errors: list[BulkParseError]


def _row_from_mapping(mapping: dict[str, Any]) -> ParsedRecipientRow:
    lowered = {
        str(k).strip().lower(): ("" if v is None else str(v).strip())
        for k, v in mapping.items()
    }
    email = lowered.get("email") or lowered.get("recipient_email") or lowered.get("to") or ""
    name = lowered.get("name") or lowered.get("recipient_name") or lowered.get("first_name") or ""
    group_tag = (
        lowered.get("group") or lowered.get("group_tag") or lowered.get("company") or "default"
    )
    subject = lowered.get("subject") or lowered.get("title") or ""
    body = lowered.get("body") or lowered.get("body_text") or lowered.get("message") or ""

    reserved = {
        "email",
        "recipient_email",
        "to",
        "name",
        "recipient_name",
        "group",
        "group_tag",
        "subject",
        "title",
        "body",
        "body_text",
        "message",
    }
    variables = {k: v for k, v in lowered.items() if k not in reserved and v}
    if name:
        variables.setdefault("name", name)

    return ParsedRecipientRow(
        recipient_email=email,
        recipient_name=name,
        group_tag=group_tag or "default",
        subject=subject,
        body_text=body,
        variables=variables,
    )


class BulkInputParser:
    """Parses CSV, TSV, JSON, or pipe-delimited text into normalized recipient drafts."""

    def parse(
        self,
        raw_text: str,
        fmt: Literal["auto", "csv", "tsv", "json", "pipe"] = "auto",
    ) -> BulkParseResult:
        stripped = raw_text.strip()
        if not stripped:
            return BulkParseResult(rows=[], errors=[])

        detected = self._detect_format(stripped) if fmt == "auto" else fmt
        if detected == "json":
            return self._parse_json(stripped)
        if detected == "pipe":
            return self._parse_pipe(stripped)
        delimiter = "\t" if detected == "tsv" else ","
        return self._parse_delimited(stripped, delimiter=delimiter)

    def _detect_format(self, text: str) -> Literal["csv", "tsv", "json", "pipe"]:
        if text.startswith("[") or text.startswith("{"):
            return "json"
        first_line = text.splitlines()[0]
        if "\t" in first_line:
            return "tsv"
        if "|" in first_line and "," not in first_line:
            return "pipe"
        return "csv"

    def _parse_json(self, text: str) -> BulkParseResult:
        rows: list[ParsedRecipientRow] = []
        errors: list[BulkParseError] = []
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            return BulkParseResult(
                rows=[],
                errors=[BulkParseError(row_number=1, raw_preview=text[:80], error=str(exc))],
            )
        items = data if isinstance(data, list) else [data]
        for idx, item in enumerate(items, start=1):
            if not isinstance(item, dict):
                errors.append(
                    BulkParseError(
                        row_number=idx,
                        raw_preview=str(item)[:80],
                        error="JSON item must be an object.",
                    )
                )
                continue
            try:
                rows.append(_row_from_mapping(item))
            except PydanticValidationError as exc:
                errors.append(
                    BulkParseError(
                        row_number=idx,
                        raw_preview=str(item)[:80],
                        error=exc.errors()[0]["msg"],
                    )
                )
        return BulkParseResult(rows=rows, errors=errors)

    def _parse_pipe(self, text: str) -> BulkParseResult:
        rows: list[ParsedRecipientRow] = []
        errors: list[BulkParseError] = []
        for idx, line in enumerate(text.splitlines(), start=1):
            clean = line.strip()
            if not clean:
                continue
            parts = [part.strip() for part in clean.split("|")]
            if idx == 1 and parts[0].lower() in {"email", "recipient_email", "to"}:
                continue
            mapping: dict[str, Any] = {
                "email": parts[0] if len(parts) > 0 else "",
                "name": parts[1] if len(parts) > 1 else "",
                "subject": parts[2] if len(parts) > 2 else "",
                "body": parts[3] if len(parts) > 3 else "",
                "group": parts[4] if len(parts) > 4 else "default",
            }
            try:
                rows.append(_row_from_mapping(mapping))
            except PydanticValidationError as exc:
                errors.append(
                    BulkParseError(
                        row_number=idx,
                        raw_preview=clean[:80],
                        error=exc.errors()[0]["msg"],
                    )
                )
        return BulkParseResult(rows=rows, errors=errors)

    def _parse_delimited(self, text: str, *, delimiter: str) -> BulkParseResult:
        rows: list[ParsedRecipientRow] = []
        errors: list[BulkParseError] = []
        reader = csv.reader(io.StringIO(text), delimiter=delimiter)
        all_lines = [line for line in reader if any(cell.strip() for cell in line)]
        if not all_lines:
            return BulkParseResult(rows=[], errors=[])

        first_lower = [c.strip().lower() for c in all_lines[0]]
        has_header = any(
            h in {"email", "recipient_email", "to", "name", "subject", "body"}
            for h in first_lower
        )

        if has_header:
            headers = first_lower
            data_lines = list(enumerate(all_lines[1:], start=2))
        else:
            headers = ["email", "name", "subject", "body", "group"]
            data_lines = list(enumerate(all_lines, start=1))

        for idx, line in data_lines:
            mapping = {
                headers[i]: line[i].strip() if i < len(line) else ""
                for i in range(len(headers))
            }
            try:
                rows.append(_row_from_mapping(mapping))
            except PydanticValidationError as exc:
                errors.append(
                    BulkParseError(
                        row_number=idx,
                        raw_preview=delimiter.join(line)[:80],
                        error=exc.errors()[0]["msg"],
                    )
                )
        return BulkParseResult(rows=rows, errors=errors)
