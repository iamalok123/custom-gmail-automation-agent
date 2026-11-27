export type GmailStatus = 'active' | 'reauth_required' | 'disconnected'

export interface AuthMe {
  id: string
  email: string
  name: string
  avatar_url: string | null
  gmail_connected: boolean
  gmail_status: GmailStatus
  daily_sent: number
  daily_limit: number
}

export interface EmailTemplate {
  id: string
  user_id: string
  name: string
  subject_template: string
  body_html: string
  body_text: string
  detected_variables: string[]
  created_at: string
  updated_at: string
}

export interface DraftItemInput {
  recipient_email: string
  recipient_name: string
  group_tag: string
  subject: string
  body_html: string
  body_text: string
  variables: Record<string, string>
}

export interface ParsedRecipientRow {
  recipient_email: string
  recipient_name: string
  group_tag: string
  subject: string
  body_text: string
  variables: Record<string, string>
}

export interface BulkParseError {
  row_number: number
  raw_preview: string
  error: string
}

export interface BulkParseResult {
  rows: ParsedRecipientRow[]
  errors: BulkParseError[]
}

export type AttachmentScope = 'global' | 'group' | 'recipient'

export interface AttachmentSpec {
  filename: string
  scope: AttachmentScope
  target_key: string | null
}

export interface RenderedPreviewItem {
  recipient_email: string
  recipient_name: string
  group_tag: string
  resolved_subject: string
  resolved_body_html: string
  resolved_body_text: string
  missing_variables: string[]
  attachment_names: string[]
}

export interface PacingConfig {
  min_delay_sec: number
  max_delay_sec: number
  interleave_domains: boolean
}

export interface AttachmentAudit {
  filename: string
  mime_type: string
  size_bytes: number
  scope: AttachmentScope
  target_key: string | null
}

export interface CampaignStats {
  total: number
  sent: number
  failed: number
  pending: number
}

export type CampaignStatus = 'dispatching' | 'completed' | 'partial_failure' | 'cancelled'

export interface Campaign {
  id: string
  user_id: string
  sender_account_id: string
  title: string
  status: CampaignStatus
  pacing: PacingConfig
  attachment_audit: AttachmentAudit[]
  stats: CampaignStats
  created_at: string
  completed_at: string | null
}

export type EmailJobStatus = 'pending' | 'sending' | 'sent' | 'failed'

export interface EmailJob {
  id: string
  campaign_id: string
  user_id: string
  recipient_email: string
  recipient_name: string
  recipient_domain: string
  group_tag: string
  resolved_subject: string
  resolved_body_html: string
  resolved_body_text: string
  attachment_names: string[]
  status: EmailJobStatus
  gmail_message_id: string | null
  gmail_thread_id: string | null
  error_code: string | null
  error_message: string | null
  attempts: number
  sent_at: string | null
}

export interface CampaignDetail {
  campaign: Campaign
  jobs: EmailJob[]
}
