import * as React from 'react'
import { Sparkles } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { RichEmailEditor } from '@/features/composer/RichEmailEditor'
import { SavedTemplatesSheet } from '@/features/composer/SavedTemplatesSheet'
import { VariablePickerButton } from '@/features/composer/VariablePickerButton'
import type { AuthoringMode } from '@/features/studio/useStudioState'
import { extractVariables } from '@/lib/studioHelpers'

interface ComposerPanelProps {
  campaignTitle: string
  onCampaignTitleChange: (val: string) => void
  mode: AuthoringMode
  onModeChange: (mode: AuthoringMode) => void
  templateSubject: string
  onTemplateSubjectChange: (val: string) => void
  templateBodyHtml: string
  onTemplateBodyHtmlChange: (val: string) => void
  extraVariables: string[]
}

export function ComposerPanel({
  campaignTitle,
  onCampaignTitleChange,
  mode,
  onModeChange,
  templateSubject,
  onTemplateSubjectChange,
  templateBodyHtml,
  onTemplateBodyHtmlChange,
  extraVariables,
}: ComposerPanelProps) {
  const detectedVars = React.useMemo(
    () => extractVariables(`${templateSubject}\n${templateBodyHtml}`),
    [templateSubject, templateBodyHtml],
  )

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-4">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Sparkles className="h-4 w-4 text-primary" />
            Email Composer
          </CardTitle>
          <CardDescription>
            Author a shared <code>{'{{name}}'}</code> template or mix custom per-recipient emails.
          </CardDescription>
        </div>
        <SavedTemplatesSheet
          currentSubject={templateSubject}
          currentBodyHtml={templateBodyHtml}
          onApplyTemplate={(sub, html) => {
            onTemplateSubjectChange(sub)
            onTemplateBodyHtmlChange(html)
          }}
        />
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="campaign-title">Batch Title</Label>
          <Input
            id="campaign-title"
            placeholder="e.g. Q4 Company A & Partners Outreach"
            value={campaignTitle}
            onChange={(e) => onCampaignTitleChange(e.target.value)}
          />
        </div>

        <Tabs value={mode} onValueChange={(v) => onModeChange(v as AuthoringMode)}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="template">Shared Template + {'{{name}}'}</TabsTrigger>
            <TabsTrigger value="custom_bulk">Custom Per-Recipient / Mixed</TabsTrigger>
          </TabsList>

          <TabsContent value="template" className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Every recipient without a custom row override receives this Subject &amp; Body with
              their own <code>{'{{name}}'}</code> substituted.
            </p>
          </TabsContent>

          <TabsContent value="custom_bulk" className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Use <strong>Bulk Paste / CSV</strong> or click <strong>Edit</strong> on any row in the
              Recipients table to give each user a unique Subject &amp; Body. Rows without overrides
              fall back to the template below.
            </p>
          </TabsContent>
        </Tabs>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="template-subject">Subject Line</Label>
            <VariablePickerButton
              label="Insert into Subject"
              extraVariables={extraVariables}
              onSelect={(token) => onTemplateSubjectChange(`${templateSubject} ${token}`.trim())}
            />
          </div>
          <Input
            id="template-subject"
            placeholder="e.g. Introduction for {{name}}"
            value={templateSubject}
            onChange={(e) => onTemplateSubjectChange(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Email Body</Label>
          <RichEmailEditor
            value={templateBodyHtml}
            onChange={onTemplateBodyHtmlChange}
            extraVariables={extraVariables}
          />
        </div>

        {detectedVars.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-muted-foreground">
            <span>Detected placeholders:</span>
            {detectedVars.map((v) => (
              <Badge key={v} variant="secondary" className="font-mono text-[11px]">
                {`{{${v}}}`}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
