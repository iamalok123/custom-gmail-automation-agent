import { Mail } from 'lucide-react'

import { Button } from '@/components/ui/button'

export function App() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background p-6 text-foreground">
      <div className="flex max-w-md flex-col items-center gap-4 rounded-xl border bg-card p-8 text-center shadow-sm">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Mail className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Custom Email Agent</h1>
        <p className="text-sm text-muted-foreground">
          Phase 0 scaffold initialized with React, TypeScript, Tailwind CSS, and ShadCN UI.
        </p>
        <Button type="button" variant="default">
          Ready for Phase 1
        </Button>
      </div>
    </main>
  )
}

export default App
