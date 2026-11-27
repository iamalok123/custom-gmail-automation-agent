import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import { CampaignHistoryView } from '@/features/history/CampaignHistoryView'
import { StudioWorkspace } from '@/features/studio/StudioWorkspace'

vi.mock('@/app/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'user-1',
      email: 'owner@company.com',
      name: 'Owner',
      avatar_url: null,
      gmail_connected: true,
      gmail_status: 'active',
      daily_sent: 2,
      daily_limit: 50,
    },
    loading: false,
    error: null,
    refreshUser: vi.fn(async () => undefined),
    logout: vi.fn(async () => undefined),
  }),
}))

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function sseResponse(events: Array<{ event: string; data: unknown }>): Response {
  const encoder = new TextEncoder()
  const payload = events
    .map((e) => `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`)
    .join('')
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(payload))
      controller.close()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

describe('Phase 5 Preview, SSE Dispatch, and History', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('opens PreviewDrawer, sanitizes HTML, steps through recipients, and shows PDF badge', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse([
        {
          recipient_email: 'alice@companya.com',
          recipient_name: 'Alice',
          group_tag: 'Company A',
          resolved_subject: 'Hello Alice',
          resolved_body_html: '<p>Hi Alice</p><script>alert("xss")</script>',
          resolved_body_text: 'Hi Alice',
          missing_variables: [],
          attachment_names: ['proposal.pdf'],
        },
        {
          recipient_email: 'bob@companyb.com',
          recipient_name: 'Bob',
          group_tag: 'Company B',
          resolved_subject: 'Custom Subject for Bob',
          resolved_body_html: '<p>Custom body for Bob</p>',
          resolved_body_text: 'Custom body for Bob',
          missing_variables: [],
          attachment_names: ['proposal.pdf'],
        },
      ]),
    )

    render(
      <TooltipProvider>
        <StudioWorkspace />
      </TooltipProvider>,
    )

    fireEvent.change(screen.getByLabelText('New recipient name'), { target: { value: 'Alice' } })
    fireEvent.change(screen.getByLabelText('New recipient email'), {
      target: { value: 'alice@companya.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }))

    const fileInput = screen.getByLabelText(/attach pdf or document files/i)
    fireEvent.change(fileInput, {
      target: {
        files: [
          new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'proposal.pdf', {
            type: 'application/pdf',
          }),
        ],
      },
    })
    expect(await screen.findByText('proposal.pdf')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /preview emails/i }))

    expect(await screen.findByText('Hello Alice')).toBeInTheDocument()
    expect(screen.getByText('Recipient 1 of 2')).toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('<script>')
    expect(screen.getAllByText('proposal.pdf').length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole('button', { name: /next/i }))
    expect(screen.getByText('Custom Subject for Bob')).toBeInTheDocument()
    expect(screen.getByText('Recipient 2 of 2')).toBeInTheDocument()
  })

  it('dispatches campaign via FormData, streams SSE updates over fetch, and enables Retry Failed', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse(
          {
            id: 'camp-99',
            user_id: 'user-1',
            sender_account_id: 'acc-1',
            title: 'Outreach Batch',
            status: 'dispatching',
            send_delay_sec: 6,
            attachment_audit: [],
            stats: { total: 2, sent: 0, failed: 0, pending: 2 },
            created_at: new Date().toISOString(),
            completed_at: null,
          },
          202,
        ),
      )
      .mockResolvedValueOnce(
        sseResponse([
          {
            event: 'job_sent',
            data: {
              email: 'alice@a.com',
              message_id: 'gmail-1',
              stats: { total: 2, sent: 1, failed: 0, pending: 1 },
            },
          },
          {
            event: 'job_failed',
            data: {
              email: 'bob@b.com',
              error: 'Rate limit exceeded',
              stats: { total: 2, sent: 1, failed: 1, pending: 0 },
            },
          },
          {
            event: 'campaign_completed',
            data: {
              status: 'partial_failure',
              stats: { total: 2, sent: 1, failed: 1, pending: 0 },
            },
          },
        ]),
      )

    render(
      <TooltipProvider>
        <StudioWorkspace />
      </TooltipProvider>,
    )

    fireEvent.change(screen.getByLabelText('New recipient name'), { target: { value: 'Alice' } })
    fireEvent.change(screen.getByLabelText('New recipient email'), {
      target: { value: 'alice@a.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }))

    fireEvent.change(screen.getByLabelText('New recipient name'), { target: { value: 'Bob' } })
    fireEvent.change(screen.getByLabelText('New recipient email'), {
      target: { value: 'bob@b.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }))

    fireEvent.click(screen.getByRole('button', { name: /send batch \(2\)/i }))

    expect(await screen.findByText('Gmail ID: gmail-1')).toBeInTheDocument()
    expect(screen.getByText('Rate limit exceeded')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry failed \(1\)/i })).toBeInTheDocument()
  })

  it('loads CampaignHistoryView and opens per-recipient delivery logs', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 'camp-1',
            user_id: 'user-1',
            sender_account_id: 'acc-1',
            title: 'Company A Outreach',
            status: 'completed',
            send_delay_sec: 6,
            attachment_audit: [
              {
                filename: 'deck.pdf',
                mime_type: 'application/pdf',
                size_bytes: 2048,
                scope: 'global',
                target_key: null,
              },
            ],
            stats: { total: 1, sent: 1, failed: 0, pending: 0 },
            created_at: '2026-11-27T10:00:00Z',
            completed_at: '2026-11-27T10:01:00Z',
          },
        ]),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          campaign: {
            id: 'camp-1',
            user_id: 'user-1',
            sender_account_id: 'acc-1',
            title: 'Company A Outreach',
            status: 'completed',
            send_delay_sec: 6,
            attachment_audit: [],
            stats: { total: 1, sent: 1, failed: 0, pending: 0 },
            created_at: '2026-11-27T10:00:00Z',
            completed_at: '2026-11-27T10:01:00Z',
          },
          jobs: [
            {
              id: 'job-1',
              campaign_id: 'camp-1',
              user_id: 'user-1',
              recipient_email: 'alice@companya.com',
              recipient_name: 'Alice',
              recipient_domain: 'companya.com',
              group_tag: 'Company A',
              resolved_subject: 'Hello Alice',
              resolved_body_html: '<p>Hi</p>',
              resolved_body_text: 'Hi',
              attachment_names: ['deck.pdf'],
              status: 'sent',
              gmail_message_id: 'msg-xyz-123',
              gmail_thread_id: 'thr-1',
              error_code: null,
              error_message: null,
              attempts: 1,
              sent_at: '2026-11-27T10:00:30Z',
            },
          ],
        }),
      )

    render(<CampaignHistoryView />)

    expect(await screen.findByText('Company A Outreach')).toBeInTheDocument()
    expect(screen.getByText(/deck\.pdf/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /view logs/i }))

    expect(await screen.findByText('msg-xyz-123')).toBeInTheDocument()
    expect(screen.getByText('alice@companya.com')).toBeInTheDocument()
  })
})
