import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '@/App'
import { clearSessionToken } from '@/lib/api'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Phase 3 Auth Gate & AppShell', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    clearSessionToken()
    window.localStorage.clear()
    window.history.replaceState({}, '', '/')
    document.documentElement.classList.remove('dark')
  })

  it('renders ConnectGoogleScreen when unauthenticated (401)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ detail: 'Missing session cookie.', code: 'unauthorized' }, 401),
    )

    render(<App />)

    const connectLink = await screen.findByRole('link', {
      name: /connect with google/i,
    })
    expect(connectLink).toHaveAttribute('href', '/api/v1/auth/google/login')
  })

  it('exchanges auth_code query param for Bearer session token and renders AppShell', async () => {
    window.history.replaceState({}, '', '/?auth_code=one-time-code-123')

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ session_token: 'signed-session-abc' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'user-1',
          email: 'owner@company.com',
          name: 'Owner',
          avatar_url: null,
          gmail_connected: true,
          gmail_status: 'active',
          daily_sent: 5,
          daily_limit: 50,
        }),
      )

    render(<App />)

    expect(await screen.findByText('Gmail Connected')).toBeInTheDocument()
    expect(window.location.search).toBe('')
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      '/api/v1/auth/exchange',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    )
    const meCallHeaders = fetchSpy.mock.calls[1][1]?.headers as Headers
    expect(meCallHeaders.get('Authorization')).toBe('Bearer signed-session-abc')
  })

  it('renders AppShell with Gmail status, daily quota, theme toggle, and view switch when authenticated', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'user-1',
          email: 'owner@company.com',
          name: 'Owner',
          avatar_url: null,
          gmail_connected: true,
          gmail_status: 'active',
          daily_sent: 12,
          daily_limit: 50,
        }),
      )
      .mockResolvedValueOnce(jsonResponse([]))

    render(<App />)

    expect(await screen.findByText('Gmail Connected')).toBeInTheDocument()
    expect(screen.getByText('12 / 50')).toBeInTheDocument()
    expect(screen.getByText(/compose message/i)).toBeInTheDocument()
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/auth/me',
      expect.objectContaining({ credentials: 'include' }),
    )

    fireEvent.click(screen.getByRole('button', { name: /history/i }))
    expect(screen.getByText('Campaign History')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /toggle color theme/i }))
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('shows Reconnect Gmail button when gmail_connected is false', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        id: 'user-1',
        email: 'owner@company.com',
        name: 'Owner',
        avatar_url: null,
        gmail_connected: false,
        gmail_status: 'reauth_required',
        daily_sent: 0,
        daily_limit: 50,
      }),
    )

    render(<App />)

    const reconnect = await screen.findByRole('link', { name: /reconnect gmail/i })
    expect(reconnect).toHaveAttribute('href', '/api/v1/auth/google/login')
    await waitFor(() => {
      expect(screen.getByText('0 / 50')).toBeInTheDocument()
    })
  })
})
