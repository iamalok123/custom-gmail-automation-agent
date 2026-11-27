import { AlertCircle, Eye, Send } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { AttachmentDropzone } from '@/features/attachments/AttachmentDropzone'
import { ComposerPanel } from '@/features/composer/ComposerPanel'
import { PacingSettingsCard } from '@/features/composer/PacingSettingsCard'
import { RecipientsPanel } from '@/features/recipients/RecipientsPanel'
import { useStudioState } from '@/features/studio/useStudioState'

export function StudioWorkspace() {
  const studio = useStudioState()

  const extraVariables = Array.from(
    new Set(studio.recipients.flatMap((r) => Object.keys(r.variables))),
  )

  const canProceed = studio.recipients.length > 0 && studio.issueCount === 0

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
            onClick={() => toast.info('Live Preview Drawer will be enabled in Phase 5.')}
          >
            <Eye className="h-4 w-4" />
            Preview Emails
          </Button>
          <Button
            type="button"
            disabled={!canProceed}
            onClick={() => toast.info('Live SSE Dispatch will be enabled in Phase 5.')}
          >
            <Send className="h-4 w-4" />
            Send Batch ({studio.recipients.length})
          </Button>
        </div>
      </div>
    </div>
  )
}
