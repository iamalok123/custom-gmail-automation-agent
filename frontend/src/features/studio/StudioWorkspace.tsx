import * as React from 'react'
import { AlertCircle, Eye, Loader2, Send } from 'lucide-react'
import { toast } from 'sonner'

import { useAuth } from '@/app/AuthContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { AttachmentDropzone } from '@/features/attachments/AttachmentDropzone'
import { ComposerPanel } from '@/features/composer/ComposerPanel'
import { PacingSettingsCard } from '@/features/composer/PacingSettingsCard'
import { DispatchMonitorDialog } from '@/features/dispatch/DispatchMonitorDialog'
import { PreviewDrawer } from '@/features/preview/PreviewDrawer'
import { RecipientsPanel } from '@/features/recipients/RecipientsPanel'
import { useStudioState } from '@/features/studio/useStudioState'
import { ApiError, campaignsApi } from '@/lib/api'
import type { Campaign } from '@/types/api'

export function StudioWorkspace() {
  const studio = useStudioState()
  const { refreshUser } = useAuth()
  const [previewOpen, setPreviewOpen] = React.useState(false)
  const [dispatching, setDispatching] = React.useState(false)
  const [activeCampaign, setActiveCampaign] = React.useState<Campaign | null>(null)
  const [monitorOpen, setMonitorOpen] = React.useState(false)
  const [dispatchedEmails, setDispatchedEmails] = React.useState<string[]>([])

  const extraVariables = Array.from(
    new Set(studio.recipients.flatMap((r) => Object.keys(r.variables))),
  )

  const canProceed = studio.recipients.length > 0 && studio.issueCount === 0 && !dispatching

  const handleDispatch = async () => {
    if (!canProceed) return
    setDispatching(true)
    try {
      const targetEmails = studio.recipients.map((r) => r.recipient_email)
      const campaign = await campaignsApi.dispatch({
        title: studio.campaignTitle,
        items: studio.recipients.map(({ id: _id, ...rest }) => rest),
        template_subject: studio.templateSubject,
        template_body_html: studio.templateBodyHtml,
        template_body_text: studio.templateBodyText,
        pacing: studio.pacing,
        attachment_manifest: studio.attachments.map((a) => ({
          filename: a.file.name,
          scope: a.scope,
          target_key: a.target_key,
        })),
        files: studio.attachments.map((a) => a.file),
      })
      setDispatchedEmails(targetEmails)
      setActiveCampaign(campaign)
      setMonitorOpen(true)
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to start email dispatch.'
      toast.error(msg)
    } finally {
      setDispatching(false)
    }
  }

  const handleRetryFailed = (failedEmails: string[]) => {
    const failedSet = new Set(failedEmails.map((e) => e.toLowerCase()))
    const failedRows = studio.recipients.filter((r) =>
      failedSet.has(r.recipient_email.toLowerCase()),
    )
    if (failedRows.length > 0) {
      studio.setRecipients(failedRows)
      toast.info(
        `Loaded ${failedRows.length} failed recipient(s) back into the Studio for retry.`,
      )
    }
  }

  return (
    <div className="space-y-6 pb-16">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <ComposerPanel
            campaignTitle={studio.campaignTitle}
            onCampaignTitleChange={studio.setCampaignTitle}
            mode={studio.mode}
            onModeChange={studio.setMode}
            templateSubject={studio.templateSubject}
            onTemplateSubjectChange={studio.setTemplateSubject}
            templateBodyHtml={studio.templateBodyHtml}
            onTemplateBodyHtmlChange={studio.setTemplateBodyHtml}
            extraVariables={extraVariables}
          />
          <AttachmentDropzone
            attachments={studio.attachments}
            totalBytes={studio.totalAttachmentBytes}
            uniqueGroups={studio.uniqueGroups}
            recipients={studio.recipients}
            onAddFiles={studio.addAttachments}
            onUpdateScope={studio.updateAttachmentScope}
            onRemove={studio.removeAttachment}
          />
          <PacingSettingsCard pacing={studio.pacing} onChange={studio.setPacing} />
        </div>

        <div className="lg:col-span-7">
          <RecipientsPanel
            rows={studio.recipients}
            rowIssues={studio.rowIssues}
            uniqueGroups={studio.uniqueGroups}
            onAddRow={studio.addEmptyRow}
            onUpdateRow={studio.updateRow}
            onRemoveRow={studio.removeRow}
            onImportRows={studio.importRows}
          />
        </div>
      </div>

      {/* Pre-Flight Summary Action Bar */}
      <div className="sticky bottom-4 z-30 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-background/95 p-4 shadow-lg backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="secondary">{studio.recipients.length} recipient(s)</Badge>
          <Badge variant="outline">{studio.uniqueGroups.length} group(s)</Badge>
          <Badge variant="outline">{studio.attachments.length} file(s) in RAM</Badge>
          {studio.issueCount > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
              <AlertCircle className="h-3.5 w-3.5" />
              {studio.issueCount} row(s) need attention
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!canProceed}
            onClick={() => setPreviewOpen(true)}
          >
            <Eye className="h-4 w-4" />
            Preview Emails
          </Button>
          <Button
            type="button"
            disabled={!canProceed}
            onClick={() => void handleDispatch()}
          >
            {dispatching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {dispatching ? 'Starting...' : `Send Batch (${studio.recipients.length})`}
          </Button>
        </div>
      </div>

      <PreviewDrawer
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        recipients={studio.recipients}
        templateSubject={studio.templateSubject}
        templateBodyHtml={studio.templateBodyHtml}
        templateBodyText={studio.templateBodyText}
        attachments={studio.attachments}
        onConfirmSend={() => void handleDispatch()}
      />

      <DispatchMonitorDialog
        key={activeCampaign?.id ?? 'none'}
        campaign={activeCampaign}
        initialEmails={dispatchedEmails}
        open={monitorOpen}
        onOpenChange={setMonitorOpen}
        onCompleted={() => void refreshUser()}
        onRetryFailed={handleRetryFailed}
      />
    </div>
  )
}
