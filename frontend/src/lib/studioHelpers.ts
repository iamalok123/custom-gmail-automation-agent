import Papa from 'papaparse'

import type { AttachmentScope, DraftItemInput } from '@/types/api'

export interface StudioRecipientRow extends DraftItemInput {
  id: string
}

export interface StudioAttachmentItem {
  id: string
  file: File
  scope: AttachmentScope
  target_key: string | null
}

export interface RowValidationIssue {
  invalidEmail: boolean
  duplicateEmail: boolean
  missingVariables: string[]
  missingContent: boolean
}

export const MAX_ATTACHMENT_MB = 15
export const MAX_TOTAL_ATTACHMENTS_MB = 18
export const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
export const MAX_TOTAL_ATTACHMENTS_BYTES = MAX_TOTAL_ATTACHMENTS_MB * 1024 * 1024

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g

export function createRowId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function extractVariables(text: string): string[] {
  const seen = new Set<string>()
  for (const match of text.matchAll(PLACEHOLDER_RE)) {
    if (match[1]) seen.add(match[1])
  }
  return Array.from(seen)
}

export function stripHtmlToText(rawHtml: string): string {
  return rawHtml
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>|<\/div>|<\/li>|<\/h[1-3]>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function validateRecipientRows(
  rows: StudioRecipientRow[],
  templateSubject: string,
  templateBodyHtml: string,
  templateBodyText: string,
): Record<string, RowValidationIssue> {
  const emailCounts = new Map<string, number>()
  for (const row of rows) {
    const email = row.recipient_email.trim().toLowerCase()
    if (email) {
      emailCounts.set(email, (emailCounts.get(email) ?? 0) + 1)
    }
  }

  const issues: Record<string, RowValidationIssue> = {}
  for (const row of rows) {
    const email = row.recipient_email.trim().toLowerCase()
    const invalidEmail = !email || !EMAIL_RE.test(email)
    const duplicateEmail = Boolean(email && (emailCounts.get(email) ?? 0) > 1)

    const effectiveSubject = row.subject.trim() || templateSubject.trim()
    const hasCustomBody = Boolean(row.body_html.trim() || row.body_text.trim())
    const effectiveHtml = hasCustomBody ? row.body_html.trim() : templateBodyHtml.trim()
    const effectiveText = hasCustomBody
      ? row.body_text.trim() || stripHtmlToText(effectiveHtml)
      : templateBodyText.trim() || stripHtmlToText(effectiveHtml)

    const missingContent = !effectiveSubject || (!effectiveHtml && !effectiveText)

    const requiredVars = extractVariables(`${effectiveSubject}\n${effectiveHtml}\n${effectiveText}`)
    const mergedVars: Record<string, string> = {
      name: row.recipient_name.trim(),
      email,
      group: row.group_tag.trim(),
      ...row.variables,
    }
    const missingVariables = requiredVars.filter((key) => !(mergedVars[key] ?? '').trim())

    issues[row.id] = {
      invalidEmail,
      duplicateEmail,
      missingVariables,
      missingContent,
    }
  }
  return issues
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function validateAttachmentFile(file: File): string | null {
  if (file.size === 0) {
    return `'${file.name}' is empty.`
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return `'${file.name}' exceeds ${MAX_ATTACHMENT_MB} MB limit.`
  }
  return null
}

export async function parseCsvFileLocally(file: File): Promise<{
  rows: StudioRecipientRow[]
  errors: string[]
}> {
  const text = await file.text()
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim().toLowerCase(),
  })

  const errors: string[] = parsed.errors.map(
    (e) => `Row ${(e.row ?? 0) + 1}: ${e.message}`,
  )

  const rows: StudioRecipientRow[] = []
  for (const record of parsed.data) {
    const email = (
      record.email ||
      record.recipient_email ||
      record.to ||
      ''
    ).trim()
    if (!email) continue

    const name = (record.name || record.recipient_name || record.first_name || '').trim()
    const group_tag = (record.group || record.group_tag || record.company || 'default').trim()
    const subject = (record.subject || record.title || '').trim()
    const bodyText = (record.body || record.body_text || record.message || '').trim()

    const reserved = new Set([
      'email',
      'recipient_email',
      'to',
      'name',
      'recipient_name',
      'first_name',
      'group',
      'group_tag',
      'subject',
      'title',
      'body',
      'body_text',
      'message',
    ])
    const variables: Record<string, string> = {}
    for (const [k, v] of Object.entries(record)) {
      if (!reserved.has(k) && v?.trim()) {
        variables[k] = v.trim()
      }
    }
    if (name) variables.name = name

    rows.push({
      id: createRowId(),
      recipient_email: email,
      recipient_name: name,
      group_tag: group_tag || 'default',
      subject,
      body_html: bodyText ? `<p>${escapeHtmlText(bodyText).replace(/\n/g, '<br>')}</p>` : '',
      body_text: bodyText,
      variables,
    })
  }

  return { rows, errors }
}
