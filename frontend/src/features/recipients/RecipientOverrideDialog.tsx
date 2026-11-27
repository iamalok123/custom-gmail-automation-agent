import * as React from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { StudioRecipientRow } from '@/lib/studioHelpers'

interface RecipientOverrideDialogProps {
  row: StudioRecipientRow | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (id: string, patch: Partial<StudioRecipientRow>) => void
}

export function RecipientOverrideDialog({
  row,
  open,
  onOpenChange,
  onSave,
}: RecipientOverrideDialogProps) {
  const [subject, setSubject] = React.useState(row?.subject ?? '')
  const [bodyText, setBodyText] = React.useState(row?.body_text ?? '')
  const [varsText, setVarsText] = React.useState(() => {
    if (!row) return ''
    return Object.entries(row.variables)
      .filter(([k]) => k !== 'name')
      .map(([k, v]) => `${k}=${v}`)
      .join('\n')
  })

  if (!row) return null

  const handleSave = () => {
    const variables: Record<string, string> = {}
    if (row.recipient_name.trim()) {
      variables.name = row.recipient_name.trim()
    }
    for (const line of varsText.split('\n')) {
      const idx = line.indexOf('=')
      if (idx > 0) {
        const key = line.slice(0, idx).trim()
        const val = line.slice(idx + 1).trim()
        if (key && val) variables[key] = val
      }
    }

    const trimmedBody = bodyText.trim()
    onSave(row.id, {
      subject: subject.trim(),
      body_text: trimmedBody,
      body_html: trimmedBody ? `<p>${trimmedBody.replace(/\n/g, '<br>')}</p>` : '',
      variables,
    })
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Customize Email for {row.recipient_name || row.recipient_email}</DialogTitle>
          <DialogDescription>
            Override the subject, body, or custom <code>{'{{variables}}'}</code> for this recipient
            only. Leave subject/body blank to inherit the shared template.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="override-subject">Custom Subject Override (optional)</Label>
            <Input
              id="override-subject"
              placeholder="Leave blank to use shared subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="override-body">Custom Body Override (optional)</Label>
            <Textarea
              id="override-body"
              rows={5}
              placeholder="Leave blank to use shared body"
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="override-vars">Custom Variables (one per line: key=value)</Label>
            <Textarea
              id="override-vars"
              rows={3}
              className="font-mono text-xs"
              placeholder={'company=Acme Corp\nrole=Engineering Lead'}
              value={varsText}
              onChange={(e) => setVarsText(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={handleSave}>
            Save Customizations
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
