import * as React from 'react'

import {
  createRowId,
  MAX_TOTAL_ATTACHMENTS_BYTES,
  type RowValidationIssue,
  type StudioAttachmentItem,
  type StudioRecipientRow,
  stripHtmlToText,
  validateAttachmentFile,
  validateRecipientRows,
} from '@/lib/studioHelpers'
import type { AttachmentScope } from '@/types/api'

export type AuthoringMode = 'template' | 'custom_bulk'

export function useStudioState() {
  const [campaignTitle, setCampaignTitle] = React.useState('Outreach Batch')
  const [mode, setMode] = React.useState<AuthoringMode>('template')
  const [templateSubject, setTemplateSubject] = React.useState('Quick introduction, {{name}}')
  const [templateBodyHtml, setTemplateBodyHtml] = React.useState(
    '<p>Hi {{name}},</p><p>I hope your week is going well. Please find the attached details.</p><p>Best regards,</p>',
  )
  const [recipients, setRecipients] = React.useState<StudioRecipientRow[]>([])
  const [attachments, setAttachments] = React.useState<StudioAttachmentItem[]>([])

  const templateBodyText = React.useMemo(
    () => stripHtmlToText(templateBodyHtml),
    [templateBodyHtml],
  )

  const rowIssues: Record<string, RowValidationIssue> = React.useMemo(
    () => validateRecipientRows(recipients, templateSubject, templateBodyHtml, templateBodyText),
    [recipients, templateSubject, templateBodyHtml, templateBodyText],
  )

  const issueCount = React.useMemo(() => {
    return Object.values(rowIssues).filter(
      (issue) =>
        issue.invalidEmail ||
        issue.duplicateEmail ||
        issue.missingContent ||
        issue.missingVariables.length > 0,
    ).length
  }, [rowIssues])

  const uniqueGroups = React.useMemo(() => {
    const groups = new Set<string>()
    for (const row of recipients) {
      if (row.group_tag.trim()) groups.add(row.group_tag.trim())
    }
    return Array.from(groups)
  }, [recipients])

  const totalAttachmentBytes = React.useMemo(
    () => attachments.reduce((acc, item) => acc + item.file.size, 0),
    [attachments],
  )

  const addRecipient = React.useCallback(
    (input: { name: string; email: string; group?: string }) => {
      const trimmedName = input.name.trim()
      const trimmedEmail = input.email.trim()
      const trimmedGroup = input.group?.trim() || 'default'
      setRecipients((prev) => [
        ...prev,
        {
          id: createRowId(),
          recipient_email: trimmedEmail,
          recipient_name: trimmedName,
          group_tag: trimmedGroup,
          subject: '',
          body_html: '',
          body_text: '',
          variables: trimmedName ? { name: trimmedName } : {},
        },
      ])
    },
    [],
  )

  const updateRow = React.useCallback((id: string, patch: Partial<StudioRecipientRow>) => {
    setRecipients((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }, [])

  const removeRow = React.useCallback((id: string) => {
    setRecipients((prev) => prev.filter((row) => row.id !== id))
  }, [])

  const clearRows = React.useCallback(() => {
    setRecipients([])
  }, [])

  const importRows = React.useCallback(
    (incoming: StudioRecipientRow[], strategy: 'append' | 'replace') => {
      setRecipients((prev) => {
        if (strategy === 'replace') return incoming
        const nonEmptyPrev = prev.filter((r) => r.recipient_email.trim() || r.recipient_name.trim())
        return [...nonEmptyPrev, ...incoming]
      })
    },
    [],
  )

  const addAttachments = React.useCallback(
    (files: File[]): string[] => {
      const errors: string[] = []
      const accepted: StudioAttachmentItem[] = []
      let runningTotal = totalAttachmentBytes

      for (const file of files) {
        const err = validateAttachmentFile(file)
        if (err) {
          errors.push(err)
          continue
        }
        if (runningTotal + file.size > MAX_TOTAL_ATTACHMENTS_BYTES) {
          errors.push(`Adding '${file.name}' would exceed the 18 MB Gmail total cap.`)
          continue
        }
        runningTotal += file.size
        accepted.push({
          id: createRowId(),
          file,
          scope: 'global',
          target_key: null,
        })
      }

      if (accepted.length > 0) {
        setAttachments((prev) => [...prev, ...accepted])
      }
      return errors
    },
    [totalAttachmentBytes],
  )

  const updateAttachmentScope = React.useCallback(
    (id: string, scope: AttachmentScope, targetKey: string | null) => {
      setAttachments((prev) =>
        prev.map((item) => (item.id === id ? { ...item, scope, target_key: targetKey } : item)),
      )
    },
    [],
  )

  const removeAttachment = React.useCallback((id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id))
  }, [])

  return {
    campaignTitle,
    setCampaignTitle,
    mode,
    setMode,
    templateSubject,
    setTemplateSubject,
    templateBodyHtml,
    setTemplateBodyHtml,
    templateBodyText,
    recipients,
    setRecipients,
    rowIssues,
    issueCount,
    uniqueGroups,
    attachments,
    totalAttachmentBytes,
    addRecipient,
    updateRow,
    removeRow,
    clearRows,
    importRows,
    addAttachments,
    updateAttachmentScope,
    removeAttachment,
  }
}
