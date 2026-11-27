import { describe, expect, it } from 'vitest'

import {
  extractVariables,
  formatBytes,
  MAX_ATTACHMENT_BYTES,
  parseCsvFileLocally,
  stripHtmlToText,
  validateAttachmentFile,
  validateRecipientRows,
} from '@/lib/studioHelpers'

describe('studioHelpers', () => {
  it('extracts unique variables in order and strips HTML cleanly', () => {
    expect(extractVariables('Hi {{name}}, welcome to {{company}} — {{name}}!')).toEqual([
      'name',
      'company',
    ])
    expect(stripHtmlToText('<p>Hi {{name}},</p><p>Line 2</p>')).toBe('Hi {{name}},\nLine 2')
  })

  it('detects invalid emails, duplicate emails, and missing variables', () => {
    const issues = validateRecipientRows(
      [
        {
          id: '1',
          recipient_email: 'alice@acme.com',
          recipient_name: 'Alice',
          group_tag: 'Acme',
          subject: '',
          body_html: '',
          body_text: '',
          variables: { name: 'Alice' },
        },
        {
          id: '2',
          recipient_email: 'alice@acme.com',
          recipient_name: '',
          group_tag: 'Acme',
          subject: '',
          body_html: '',
          body_text: '',
          variables: {},
        },
        {
          id: '3',
          recipient_email: 'bad-email',
          recipient_name: 'Bob',
          group_tag: 'Other',
          subject: 'Custom Subject',
          body_html: '',
          body_text: 'Custom body',
          variables: { name: 'Bob' },
        },
      ],
      'Hello {{name}}',
      '<p>Hi {{name}} at {{company}}</p>',
      '',
    )

    expect(issues['1'].duplicateEmail).toBe(true)
    expect(issues['1'].missingVariables).toEqual(['company'])
    expect(issues['2'].duplicateEmail).toBe(true)
    expect(issues['2'].missingVariables).toEqual(['name', 'company'])
    expect(issues['3'].invalidEmail).toBe(true)
    expect(issues['3'].missingVariables).toEqual([])
  })

  it('validates attachment file sizes and formats bytes', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')

    const emptyFile = new File([], 'empty.pdf', { type: 'application/pdf' })
    expect(validateAttachmentFile(emptyFile)).toContain('empty')

    const validFile = new File([new Uint8Array(1024)], 'deck.pdf', { type: 'application/pdf' })
    expect(validateAttachmentFile(validFile)).toBeNull()

    const hugeFile = { name: 'huge.pdf', size: MAX_ATTACHMENT_BYTES + 1 } as File
    expect(validateAttachmentFile(hugeFile)).toContain('15 MB')
  })

  it('parses local CSV files with custom variables', async () => {
    const csv = 'email,name,group,company\nalice@a.com,Alice,Company A,Acme Inc\nbob@b.com,Bob,Company B,Beta LLC'
    const file = new File([csv], 'leads.csv', { type: 'text/csv' })
    // Polyfill File.text() for jsdom if needed
    if (typeof file.text !== 'function') {
      Object.defineProperty(file, 'text', {
        value: async () => csv,
      })
    }

    const result = await parseCsvFileLocally(file)
    expect(result.errors).toHaveLength(0)
    expect(result.rows).toHaveLength(2)
    expect(result.rows[0].recipient_email).toBe('alice@a.com')
    expect(result.rows[0].group_tag).toBe('Company A')
    expect(result.rows[0].variables.company).toBe('Acme Inc')
  })
})
