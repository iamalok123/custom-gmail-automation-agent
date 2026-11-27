import * as React from 'react'
import { ClipboardPaste, FileSpreadsheet } from 'lucide-react'
import { toast } from 'sonner'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { campaignsApi } from '@/lib/api'
import { createRowId, parseCsvFileLocally, type StudioRecipientRow } from '@/lib/studioHelpers'

interface BulkPasteDialogProps {
  onImport: (rows: StudioRecipientRow[], strategy: 'append' | 'replace') => void
}

export function BulkPasteDialog({ onImport }: BulkPasteDialogProps) {
  const [open, setOpen] = React.useState(false)
  const [rawText, setRawText] = React.useState('')
  const [format, setFormat] = React.useState<'auto' | 'csv' | 'tsv' | 'json' | 'pipe'>('auto')
  const [strategy, setStrategy] = React.useState<'append' | 'replace'>('append')
  const [parsing, setParsing] = React.useState(false)
  const [errors, setErrors] = React.useState<string[]>([])
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)

  const handleParseText = async () => {
    if (!rawText.trim()) {
      toast.error('Paste recipient rows or upload a CSV first.')
      return
    }
    setParsing(true)
    setErrors([])
    try {
      const res = await campaignsApi.parseBulk(rawText, format)
      if (res.errors.length > 0) {
        setErrors(res.errors.map((e) => `Row ${e.row_number}: ${e.error} (${e.raw_preview})`))
      }
      if (res.rows.length > 0) {
        const mapped: StudioRecipientRow[] = res.rows.map((r) => ({
          id: createRowId(),
          recipient_email: r.recipient_email,
          recipient_name: r.recipient_name,
          group_tag: r.group_tag,
          subject: r.subject,
          body_html: r.body_text ? `<p>${r.body_text.replace(/\n/g, '<br>')}</p>` : '',
          body_text: r.body_text,
          variables: r.variables,
        }))
        onImport(mapped, strategy)
        toast.success(`Imported ${mapped.length} recipient${mapped.length === 1 ? '' : 's'}.`)
        if (res.errors.length === 0) {
          setRawText('')
          setOpen(false)
        }
      } else if (res.errors.length === 0) {
        toast.error('No valid recipient rows found.')
      }
    } catch {
      toast.error('Failed to parse pasted text.')
    } finally {
      setParsing(false)
    }
  }

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const result = await parseCsvFileLocally(file)
    if (result.errors.length > 0) {
      setErrors(result.errors)
    }
    if (result.rows.length > 0) {
      onImport(result.rows, strategy)
      toast.success(`Loaded ${result.rows.length} rows from ${file.name}.`)
      if (result.errors.length === 0) {
        setOpen(false)
      }
    } else {
      toast.error('No valid email column found in CSV.')
    }
    e.target.value = ''
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-1.5">
          <ClipboardPaste className="h-3.5 w-3.5" />
          Bulk Paste / CSV
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import Recipients or Custom Emails</DialogTitle>
          <DialogDescription>
            Paste CSV, Excel/Sheets TSV, JSON, or pipe-delimited rows (
            <code>email | name | subject | body | group</code>). Leave subject/body blank to use the
            shared template.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Input Format</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as typeof format)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto-detect</SelectItem>
                  <SelectItem value="csv">CSV</SelectItem>
                  <SelectItem value="tsv">TSV (Excel/Sheets)</SelectItem>
                  <SelectItem value="pipe">Pipe (|)</SelectItem>
                  <SelectItem value="json">JSON</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Import Mode</Label>
              <Select value={strategy} onValueChange={(v) => setStrategy(v as typeof strategy)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="append">Append to batch</SelectItem>
                  <SelectItem value="replace">Replace existing rows</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-end">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => void handleCsvUpload(e)}
              />
              <Button
                type="button"
                variant="secondary"
                className="w-full gap-1.5"
                onClick={() => fileInputRef.current?.click()}
              >
                <FileSpreadsheet className="h-4 w-4" />
                Upload .CSV
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bulk-paste-textarea">Paste Rows</Label>
            <Textarea
              id="bulk-paste-textarea"
              rows={7}
              className="font-mono text-xs"
              placeholder={
                'alice@companya.com | Alice | | | Company A\nbob@companyb.com | Bob | Custom Subject | Custom body for Bob | Company B'
              }
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
            />
          </div>

          {errors.length > 0 && (
            <Alert variant="warning">
              <AlertTitle>{errors.length} row(s) skipped</AlertTitle>
              <AlertDescription className="max-h-24 overflow-y-auto text-xs">
                {errors.map((err) => (
                  <p key={err}>{err}</p>
                ))}
              </AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void handleParseText()} disabled={parsing}>
            {parsing ? 'Parsing...' : 'Import Rows'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
