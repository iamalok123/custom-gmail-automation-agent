import json
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.api.deps import get_container, get_current_user
from app.api.middleware import limiter
from app.container import AppContainer
from app.domain.exceptions import ValidationError
from app.domain.models import AttachmentPayload, Campaign, EmailJob, User
from app.services.bulk_parser import BulkParseResult
from app.services.dispatch_service import DraftItemInput, RenderedPreviewItem

router = APIRouter(prefix="/api/v1/campaigns", tags=["campaigns"])


class ParseBulkRequest(BaseModel):
    raw_text: str
    format: Literal["auto", "csv", "tsv", "json", "pipe"] = "auto"


class AttachmentSpecInput(BaseModel):
    filename: str
    scope: Literal["global", "group", "recipient"] = "global"
    target_key: str | None = None


class PreviewCampaignRequest(BaseModel):
    items: list[DraftItemInput] = Field(min_length=1, max_length=200)
    template_subject: str = ""
    template_body_html: str = ""
    template_body_text: str = ""
    attachments: list[AttachmentSpecInput] = Field(default_factory=list)


class DispatchPayloadInput(BaseModel):
    title: str = ""
    items: list[DraftItemInput] = Field(min_length=1, max_length=200)
    template_subject: str = ""
    template_body_html: str = ""
    template_body_text: str = ""
    attachment_manifest: list[AttachmentSpecInput] = Field(default_factory=list)


class CampaignDetailResponse(BaseModel):
    campaign: Campaign
    jobs: list[EmailJob]


@router.post("/parse-bulk", response_model=BulkParseResult)
async def parse_bulk(
    body: ParseBulkRequest,
    _user: User = Depends(get_current_user),
    container: AppContainer = Depends(get_container),
) -> BulkParseResult:
    """Parse CSV, TSV, JSON, or pipe-delimited bulk paste text into normalized rows."""
    return container.bulk_parser.parse(body.raw_text, fmt=body.format)


@router.post("/preview", response_model=list[RenderedPreviewItem])
async def preview_campaign(
    body: PreviewCampaignRequest,
    _user: User = Depends(get_current_user),
    container: AppContainer = Depends(get_container),
) -> list[RenderedPreviewItem]:
    """Render per-recipient previews without sending or storing attachments."""
    specs = [(a.filename, a.scope, a.target_key) for a in body.attachments]
    return container.dispatch_service.render_preview(
        items=body.items,
        template_subject=body.template_subject,
        template_body_html=body.template_body_html,
        template_body_text=body.template_body_text,
        attachment_specs=specs,
    )


MAX_ATTACHMENT_COUNT = 10
_READ_CHUNK_BYTES = 65_536


async def _read_bounded_upload(
    upload: UploadFile, max_file_bytes: int, remaining_total_bytes: int
) -> bytes:
    """Read an UploadFile in 64KB chunks, failing fast before exhausting RAM."""
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(_READ_CHUNK_BYTES)
        if not chunk:
            break
        total += len(chunk)
        if total > max_file_bytes:
            raise ValidationError(
                f"Attachment '{upload.filename or 'file'}' exceeds the per-file size limit."
            )
        if total > remaining_total_bytes:
            raise ValidationError("Total attachment payload exceeds the campaign size limit.")
        chunks.append(chunk)
    return b"".join(chunks)


@router.post("/dispatch", response_model=Campaign, status_code=status.HTTP_202_ACCEPTED)
@limiter.limit("10/minute")
async def dispatch_campaign(
    request: Request,
    payload_json: str = Form(...),
    files: list[UploadFile] = File(default=[]),
    user: User = Depends(get_current_user),
    container: AppContainer = Depends(get_container),
) -> Campaign:
    """Start an async paced email campaign with strictly in-memory attachments."""
    if len(files) > MAX_ATTACHMENT_COUNT:
        raise ValidationError(f"A maximum of {MAX_ATTACHMENT_COUNT} attachments is allowed.")

    try:
        payload = DispatchPayloadInput.model_validate_json(payload_json)
    except Exception as exc:
        raise ValidationError(f"Invalid dispatch payload JSON: {exc}") from exc

    manifest_by_name = {m.filename: m for m in payload.attachment_manifest}
    in_memory_attachments: list[AttachmentPayload] = []
    remaining_total_bytes = container.settings.max_total_attachments_bytes

    for upload in files:
        raw_bytes = await _read_bounded_upload(
            upload,
            max_file_bytes=container.settings.max_attachment_bytes,
            remaining_total_bytes=remaining_total_bytes,
        )
        remaining_total_bytes -= len(raw_bytes)
        fname = upload.filename or "attachment.bin"
        spec = manifest_by_name.get(fname)
        scope: Literal["global", "group", "recipient"] = spec.scope if spec else "global"
        target_key = spec.target_key if spec else None
        validated = container.attachment_guard.validate_and_build(
            filename=fname,
            mime_type=upload.content_type or "application/octet-stream",
            data=raw_bytes,
            scope=scope,
            target_key=target_key,
        )
        in_memory_attachments.append(validated)

    return await container.dispatch_service.start_dispatch(
        user=user,
        title=payload.title,
        items=payload.items,
        template_subject=payload.template_subject,
        template_body_html=payload.template_body_html,
        template_body_text=payload.template_body_text,
        attachments=in_memory_attachments,
    )


@router.get("/{campaign_id}/events")
async def stream_campaign_events(
    campaign_id: str,
    user: User = Depends(get_current_user),
    container: AppContainer = Depends(get_container),
) -> StreamingResponse:
    """Stream real-time Server-Sent Events for an active campaign."""
    campaign = await container.campaign_repo.get_by_id(campaign_id, user.id)
    if campaign is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found.")

    if campaign.status != "dispatching":
        async def _completed_stream() -> object:
            data = json.dumps(
                {
                    "event": "campaign_completed",
                    "status": campaign.status,
                    "stats": campaign.stats.model_dump(),
                }
            )
            yield f"event: campaign_completed\ndata: {data}\n\n"

        return StreamingResponse(_completed_stream(), media_type="text/event-stream")  # type: ignore[arg-type]

    return StreamingResponse(
        container.sse_bus.subscribe(campaign_id),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive"},
    )


@router.post("/{campaign_id}/cancel", status_code=status.HTTP_200_OK)
async def cancel_campaign(
    campaign_id: str,
    user: User = Depends(get_current_user),
    container: AppContainer = Depends(get_container),
) -> dict[str, bool]:
    """Request cancellation of an in-progress campaign."""
    cancelled = await container.dispatch_service.cancel_campaign(campaign_id, user.id)
    return {"cancelled": cancelled}


@router.get("", response_model=list[Campaign])
async def list_campaigns(
    user: User = Depends(get_current_user),
    container: AppContainer = Depends(get_container),
) -> list[Campaign]:
    """List recent campaigns for the authenticated user."""
    return await container.campaign_repo.list_by_user(user.id)


@router.get("/{campaign_id}", response_model=CampaignDetailResponse)
async def get_campaign_detail(
    campaign_id: str,
    user: User = Depends(get_current_user),
    container: AppContainer = Depends(get_container),
) -> CampaignDetailResponse:
    """Retrieve a campaign and its per-recipient job statuses."""
    campaign = await container.campaign_repo.get_by_id(campaign_id, user.id)
    if campaign is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found.")
    jobs = await container.job_repo.list_by_campaign(campaign_id, user.id)
    return CampaignDetailResponse(campaign=campaign, jobs=jobs)
