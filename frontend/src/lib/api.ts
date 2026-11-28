import type {
  AttachmentSpec,
  AuthMe,
  BulkParseResult,
  Campaign,
  CampaignDetail,
  CampaignStats,
  DraftItemInput,
  EmailTemplate,
  RenderedPreviewItem,
} from '@/types/api'

const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ''
const API_BASE = rawBaseUrl.replace(/\/+$/, '')
const SESSION_TOKEN_KEY = 'cea_session_token'

export function buildApiUrl(path: string): string {
  if (import.meta.env.DEV) {
    return path
  }
  return `${API_BASE}${path}`
}

export function getSessionToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(SESSION_TOKEN_KEY) : null
  } catch {
    return null
  }
}

export function setSessionToken(token: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(SESSION_TOKEN_KEY, token)
    }
  } catch {
    // Ignore storage restriction errors
  }
}

export function clearSessionToken(): void {
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(SESSION_TOKEN_KEY)
    }
  } catch {
    // Ignore storage restriction errors
  }
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(message: string, status: number, code = 'api_error') {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData
  const headers = new Headers(init.headers)
  if (!isFormData && !headers.has('Content-Type') && init.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest')
  }
  const token = getSessionToken()
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(buildApiUrl(path), {
    ...init,
    headers,
    credentials: 'include',
  })

  if (!response.ok) {
    if (response.status === 401) {
      clearSessionToken()
    }
    let message = `Request failed (${response.status})`
    let code = 'api_error'
    try {
      const payload = (await response.json()) as { detail?: string; code?: string }
      if (payload.detail) message = payload.detail
      if (payload.code) code = payload.code
    } catch {
      // Ignore non-JSON error body
    }
    throw new ApiError(message, response.status, code)
  }

  if (response.status === 204) {
    return undefined as T
  }
  return (await response.json()) as T
}

export function getGoogleLoginUrl(): string {
  return buildApiUrl('/api/v1/auth/google/login')
}

export const authApi = {
  exchange: async (code: string): Promise<string> => {
    const res = await apiFetch<{ session_token: string }>('/api/v1/auth/exchange', {
      method: 'POST',
      body: JSON.stringify({ code }),
    })
    setSessionToken(res.session_token)
    return res.session_token
  },
  me: (): Promise<AuthMe> => apiFetch<AuthMe>('/api/v1/auth/me'),
  logout: async (): Promise<void> => {
    try {
      await apiFetch<void>('/api/v1/auth/logout', { method: 'POST' })
    } finally {
      clearSessionToken()
    }
  },
}

export const templatesApi = {
  list: (): Promise<EmailTemplate[]> => apiFetch<EmailTemplate[]>('/api/v1/templates'),
  create: (input: {
    name: string
    subject_template: string
    body_html: string
    body_text: string
  }): Promise<EmailTemplate> =>
    apiFetch<EmailTemplate>('/api/v1/templates', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  remove: (id: string): Promise<void> =>
    apiFetch<void>(`/api/v1/templates/${id}`, { method: 'DELETE' }),
}

export interface CampaignStreamHandlers {
  onJobStarted?: (data: { email: string }) => void
  onJobSent?: (data: { email: string; message_id?: string; stats?: CampaignStats }) => void
  onJobFailed?: (data: { email: string; error?: string; stats?: CampaignStats }) => void
  onCompleted?: (data: { status: Campaign['status']; stats?: CampaignStats }) => void
  onError?: () => void
}

export function subscribeCampaignEvents(
  campaignId: string,
  handlers: CampaignStreamHandlers,
): () => void {
  const controller = new AbortController()
  const headers = new Headers()
  const token = getSessionToken()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  void (async () => {
    try {
      const response = await fetch(buildApiUrl(`/api/v1/campaigns/${campaignId}/events`), {
        headers,
        credentials: 'include',
        signal: controller.signal,
      })
      if (!response.ok || !response.body) {
        handlers.onError?.()
        return
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let completedSeen = false

      while (!controller.signal.aborted) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const frames = buffer.split('\n\n')
        buffer = frames.pop() ?? ''

        for (const frame of frames) {
          let eventName = 'message'
          const dataLines: string[] = []
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim()
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim())
            }
          }
          if (dataLines.length === 0) continue
          const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>

          if (eventName === 'job_started') {
            handlers.onJobStarted?.(parsed as { email: string })
          } else if (eventName === 'job_sent') {
            handlers.onJobSent?.(
              parsed as { email: string; message_id?: string; stats?: CampaignStats },
            )
          } else if (eventName === 'job_failed') {
            handlers.onJobFailed?.(
              parsed as { email: string; error?: string; stats?: CampaignStats },
            )
          } else if (eventName === 'campaign_completed') {
            completedSeen = true
            handlers.onCompleted?.(
              parsed as { status: Campaign['status']; stats?: CampaignStats },
            )
          }
        }
      }

      if (!completedSeen && !controller.signal.aborted) {
        handlers.onError?.()
      }
    } catch {
      if (!controller.signal.aborted) {
        handlers.onError?.()
      }
    }
  })()

  return () => controller.abort()
}

export const campaignsApi = {
  parseBulk: (
    raw_text: string,
    format: 'auto' | 'csv' | 'tsv' | 'json' | 'pipe' = 'auto',
  ): Promise<BulkParseResult> =>
    apiFetch<BulkParseResult>('/api/v1/campaigns/parse-bulk', {
      method: 'POST',
      body: JSON.stringify({ raw_text, format }),
    }),
  preview: (input: {
    items: DraftItemInput[]
    template_subject: string
    template_body_html: string
    template_body_text: string
    attachments: AttachmentSpec[]
  }): Promise<RenderedPreviewItem[]> =>
    apiFetch<RenderedPreviewItem[]>('/api/v1/campaigns/preview', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  dispatch: (input: {
    title: string
    items: DraftItemInput[]
    template_subject: string
    template_body_html: string
    template_body_text: string
    attachment_manifest: AttachmentSpec[]
    files: File[]
  }): Promise<Campaign> => {
    const formData = new FormData()
    const payload = {
      title: input.title,
      items: input.items,
      template_subject: input.template_subject,
      template_body_html: input.template_body_html,
      template_body_text: input.template_body_text,
      attachment_manifest: input.attachment_manifest,
    }
    formData.append('payload_json', JSON.stringify(payload))
    for (const file of input.files) {
      formData.append('files', file, file.name)
    }
    return apiFetch<Campaign>('/api/v1/campaigns/dispatch', {
      method: 'POST',
      body: formData,
    })
  },
  list: (): Promise<Campaign[]> => apiFetch<Campaign[]>('/api/v1/campaigns'),
  detail: (id: string): Promise<CampaignDetail> =>
    apiFetch<CampaignDetail>(`/api/v1/campaigns/${id}`),
  cancel: (id: string): Promise<{ cancelled: boolean }> =>
    apiFetch<{ cancelled: boolean }>(`/api/v1/campaigns/${id}/cancel`, { method: 'POST' }),
  eventsUrl: (id: string): string => buildApiUrl(`/api/v1/campaigns/${id}/events`),
}
