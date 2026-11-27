import type {
  AttachmentSpec,
  AuthMe,
  BulkParseResult,
  Campaign,
  CampaignDetail,
  DraftItemInput,
  EmailTemplate,
  PacingConfig,
  RenderedPreviewItem,
} from '@/types/api'

const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ''
const API_BASE = rawBaseUrl.replace(/\/+$/, '')

export function buildApiUrl(path: string): string {
  if (import.meta.env.DEV) {
    return path
  }
  return `${API_BASE}${path}`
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

  const response = await fetch(buildApiUrl(path), {
    ...init,
    headers,
    credentials: 'include',
  })

  if (!response.ok) {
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
  me: (): Promise<AuthMe> => apiFetch<AuthMe>('/api/v1/auth/me'),
  logout: (): Promise<void> => apiFetch<void>('/api/v1/auth/logout', { method: 'POST' }),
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
    pacing: PacingConfig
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
      pacing: input.pacing,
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
