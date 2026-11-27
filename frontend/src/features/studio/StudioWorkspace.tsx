import * as React from 'react'
import { AlertCircle, Clock, Eye, Loader2, Send } from 'lucide-react'
import { toast } from 'sonner'

import { useAuth } from '@/app/AuthContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AttachmentDropzone } from '@/features/attachments/AttachmentDropzone'
import { ComposerPanel } from '@/features/composer/ComposerPanel'
import { DispatchMonitorDialog } from '@/features/dispatch/DispatchMonitorDialog'
import { PreviewDrawer } from '@/features/preview/PreviewDrawer'
import { RecipientsPanel } from '@/features/recipients/RecipientsPanel'
import { type AuthoringMode, useStudioState } from '@/features/studio/useStudioState'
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
    <div className="space-y-4">
      {/* Unified Studio Control Header */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3.5 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <Input
            id="campaign-title"
            aria-label="Batch Title"
            placeholder="Batch Title (e.g. Q4 Company Outreach)"
            value={studio.campaignTitle}
            onChange={(e) => studio.setCampaignTitle(e.target.value)}
            className="h-9 w-full font-medium sm:w-64"
          />

          <Tabs
            value={studio.mode}
            onValueChange={(v) => studio.setMode(v as AuthoringMode)}
          >
            <TabsList className="h-9">
              <TabsTrigger value="template" className="text-xs">
                Shared Template + {'{{name}}'}
              </TabsTrigger>
              <TabsTrigger value="custom_bulk" className="text-xs">
                Custom Per-Recipient
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="hidden items-center gap-1.5 xl:flex">
            <Badge variant="secondary">{studio.recipients.length} recipient(s)</Badge>
            <Badge variant="outline">{studio.attachments.length} file(s) in RAM</Badge>
            <Badge variant="outline" className="gap-1 text-muted-foreground">
              <Clock className="h-3 w-3" />
              6s interval
            </Badge>
            {studio.issueCount > 0 && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
                <AlertCircle className="h-3.5 w-3.5" />
                {studio.issueCount} need attention
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canProceed}
            onClick={() => setPreviewOpen(true)}
          >
            <Eye className="h-4 w-4" />
            Preview Emails
          </Button>
          <Button
            type="button"
            size="sm"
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

      {/* Balanced 50/50 Symmetrical Two-Column Workspace */}
      <div className="grid items-stretch gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-6">
          <ComposerPanel
            mode={studio.mode}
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
        </div>

        <div className="lg:col-span-6">
          <RecipientsPanel
            rows={studio.recipients}
            rowIssues={studio.rowIssues}
            uniqueGroups={studio.uniqueGroups}
            onAddRecipient={studio.addRecipient}
            onUpdateRow={studio.updateRow}
            onRemoveRow={studio.removeRow}
            onClearRows={studio.clearRows}
            onImportRows={studio.importRows}
          />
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
