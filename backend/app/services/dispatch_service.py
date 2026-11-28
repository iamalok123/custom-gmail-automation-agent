import asyncio
from collections.abc import Sequence
from datetime import UTC, datetime
from uuid import uuid4

import httpx
from pydantic import BaseModel, EmailStr, Field

from app.adapters.events.sse_bus import SSEProgressBus
from app.domain.exceptions import (
    AccountNotFoundError,
    ProviderAuthError,
    ProviderPermanentError,
    ProviderRateLimitError,
    QuotaExceededError,
    ValidationError,
)
from app.domain.models import (
    AttachmentPayload,
    Campaign,
    CampaignStats,
    EmailJob,
    SenderAccount,
    SendResult,
    User,
    utc_now,
)
from app.domain.ports import (
    AccountRepository,
    CampaignRepository,
    EmailJobRepository,
    EmailProvider,
    QuotaRepository,
)
from app.services.attachment_guard import AttachmentGuard, TransientAttachmentRegistry
from app.services.pacer import SendPacer
from app.services.template_engine import TemplateEngine, html_to_plain_text


class DraftItemInput(BaseModel):
    """Single recipient item submitted from Template, Bulk Paste, or Mixed Grid."""

    recipient_email: EmailStr
    recipient_name: str = ""
    group_tag: str = "default"
    subject: str = ""
    body_html: str = ""
    body_text: str = ""
    variables: dict[str, str] = Field(default_factory=dict)


class RenderedPreviewItem(BaseModel):
    """Resolved per-recipient email preview with validation warnings."""

    recipient_email: str
    recipient_name: str
    group_tag: str
    resolved_subject: str
    resolved_body_html: str
    resolved_body_text: str
    missing_variables: list[str]
    attachment_names: list[str]


class DispatchService:
    """Orchestrates preview, quota enforcement, paced async dispatch, and RAM purge."""

    def __init__(
        self,
        *,
        account_repo: AccountRepository,
        campaign_repo: CampaignRepository,
        job_repo: EmailJobRepository,
        quota_repo: QuotaRepository,
        email_provider: EmailProvider,
        template_engine: TemplateEngine,
        attachment_guard: AttachmentGuard,
        attachment_registry: TransientAttachmentRegistry,
        pacer: SendPacer,
        sse_bus: SSEProgressBus,
    ) -> None:
        self._account_repo = account_repo
        self._campaign_repo = campaign_repo
        self._job_repo = job_repo
        self._quota_repo = quota_repo
        self._email_provider = email_provider
        self._template_engine = template_engine
        self._attachment_guard = attachment_guard
        self._attachment_registry = attachment_registry
        self._pacer = pacer
        self._sse_bus = sse_bus
        self._active_tasks: dict[str, asyncio.Task[None]] = {}
        self._cancel_events: dict[str, asyncio.Event] = {}

    def render_preview(
        self,
        *,
        items: list[DraftItemInput],
        template_subject: str,
        template_body_html: str,
        template_body_text: str,
        attachment_specs: Sequence[tuple[str, str, str | None]] | None = None,
    ) -> list[RenderedPreviewItem]:
        """Render all drafts without sending or persisting anything."""
        previews: list[RenderedPreviewItem] = []
        specs = attachment_specs or []

        for item in items:
            raw_subject = item.subject.strip() or template_subject.strip()
            has_custom_body = bool(item.body_html.strip() or item.body_text.strip())
            raw_html = item.body_html.strip() if has_custom_body else template_body_html.strip()
            raw_text = item.body_text.strip() if has_custom_body else template_body_text.strip()
            if not raw_text and raw_html:
                raw_text = html_to_plain_text(raw_html)

            merged_vars = {
                "name": item.recipient_name,
                "email": str(item.recipient_email),
                "group": item.group_tag,
                **item.variables,
            }
            missing = self._template_engine.find_missing_variables(
                subject_template=raw_subject,
                body_html=raw_html,
                body_text=raw_text,
                variables=merged_vars,
            )
            resolved_subject = self._template_engine.render_text(raw_subject, merged_vars)
            resolved_html = (
                self._template_engine.render_html(raw_html, merged_vars) if raw_html else ""
            )
            resolved_text = self._template_engine.render_text(raw_text, merged_vars)

            matched_names = [
                fname
                for fname, scope, target in specs
                if scope == "global"
                or (scope == "group" and target == item.group_tag)
                or (
                    scope == "recipient"
                    and target
                    and target.lower() == str(item.recipient_email).lower()
                )
            ]

            previews.append(
                RenderedPreviewItem(
                    recipient_email=str(item.recipient_email),
                    recipient_name=item.recipient_name,
                    group_tag=item.group_tag,
                    resolved_subject=resolved_subject,
                    resolved_body_html=resolved_html,
                    resolved_body_text=resolved_text,
                    missing_variables=missing,
                    attachment_names=matched_names,
                )
            )
        return previews

    async def start_dispatch(
        self,
        *,
        user: User,
        title: str,
        items: list[DraftItemInput],
        template_subject: str,
        template_body_html: str,
        template_body_text: str,
        attachments: list[AttachmentPayload],
    ) -> Campaign:
        if not items:
            raise ValidationError("At least one recipient is required to dispatch.")

        account = await self._account_repo.get_by_user_id(user.id)
        if account is None:
            raise AccountNotFoundError()
        if account.status != "active":
            raise ProviderAuthError("Gmail authorization expired. Please reconnect Gmail.")

        today_utc = datetime.now(UTC).strftime("%Y-%m-%d")
        reserved = await self._quota_repo.reserve_today(
            user.id, today_utc, len(items), user.daily_send_limit
        )
        if not reserved:
            used_today = await self._quota_repo.get_today_count(user.id, today_utc)
            remaining = max(0, user.daily_send_limit - used_today)
            raise QuotaExceededError(
                f"Daily limit ({user.daily_send_limit}) would be exceeded. "
                f"Remaining today: {remaining}."
            )

        campaign_id = str(uuid4())
        self._attachment_registry.register(campaign_id, attachments)

        try:
            specs = [(a.filename, a.scope, a.target_key) for a in attachments]
            previews = self.render_preview(
                items=items,
                template_subject=template_subject,
                template_body_html=template_body_html,
                template_body_text=template_body_text,
                attachment_specs=specs,
            )

            jobs: list[EmailJob] = []
            for preview in previews:
                if not preview.resolved_subject.strip():
                    raise ValidationError(
                        f"Subject is required for recipient '{preview.recipient_email}'."
                    )
                if (
                    not preview.resolved_body_text.strip()
                    and not preview.resolved_body_html.strip()
                ):
                    raise ValidationError(
                        f"Email body is required for recipient '{preview.recipient_email}'."
                    )
                matched_attachments = self._attachment_registry.resolve_for_recipient(
                    campaign_id,
                    group_tag=preview.group_tag,
                    recipient_email=preview.recipient_email,
                )
                self._attachment_guard.validate_batch_totals(matched_attachments)

                domain = preview.recipient_email.split("@", 1)[1].lower()
                jobs.append(
                    EmailJob(
                        id=str(uuid4()),
                        campaign_id=campaign_id,
                        user_id=user.id,
                        recipient_email=preview.recipient_email,
                        recipient_name=preview.recipient_name,
                        recipient_domain=domain,
                        group_tag=preview.group_tag,
                        resolved_subject=preview.resolved_subject,
                        resolved_body_html=preview.resolved_body_html,
                        resolved_body_text=preview.resolved_body_text,
                        attachment_names=[a.filename for a in matched_attachments],
                    )
                )

            campaign = Campaign(
                id=campaign_id,
                user_id=user.id,
                sender_account_id=account.id,
                title=title.strip() or f"Batch ({len(jobs)} recipients)",
                status="dispatching",
                send_delay_sec=self._pacer.delay_seconds,
                attachment_audit=self._attachment_guard.to_audit_metadata(attachments),
                stats=CampaignStats(total=len(jobs), sent=0, failed=0, pending=len(jobs)),
            )
            await self._campaign_repo.create(campaign)
            await self._job_repo.create_many(jobs)

            cancel_event = asyncio.Event()
            self._cancel_events[campaign_id] = cancel_event
            task = asyncio.create_task(
                self._run_campaign(campaign, jobs, account.id, cancel_event)
            )
            self._active_tasks[campaign_id] = task
            return campaign
        except Exception:
            await self._quota_repo.release_today(user.id, today_utc, len(items))
            self._attachment_registry.purge(campaign_id)
            raise

    async def cancel_campaign(self, campaign_id: str, user_id: str) -> bool:
        campaign = await self._campaign_repo.get_by_id(campaign_id, user_id)
        if campaign is None:
            return False
        event = self._cancel_events.get(campaign_id)
        if event is not None:
            event.set()
            return True
        return False

    async def wait_for_campaign(self, campaign_id: str) -> None:
        """Await active dispatch task (primarily for deterministic testing)."""
        task = self._active_tasks.get(campaign_id)
        if task is not None:
            await task

    async def _run_campaign(
        self,
        campaign: Campaign,
        jobs: list[EmailJob],
        account_id: str,
        cancel_event: asyncio.Event,
    ) -> None:
        sent = 0
        failed = 0
        pending = len(jobs)
        quota_date_utc = datetime.now(UTC).strftime("%Y-%m-%d")

        try:
            account = await self._account_repo.get_by_user_id(campaign.user_id)
            if account is None or account.id != account_id:
                raise ProviderAuthError("Sender account is unavailable.")

            for index, job in enumerate(jobs):
                if cancel_event.is_set():
                    break

                await self._job_repo.update_job(job.id, {"status": "sending"})
                await self._sse_bus.publish(
                    campaign.id,
                    {"event": "job_started", "job_id": job.id, "email": str(job.recipient_email)},
                )

                job_attachments = self._attachment_registry.resolve_for_recipient(
                    campaign.id,
                    group_tag=job.group_tag,
                    recipient_email=str(job.recipient_email),
                )

                try:
                    result = await self._send_with_retry(account, job, job_attachments)
                    sent += 1
                    pending -= 1
                    await self._job_repo.update_job(
                        job.id,
                        {
                            "status": "sent",
                            "gmail_message_id": result.message_id,
                            "gmail_thread_id": result.thread_id,
                            "sent_at": utc_now(),
                            "attempts": job.attempts + 1,
                        },
                    )
                    stats_now = {
                        "total": len(jobs),
                        "sent": sent,
                        "failed": failed,
                        "pending": pending,
                    }
                    await self._sse_bus.publish(
                        campaign.id,
                        {
                            "event": "job_sent",
                            "job_id": job.id,
                            "email": str(job.recipient_email),
                            "message_id": result.message_id,
                            "stats": stats_now,
                        },
                    )
                except ProviderAuthError as exc:
                    failed += 1
                    pending -= 1
                    await self._job_repo.update_job(
                        job.id,
                        {"status": "failed", "error_code": exc.code, "error_message": exc.message},
                    )
                    stats_now = {
                        "total": len(jobs),
                        "sent": sent,
                        "failed": failed,
                        "pending": pending,
                    }
                    await self._sse_bus.publish(
                        campaign.id,
                        {
                            "event": "job_failed",
                            "job_id": job.id,
                            "email": str(job.recipient_email),
                            "error": exc.message,
                            "stats": stats_now,
                        },
                    )
                    break
                except (ProviderPermanentError, ProviderRateLimitError, Exception) as exc:
                    failed += 1
                    pending -= 1
                    err_msg = getattr(exc, "message", str(exc))
                    err_code = getattr(exc, "code", "send_error")
                    await self._job_repo.update_job(
                        job.id,
                        {"status": "failed", "error_code": err_code, "error_message": err_msg},
                    )
                    stats_now = {
                        "total": len(jobs),
                        "sent": sent,
                        "failed": failed,
                        "pending": pending,
                    }
                    await self._sse_bus.publish(
                        campaign.id,
                        {
                            "event": "job_failed",
                            "job_id": job.id,
                            "email": str(job.recipient_email),
                            "error": err_msg,
                            "stats": stats_now,
                        },
                    )

                stats_dict = {
                    "total": len(jobs),
                    "sent": sent,
                    "failed": failed,
                    "pending": pending,
                }
                await self._campaign_repo.update_progress(
                    campaign.id, status="dispatching", stats=stats_dict
                )

                if index < len(jobs) - 1 and not cancel_event.is_set():
                    await self._pacer.wait_next(cancel_event)

            final_status = (
                "cancelled"
                if cancel_event.is_set()
                else ("partial_failure" if failed > 0 or pending > 0 else "completed")
            )
            final_stats = {"total": len(jobs), "sent": sent, "failed": failed, "pending": pending}
            await self._campaign_repo.update_progress(
                campaign.id, status=final_status, stats=final_stats, completed=True
            )
            await self._sse_bus.publish(
                campaign.id,
                {"event": "campaign_completed", "status": final_status, "stats": final_stats},
            )
        finally:
            unused_quota = failed + pending
            if unused_quota > 0:
                await self._quota_repo.release_today(
                    campaign.user_id, quota_date_utc, unused_quota
                )
            # Zero-storage PDF guarantee: purge attachment bytes from RAM immediately.
            self._attachment_registry.purge(campaign.id)
            await self._sse_bus.close(campaign.id)
            self._active_tasks.pop(campaign.id, None)
            self._cancel_events.pop(campaign.id, None)

    async def _send_with_retry(
        self,
        account: SenderAccount,
        job: EmailJob,
        attachments: list[AttachmentPayload],
    ) -> SendResult:
        for attempt in range(3):
            try:
                return await self._email_provider.send_message(
                    account,
                    to_email=str(job.recipient_email),
                    to_name=job.recipient_name,
                    subject=job.resolved_subject,
                    body_html=job.resolved_body_html,
                    body_text=job.resolved_body_text,
                    attachments=attachments,
                )
            except (
                ProviderRateLimitError,
                httpx.TimeoutException,
                httpx.ConnectError,
                httpx.RemoteProtocolError,
            ) as exc:
                if attempt == 2:
                    if isinstance(exc, ProviderRateLimitError):
                        raise
                    raise ProviderRateLimitError(
                        f"Transient network error after retries: {exc}"
                    ) from exc
                await asyncio.sleep(2.0 * (attempt + 1))
        raise ProviderRateLimitError("Exceeded retry attempts.")
