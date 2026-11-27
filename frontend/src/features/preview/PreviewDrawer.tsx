import * as React from 'react'
import DOMPurify from 'dompurify'
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Send,
} from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ApiError, campaignsApi } from '@/lib/api'
import type { StudioAttachmentItem, StudioRecipientRow } from '@/lib/studioHelpers'
import type { RenderedPreviewItem } from '@/types/api'

interface PreviewDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  recipients: StudioRecipientRow[]
  templateSubject: string
  templateBodyHtml: string
  templateBodyText: string
  attachments: StudioAttachmentItem[]
  onConfirmSend: () => void
}

export function PreviewDrawer({
  open,
  onOpenChange,
  recipients,
  templateSubject,
  templateBodyHtml,
  templateBodyText,
  attachments,
  onConfirmSend,
}: PreviewDrawerProps) {
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [previews, setPreviews] = React.useState<RenderedPreviewItem[]>([])
  const [activeIndex, setActiveIndex] = React.useState(0)

  React.useEffect(() => {
    if (!open || recipients.length === 0) return
    let cancelled = false

    const loadPreviews = async () => {
      setLoading(true)
      setError(null)
      setActiveIndex(0)
      try {
        const result = await campaignsApi.preview({
          items: recipients.map(({ id: _id, ...rest }) => rest),
          template_subject: templateSubject,
          template_body_html: templateBodyHtml,
          template_body_text: templateBodyText,
          attachments: attachments.map((a) => ({
            filename: a.file.name,
            scope: a.scope,
            target_key: a.target_key,
          })),
        })
        if (!cancelled) {
          setPreviews(result)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : 'Unable to render email previews.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadPreviews()
    return () => {
      cancelled = true
    }
  }, [open, recipients, templateSubject, templateBodyHtml, templateBodyText, attachments])

  const current = previews[activeIndex]
  const safeHtml = React.useMemo(() => {
    if (!current?.resolved_body_html) return ''
    return DOMPurify.sanitize(current.resolved_body_html)
  }, [current])

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-primary" />
            Pre-Flight Email Preview
          </SheetTitle>
          <SheetDescription>
            Inspect exact personalized subjects, bodies, and matched PDF attachments before
            sending. No PDFs are uploaded during preview.
          </SheetDescription>
        </SheetHeader>

        {loading ? (
          <div className="flex flex-1 items-center justify-center py-12 text-sm text-muted-foreground">
            Rendering {recipients.length} personalized draft(s)...
          </div>
        ) : error ? (
          <Alert variant="destructive">
            <AlertTitle>Preview Failed</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : current ? (
          <div className="flex min-h-0 flex-1 flex-col gap-4">
            <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={activeIndex === 0}
                onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
                Prev
              </Button>
              <span className="text-xs font-medium">
                Recipient {activeIndex + 1} of {previews.length}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={activeIndex >= previews.length - 1}
                onClick={() => setActiveIndex((i) => Math.min(previews.length - 1, i + 1))}
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            {current.missing_variables.length > 0 && (
              <Alert variant="warning">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Missing Placeholder Values</AlertTitle>
                <AlertDescription>
                  Unfilled: {current.missing_variables.map((v) => `{{${v}}}`).join(', ')}
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-2 rounded-lg border p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs text-muted-foreground">To: </span>
                  <span className="font-medium">
                    {current.recipient_name
                      ? `${current.recipient_name} <${current.recipient_email}>`
                      : current.recipient_email}
                  </span>
                </div>
                <Badge variant="outline">{current.group_tag}</Badge>
              </div>
              <Separator />
              <div>
                <span className="text-xs text-muted-foreground">Subject: </span>
                <span className="font-semibold">{current.resolved_subject}</span>
              </div>
              {current.attachment_names.length > 0 && (
                <>
                  <Separator />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Attachments:</span>
                    {current.attachment_names.map((name) => (
                      <Badge key={name} variant="secondary" className="gap-1 text-xs">
                        <FileText className="h-3 w-3" />
                        {name}
                      </Badge>
                    ))}
                  </div>
                </>
              )}
            </div>

            <Tabs defaultValue={safeHtml ? 'html' : 'text'} className="flex min-h-0 flex-1 flex-col">
              <TabsList className="w-fit">
                <TabsTrigger value="html" disabled={!safeHtml}>
                  Rendered HTML
                </TabsTrigger>
                <TabsTrigger value="text">Plain Text Fallback</TabsTrigger>
              </TabsList>

              <TabsContent value="html" className="min-h-0 flex-1">
                <ScrollArea className="h-64 rounded-lg border bg-background p-4">
                  <div
                    className="prose prose-sm max-w-none text-sm dark:prose-invert [&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                    dangerouslySetInnerHTML={{ __html: safeHtml }}
                  />
                </ScrollArea>
              </TabsContent>

              <TabsContent value="text" className="min-h-0 flex-1">
                <ScrollArea className="h-64 rounded-lg border bg-muted/30 p-4">
                  <pre className="whitespace-pre-wrap font-sans text-sm">
                    {current.resolved_body_text}
                  </pre>
                </ScrollArea>
              </TabsContent>
            </Tabs>

            <div className="flex items-center justify-end gap-2 border-t pt-4">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Back to Studio
              </Button>
              <Button
                type="button"
                onClick={() => {
                  onOpenChange(false)
                  onConfirmSend()
                }}
              >
                <Send className="h-4 w-4" />
                Confirm &amp; Send ({previews.length})
              </Button>
            </div>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
