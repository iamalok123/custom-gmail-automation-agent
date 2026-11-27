import * as React from 'react'
import { Bookmark, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { templatesApi } from '@/lib/api'
import { stripHtmlToText } from '@/lib/studioHelpers'
import type { EmailTemplate } from '@/types/api'

interface SavedTemplatesSheetProps {
  currentSubject: string
  currentBodyHtml: string
  onApplyTemplate: (subject: string, bodyHtml: string) => void
}

export function SavedTemplatesSheet({
  currentSubject,
  currentBodyHtml,
  onApplyTemplate,
}: SavedTemplatesSheetProps) {
  const [open, setOpen] = React.useState(false)
  const [templates, setTemplates] = React.useState<EmailTemplate[]>([])
  const [loading, setLoading] = React.useState(false)
  const [newName, setNewName] = React.useState('')
  const [saving, setSaving] = React.useState(false)

  const fetchTemplates = React.useCallback(async () => {
    setLoading(true)
    try {
      const list = await templatesApi.list()
      setTemplates(list)
    } catch {
      toast.error('Could not load saved templates.')
    } finally {
      setLoading(false)
    }
  }, [])

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (nextOpen) {
      void fetchTemplates()
    }
  }

  const handleSaveCurrent = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim() || !currentSubject.trim()) {
      toast.error('Provide a template name and subject first.')
      return
    }
    setSaving(true)
    try {
      const created = await templatesApi.create({
        name: newName.trim(),
        subject_template: currentSubject.trim(),
        body_html: currentBodyHtml,
        body_text: stripHtmlToText(currentBodyHtml),
      })
      setTemplates((prev) => [created, ...prev])
      setNewName('')
      toast.success(`Saved template "${created.name}".`)
    } catch {
      toast.error('Failed to save template.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await templatesApi.remove(id)
      setTemplates((prev) => prev.filter((t) => t.id !== id))
      toast.success('Template deleted.')
    } catch {
      toast.error('Failed to delete template.')
    }
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-1.5">
          <Bookmark className="h-3.5 w-3.5" />
          Templates
        </Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Saved Templates</SheetTitle>
          <SheetDescription>
            Save reusable subject and body templates or apply one to your current batch.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={(e) => void handleSaveCurrent(e)} className="flex items-end gap-2 border-b pb-4">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="new-template-name" className="text-xs">
              Save current draft as template
            </Label>
            <Input
              id="new-template-name"
              placeholder="e.g. Company Intro + Deck"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <Button type="submit" size="sm" disabled={saving}>
            <Plus className="h-3.5 w-3.5" />
            Save
          </Button>
        </form>

        <ScrollArea className="flex-1 pr-2">
          {loading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading templates...</p>
          ) : templates.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No saved templates yet.
            </p>
          ) : (
            <div className="space-y-3">
              {templates.map((tpl) => (
                <div key={tpl.id} className="rounded-lg border p-3 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-sm">{tpl.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {tpl.subject_template}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          onApplyTemplate(tpl.subject_template, tpl.body_html)
                          setOpen(false)
                          toast.success(`Loaded "${tpl.name}".`)
                        }}
                      >
                        Use
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive"
                        onClick={() => void handleDelete(tpl.id)}
                        aria-label={`Delete ${tpl.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  {tpl.detected_variables.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {tpl.detected_variables.map((v) => (
                        <Badge key={v} variant="outline" className="text-[10px]">
                          {`{{${v}}}`}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}
