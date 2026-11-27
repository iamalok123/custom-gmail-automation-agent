import * as React from 'react'

import { AuthProvider, useAuth } from '@/app/AuthContext'
import { ThemeProvider } from '@/app/ThemeProvider'
import { AppShell } from '@/components/layout/AppShell'
import type { AppView } from '@/components/layout/Header'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ConnectGoogleScreen } from '@/features/auth/ConnectGoogleScreen'
import { StudioWorkspace } from '@/features/studio/StudioWorkspace'

function AuthenticatedWorkspace() {
  const { user, loading, error } = useAuth()
  const [activeView, setActiveView] = React.useState<AppView>('studio')

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 p-6">
        <Card className="w-full max-w-md">
          <CardHeader>
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!user) {
    return <ConnectGoogleScreen error={error} />
  }

  return (
    <AppShell activeView={activeView} onViewChange={setActiveView}>
      {activeView === 'studio' ? (
        <StudioWorkspace />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Campaign History</CardTitle>
            <CardDescription>
              Past batch delivery logs and Gmail Message IDs will be displayed here in Phase 5.
            </CardDescription>
          </CardHeader>
        </Card>
      )}
    </AppShell>
  )
}

export function App() {
  return (
    <ThemeProvider>
      <TooltipProvider>
        <AuthProvider>
          <AuthenticatedWorkspace />
          <Toaster richColors position="bottom-right" />
        </AuthProvider>
      </TooltipProvider>
    </ThemeProvider>
  )
}

export default App
