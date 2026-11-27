import * as React from 'react'
import { CheckCircle2, Loader2, RotateCcw, Square, XCircle } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { campaignsApi } from '@/lib/api'
import type { Campaign, CampaignStats, EmailJobStatus } from '@/types/api'

export interface LiveJobRow {
  email: string
  status: EmailJobStatus
  messageId?: string
  error?: string
}

interface DispatchMonitorDialogProps {
  campaign: Campaign | null
  initialEmails: string[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onCompleted: () => void
  onRetryFailed: (failedEmails: string[]) => void
}

export function DispatchMonitorDialog({
  campaign,
  initialEmails,
  open,
  onOpenChange,
  onCompleted,
  onRetryFailed,
}: DispatchMonitorDialogProps) {
  const [status, setStatus] = React.useState(campaign?.status ?? 'dispatching')
  const [stats, setStats] = React.useState<CampaignStats>(
    campaign?.stats ?? {
      total: initialEmails.length,
      sent: 0,
      failed: 0,
      pending: initialEmails.length,
    },
  )
  const [rows, setRows] = React.useState<Record<string, LiveJobRow>>(() => {
    const initial: Record<string, LiveJobRow> = {}
    for (const email of initialEmails) {
      initial[email.toLowerCase()] = { email, status: 'pending' }
    }
    return initial
  })

  React.useEffect(() => {
    if (!open || !campaign) return

    const source = new EventSource(campaignsApi.eventsUrl(campaign.id), {
      withCredentials: true,
    })

    const handleStarted = (ev: MessageEvent<string>) => {
      const data = JSON.parse(ev.data) as { email: string }
      const key = data.email.toLowerCase()
      setRows((prev) => ({
        ...prev,
        [key]: { email: data.email, status: 'sending' },
      }))
    }

    const handleSent = (ev: MessageEvent<string>) => {
      const data = JSON.parse(ev.data) as {
        email: string
        message_id?: string
        stats?: CampaignStats
      }
      const key = data.email.toLowerCase()
      setRows((prev) => ({
        ...prev,
        [key]: { email: data.email, status: 'sent', messageId: data.message_id },
      }))
      if (data.stats) setStats(data.stats)
    }

    const handleFailed = (ev: MessageEvent<string>) => {
      const data = JSON.parse(ev.data) as {
        email: string
        error?: string
        stats?: CampaignStats
      }
      const key = data.email.toLowerCase()
      setRows((prev) => ({
        ...prev,
        [key]: { email: data.email, status: 'failed', error: data.error },
      }))
      if (data.stats) setStats(data.stats)
    }

    const handleCompleted = (ev: MessageEvent<string>) => {
      const data = JSON.parse(ev.data) as { status: Campaign['status']; stats?: CampaignStats }
      setStatus(data.status)
      if (data.stats) setStats(data.stats)
      source.close()
      onCompleted()
    }

    source.addEventListener('job_started', handleStarted as EventListener)
    source.addEventListener('job_sent', handleSent as EventListener)
    source.addEventListener('job_failed', handleFailed as EventListener)
    source.addEventListener('campaign_completed', handleCompleted as EventListener)

    source.onerror = () => {
      source.close()
      void campaignsApi
        .detail(campaign.id)
        .then((detail) => {
          setStatus(detail.campaign.status)
          setStats(detail.campaign.stats)
          const mapped: Record<string, LiveJobRow> = {}
          for (const job of detail.jobs) {
            mapped[job.recipient_email.toLowerCase()] = {
              email: job.recipient_email,
              status: job.status,
              messageId: job.gmail_message_id ?? undefined,
              error: job.error_message ?? undefined,
            }
          }
          setRows(mapped)
          if (detail.campaign.status !== 'dispatching') {
            onCompleted()
          }
        })
        .catch(() => undefined)
    }

    return () => {
      source.close()
    }
  }, [open, campaign, onCompleted])

  if (!campaign) return null

  const completedCount = stats.sent + stats.failed
  const percent = stats.total > 0 ? Math.round((completedCount / stats.total) * 100) : 0
  const failedEmails = Object.values(rows)
    .filter((r) => r.status === 'failed')
    .map((r) => r.email)
  const isRunning = status === 'dispatching'

  const handleCancel = async () => {
    try {
      await campaignsApi.cancel(campaign.id)
      toast.info('Cancellation requested...')
    } catch {
      toast.error('Failed to cancel campaign.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-2 pr-6">
            <span className="truncate">{campaign.title}</span>
            <Badge
              variant={
                status === 'completed'
                  ? 'success'
                  : status === 'partial_failure'
                    ? 'warning'
                    : status === 'cancelled'
                      ? 'destructive'
                      : 'secondary'
              }
            >
              {status.replace('_', ' ')}
            </Badge>
          </DialogTitle>
          <DialogDescription>
            Live Gmail API dispatch progress. In-memory attachments are automatically purged once
            the batch finishes.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium">
              <span>
                {completedCount} of {stats.total} processed
              </span>
              <span>
                {stats.sent} sent · {stats.failed} failed
              </span>
            </div>
            <Progress value={percent} className="h-2" />
          </div>

          <ScrollArea className="h-64 rounded-lg border p-2">
            <div className="space-y-2">
              {Object.values(rows).map((row) => (
                <div
                  key={row.email}
                  className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{row.email}</p>
                    {row.error && <p className="truncate text-destructive">{row.error}</p>}
                    {row.messageId && (
                      <p className="truncate text-[11px] text-muted-foreground">
                        Gmail ID: {row.messageId}
                      </p>
                    )}
                  </div>

                  {row.status === 'sent' && (
                    <Badge variant="success">
                      <CheckCircle2 className="h-3 w-3" />
                      Sent
                    </Badge>
                  )}
                  {row.status === 'sending' && (
                    <Badge variant="secondary">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Sending
                    </Badge>
                  )}
                  {row.status === 'failed' && (
                    <Badge variant="destructive">
                      <XCircle className="h-3 w-3" />
                      Failed
                    </Badge>
                  )}
                  {row.status === 'pending' && <Badge variant="outline">Pending</Badge>}
                </div>
              ))}
            </div>
          </ScrollArea>
        </div>

        <DialogFooter className="gap-2">
          {isRunning ? (
            <Button type="button" variant="destructive" onClick={() => void handleCancel()}>
              <Square className="h-3.5 w-3.5" />
              Stop Batch
            </Button>
          ) : (
            <>
              {failedEmails.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    onRetryFailed(failedEmails)
                    onOpenChange(false)
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Retry Failed ({failedEmails.length})
                </Button>
              )}
              <Button type="button" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
