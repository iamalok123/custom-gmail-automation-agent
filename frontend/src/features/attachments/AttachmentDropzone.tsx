import { useDropzone } from 'react-dropzone'
import { FileText, Paperclip, ShieldCheck, Trash2, UploadCloud } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  formatBytes,
  MAX_TOTAL_ATTACHMENTS_BYTES,
  type StudioAttachmentItem,
  type StudioRecipientRow,
} from '@/lib/studioHelpers'
import { cn } from '@/lib/utils'
import type { AttachmentScope } from '@/types/api'

interface AttachmentDropzoneProps {
  attachments: StudioAttachmentItem[]
  totalBytes: number
  uniqueGroups: string[]
  recipients: StudioRecipientRow[]
  onAddFiles: (files: File[]) => string[]
  onUpdateScope: (id: string, scope: AttachmentScope, targetKey: string | null) => void
  onRemove: (id: string) => void
}

export function AttachmentDropzone({
  attachments,
  totalBytes,
  uniqueGroups,
  recipients,
  onAddFiles,
  onUpdateScope,
  onRemove,
}: AttachmentDropzoneProps) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: {
      'application/pdf': ['.pdf'],
      'text/plain': ['.txt'],
      'text/csv': ['.csv'],
      'image/png': ['.png'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
    },
    onDrop: (acceptedFiles) => {
      const errors = onAddFiles(acceptedFiles)
      for (const err of errors) {
        toast.error(err)
      }
    },
  })

  const percent = Math.min(100, Math.round((totalBytes / MAX_TOTAL_ATTACHMENTS_BYTES) * 100))

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Paperclip className="h-4 w-4 text-primary" />
            Attachments (PDF &amp; Docs)
          </CardTitle>
          <Badge variant="success" className="text-[11px]">
            <ShieldCheck className="h-3 w-3" />
            RAM Only · Never Saved
          </Badge>
        </div>
        <CardDescription>
          Attach PDFs globally, per company/group, or to a specific recipient. Sent directly in
          memory without disk or DB storage.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div
          {...getRootProps()}
          className={cn(
            'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-5 text-center transition-colors',
            isDragActive
              ? 'border-primary bg-primary/5'
              : 'border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/40',
          )}
        >
          <input {...getInputProps()} aria-label="Attach PDF or document files" />
          <UploadCloud className="h-7 w-7 text-muted-foreground" />
          <div className="space-y-0.5">
            <p className="text-sm font-medium">
              {isDragActive ? 'Drop files here...' : 'Drag & drop PDFs here, or click to browse'}
            </p>
            <p className="text-xs text-muted-foreground">
              Max 15 MB per file · 18 MB total per email (PDF, DOCX, CSV, TXT, PNG, JPG)
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Attachment Memory Budget</span>
            <span>{formatBytes(totalBytes)} / 18 MB</span>
          </div>
          <Progress value={percent} className="h-1.5" />
        </div>

        {attachments.length > 0 && (
          <div className="space-y-2">
            {attachments.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileText className="h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">{item.file.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatBytes(item.file.size)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Select
                    value={item.scope}
                    onValueChange={(nextScope) => {
                      const scope = nextScope as AttachmentScope
                      const defaultTarget =
                        scope === 'group'
                          ? (uniqueGroups[0] ?? 'default')
                          : scope === 'recipient'
                            ? (recipients.find((r) => r.recipient_email)?.recipient_email ?? '')
                            : null
                      onUpdateScope(item.id, scope, defaultTarget)
                    }}
                  >
                    <SelectTrigger className="h-8 w-28 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="global">All (Global)</SelectItem>
                      <SelectItem value="group">Group Tag</SelectItem>
                      <SelectItem value="recipient">One Email</SelectItem>
                    </SelectContent>
                  </Select>

                  {item.scope === 'group' && (
                    <Select
                      value={item.target_key ?? ''}
                      onValueChange={(val) => onUpdateScope(item.id, 'group', val)}
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue placeholder="Pick group" />
                      </SelectTrigger>
                      <SelectContent>
                        {uniqueGroups.map((g) => (
                          <SelectItem key={g} value={g}>
                            {g}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                  {item.scope === 'recipient' && (
                    <Select
                      value={item.target_key ?? ''}
                      onValueChange={(val) => onUpdateScope(item.id, 'recipient', val)}
                    >
                      <SelectTrigger className="h-8 w-40 text-xs">
                        <SelectValue placeholder="Pick email" />
                      </SelectTrigger>
                      <SelectContent>
                        {recipients
                          .filter((r) => r.recipient_email.trim())
                          .map((r) => (
                            <SelectItem key={r.id} value={r.recipient_email}>
                              {r.recipient_email}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    onClick={() => onRemove(item.id)}
                    aria-label={`Remove ${item.file.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
