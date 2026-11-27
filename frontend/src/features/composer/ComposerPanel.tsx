import * as React from 'react'
import { Sparkles } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RichEmailEditor } from '@/features/composer/RichEmailEditor'
import { SavedTemplatesSheet } from '@/features/composer/SavedTemplatesSheet'
import { VariablePickerButton } from '@/features/composer/VariablePickerButton'
import type { AuthoringMode } from '@/features/studio/useStudioState'
import { extractVariables } from '@/lib/studioHelpers'

interface ComposerPanelProps {
  mode: AuthoringMode
  templateSubject: string
  onTemplateSubjectChange: (val: string) => void
  templateBodyHtml: string
  onTemplateBodyHtmlChange: (val: string) => void
  extraVariables: string[]
}

export function ComposerPanel({
  mode,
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
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Sparkles className="h-4 w-4 text-primary" />
            1. Compose Message
          </CardTitle>
          <CardDescription className="text-xs">
            {mode === 'template'
              ? 'Shared Subject & Body with {{name}} personalized automatically per recipient.'
              : 'Fallback template for recipients without custom row overrides.'}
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

      <CardContent className="space-y-3.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="template-subject" className="text-xs font-medium">
              Subject Line
            </Label>
            <VariablePickerButton
              label="Insert Variable"
              extraVariables={extraVariables}
              onSelect={(token) => onTemplateSubjectChange(`${templateSubject} ${token}`.trim())}
            />
          </div>
          <Input
            id="template-subject"
            placeholder="e.g. Quick introduction, {{name}}"
            value={templateSubject}
            onChange={(e) => onTemplateSubjectChange(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Email Body</Label>
          <RichEmailEditor
            value={templateBodyHtml}
            onChange={onTemplateBodyHtmlChange}
            extraVariables={extraVariables}
          />
        </div>

        {detectedVars.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>Placeholders:</span>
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
