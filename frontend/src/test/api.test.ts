import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, authApi, campaignsApi } from '@/lib/api'

describe('Typed API client', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('throws structured ApiError on error responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Forbidden', code: 'forbidden_email' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    await expect(authApi.me()).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      code: 'forbidden_email',
      message: 'Forbidden',
    } satisfies Partial<ApiError>)
  })

  it('sends multipart FormData with payload_json and in-memory File objects on dispatch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'camp-1', status: 'dispatching' }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    const pdfFile = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'offer.pdf', {
      type: 'application/pdf',
    })

    await campaignsApi.dispatch({
      title: 'Test Batch',
      items: [
        {
          recipient_email: 'alice@acme.com',
          recipient_name: 'Alice',
          group_tag: 'Acme',
          subject: '',
          body_html: '',
          body_text: '',
          variables: {},
        },
      ],
      template_subject: 'Hi {{name}}',
      template_body_html: '<p>Hello {{name}}</p>',
      template_body_text: 'Hello {{name}}',
      pacing: { min_delay_sec: 3, max_delay_sec: 6, interleave_domains: true },
      attachment_manifest: [{ filename: 'offer.pdf', scope: 'global', target_key: null }],
      files: [pdfFile],
    })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [, init] = fetchSpy.mock.calls[0]
    expect(init?.credentials).toBe('include')
    expect(init?.body).toBeInstanceOf(FormData)
    const form = init?.body as FormData
    expect(form.get('payload_json')).toContain('Test Batch')
    expect(form.getAll('files')).toHaveLength(1)
  })
})
