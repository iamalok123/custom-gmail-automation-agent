import * as React from 'react'
import { FileText, History, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { campaignsApi } from '@/lib/api'
import { formatBytes } from '@/lib/studioHelpers'
import type { Campaign, CampaignDetail, EmailJobStatus } from '@/types/api'

function statusBadgeVariant(status: Campaign['status']) {
  if (status === 'completed') return 'success' as const
  if (status === 'partial_failure') return 'warning' as const
  if (status === 'cancelled') return 'destructive' as const
  return 'secondary' as const
}

export function CampaignHistoryView() {
  const [campaigns, setCampaigns] = React.useState<Campaign[]>([])
  const [loading, setLoading] = React.useState(true)
  const [selectedDetail, setSelectedDetail] = React.useState<CampaignDetail | null>(null)
  const [detailOpen, setDetailOpen] = React.useState(false)
  const [jobFilter, setJobFilter] = React.useState<'all' | EmailJobStatus>('all')

  const refresh = React.useCallback(async () => {
    setLoading(true)
    try {
      const list = await campaignsApi.list()
      setCampaigns(list)
    } catch {
      toast.error('Failed to load campaign history.')
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    let cancelled = false
    void campaignsApi
      .list()
      .then((list) => {
        if (!cancelled) setCampaigns(list)
      })
      .catch(() => {
        if (!cancelled) toast.error('Failed to load campaign history.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const openCampaign = async (id: string) => {
    try {
      const detail = await campaignsApi.detail(id)
      setSelectedDetail(detail)
      setJobFilter('all')
      setDetailOpen(true)
    } catch {
      toast.error('Unable to load campaign delivery logs.')
    }
  }

  const filteredJobs = React.useMemo(() => {
    if (!selectedDetail) return []
    if (jobFilter === 'all') return selectedDetail.jobs
    return selectedDetail.jobs.filter((j) => j.status === jobFilter)
  }, [selectedDetail, jobFilter])

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-lg">
              <History className="h-4 w-4 text-primary" />
              Campaign History
            </CardTitle>
            <CardDescription>
              Delivery audit logs and Gmail Message IDs. Attachment entries record metadata only (no
              PDFs stored).
            </CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void refresh()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </CardHeader>

        <CardContent>
          {loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Loading campaigns...
            </p>
          ) : campaigns.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No campaigns sent yet. Compose your first batch in the Studio tab.
            </p>
          ) : (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Batch Title</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Progress</TableHead>
                    <TableHead>Attachments (Audit)</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="text-right">Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {campaigns.map((camp) => (
                    <TableRow key={camp.id}>
                      <TableCell className="font-medium">{camp.title}</TableCell>
                      <TableCell>
                        <Badge variant={statusBadgeVariant(camp.status)}>
                          {camp.status.replace('_', ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {camp.stats.sent}/{camp.stats.total} sent
                        {camp.stats.failed > 0 ? ` · ${camp.stats.failed} failed` : ''}
                      </TableCell>
                      <TableCell>
                        {camp.attachment_audit.length === 0 ? (
                          <span className="text-xs text-muted-foreground">None</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {camp.attachment_audit.map((att) => (
                              <Badge key={att.filename} variant="outline" className="text-[11px]">
                                <FileText className="h-3 w-3" />
                                {att.filename} ({formatBytes(att.size_bytes)})
                              </Badge>
                            ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(camp.created_at).toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => void openCampaign(camp.id)}
                        >
                          View Logs
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent className="sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{selectedDetail?.campaign.title ?? 'Campaign Logs'}</SheetTitle>
            <SheetDescription>
              Per-recipient Gmail delivery receipts and status breakdown.
            </SheetDescription>
          </SheetHeader>

          {selectedDetail && (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="secondary">Total: {selectedDetail.campaign.stats.total}</Badge>
                  <Badge variant="success">Sent: {selectedDetail.campaign.stats.sent}</Badge>
                  {selectedDetail.campaign.stats.failed > 0 && (
                    <Badge variant="destructive">
                      Failed: {selectedDetail.campaign.stats.failed}
                    </Badge>
                  )}
                </div>
                <Select
                  value={jobFilter}
                  onValueChange={(v) => setJobFilter(v as typeof jobFilter)}
                >
                  <SelectTrigger className="h-8 w-32 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Jobs</SelectItem>
                    <SelectItem value="sent">Sent</SelectItem>
                    <SelectItem value="failed">Failed</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <ScrollArea className="flex-1 rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Recipient</TableHead>
                      <TableHead>Subject</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Receipt / Error</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredJobs.map((job) => (
                      <TableRow key={job.id}>
                        <TableCell className="text-xs">
                          <p className="font-medium">{job.recipient_name || job.recipient_email}</p>
                          <p className="text-muted-foreground">{job.recipient_email}</p>
                        </TableCell>
                        <TableCell className="max-w-[180px] truncate text-xs">
                          {job.resolved_subject}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              job.status === 'sent'
                                ? 'success'
                                : job.status === 'failed'
                                  ? 'destructive'
                                  : 'secondary'
                            }
                          >
                            {job.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-[180px] truncate text-xs text-muted-foreground">
                          {job.gmail_message_id ?? job.error_message ?? '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}
