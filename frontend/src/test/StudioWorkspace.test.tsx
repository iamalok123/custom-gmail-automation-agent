import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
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
      daily_sent: 0,
      daily_limit: 50,
    },
    loading: false,
    error: null,
    refreshUser: vi.fn(async () => undefined),
    logout: vi.fn(async () => undefined),
  }),
}))

function renderStudio() {
  return render(
    <TooltipProvider>
      <StudioWorkspace />
    </TooltipProvider>,
  )
}

describe('StudioWorkspace', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('supports typing via Quick Add and character-by-character inline table editing without losing focus', async () => {
    renderStudio()

    expect(screen.getByRole('button', { name: /send batch \(0\)/i })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('New recipient name'), { target: { value: 'A' } })
    fireEvent.change(screen.getByLabelText('New recipient email'), {
      target: { value: 'alice@companya.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }))

    expect(await screen.findByText('Ready')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /send batch \(1\)/i })).toBeEnabled()

    // Focus the inline table Name input and simulate consecutive keystrokes;
    // the exact same DOM node must remain focused across every state update.
    const inlineNameInput = screen.getByLabelText('Name for row 1') as HTMLInputElement
    inlineNameInput.focus()
    expect(document.activeElement).toBe(inlineNameInput)

    for (const partial of ['Al', 'Ali', 'Alic', 'Alice']) {
      fireEvent.change(inlineNameInput, { target: { value: partial } })
      expect(document.activeElement).toBe(inlineNameInput)
    }
    expect(inlineNameInput.value).toBe('Alice')
  })

  it('imports mixed custom and templated rows via Bulk Paste dialog', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          rows: [
            {
              recipient_email: 'emp1@companya.com',
              recipient_name: 'Emp One',
              group_tag: 'Company A',
              subject: '',
              body_text: '',
              variables: { name: 'Emp One' },
            },
            {
              recipient_email: 'vip@companyb.com',
              recipient_name: 'VIP Bob',
              group_tag: 'Company B',
              subject: 'Custom VIP Subject',
              body_text: 'Custom VIP Body',
              variables: { name: 'VIP Bob' },
            },
          ],
          errors: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    renderStudio()

    fireEvent.click(screen.getByRole('button', { name: /bulk paste \/ csv/i }))
    const textarea = await screen.findByLabelText(/paste rows/i)
    fireEvent.change(textarea, {
      target: {
        value:
          'emp1@companya.com | Emp One\nvip@companyb.com | VIP Bob | Custom VIP Subject | Custom VIP Body | Company B',
      },
    })
    fireEvent.click(screen.getByRole('button', { name: /import rows/i }))

    await waitFor(() => {
      expect(screen.getByText(/3\. Recipients \(2\)/i)).toBeInTheDocument()
    })
    expect(screen.getByDisplayValue('emp1@companya.com')).toBeInTheDocument()
    expect(screen.getByDisplayValue('vip@companyb.com')).toBeInTheDocument()
    expect(screen.getByText('Custom')).toBeInTheDocument()
  })

  it('attaches an in-memory PDF via the dropzone file input and allows removing it', async () => {
    renderStudio()

    const fileInput = screen.getByLabelText(/attach pdf or document files/i)
    const pdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'proposal.pdf', {
      type: 'application/pdf',
    })

    fireEvent.change(fileInput, { target: { files: [pdf] } })

    expect(await screen.findByText('proposal.pdf')).toBeInTheDocument()
    expect(screen.getByText('1 file(s) in RAM')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /remove proposal\.pdf/i }))
    await waitFor(() => {
      expect(screen.queryByText('proposal.pdf')).not.toBeInTheDocument()
    })
  })
})
