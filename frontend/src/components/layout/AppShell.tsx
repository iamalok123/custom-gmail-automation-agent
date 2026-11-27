import * as React from 'react'
import { ShieldCheck } from 'lucide-react'

import { type AppView, Header } from '@/components/layout/Header'

interface AppShellProps {
  activeView: AppView
  onViewChange: (view: AppView) => void
  children: React.ReactNode
}

export function AppShell({ activeView, onViewChange, children }: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-muted/30 text-foreground">
      <Header activeView={activeView} onViewChange={onViewChange} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      <footer className="border-t bg-background/60 py-3">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 text-xs text-muted-foreground sm:px-6">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Zero-Storage PDF Policy: attachments stay strictly in memory during dispatch.
          </span>
          <span>Gmail API OAuth 2.0</span>
        </div>
      </footer>
    </div>
  )
}
