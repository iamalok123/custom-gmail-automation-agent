import { FileText, Lock, Mail, Sparkles, Users } from 'lucide-react'

import { useTheme } from '@/app/ThemeProvider'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { getGoogleLoginUrl } from '@/lib/api'

interface ConnectGoogleScreenProps {
  error?: string | null
}

export function ConnectGoogleScreen({ error }: ConnectGoogleScreenProps) {
  const { theme, toggleTheme } = useTheme()

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-muted/30 p-4 sm:p-6">
      <div className="absolute right-4 top-4">
        <Button type="button" variant="outline" size="sm" onClick={toggleTheme}>
          {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
        </Button>
      </div>

      <Card className="w-full max-w-lg shadow-md">
        <CardHeader className="space-y-3 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
            <Mail className="h-6 w-6" />
          </div>
          <CardTitle className="text-2xl">Custom Email Agent</CardTitle>
          <CardDescription>
            Send personalized or custom bulk emails cleanly from your own Gmail account with
            in-memory PDF attachments.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertTitle>Connection Notice</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="grid gap-3 rounded-lg border bg-muted/40 p-4 text-sm">
            <div className="flex items-start gap-3">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="font-medium">Mixed Recipient Scenarios</p>
                <p className="text-xs text-muted-foreground">
                  Combine shared <code>{'{{name}}'}</code> templates and custom per-recipient drafts
                  in one batch.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="font-medium">Zero-Storage PDF Attachments</p>
                <p className="text-xs text-muted-foreground">
                  PDFs are streamed straight into MIME payloads in RAM and never written to disk or
                  database.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="font-medium">Automatic 6-Second Anti-Spam Pacing</p>
                <p className="text-xs text-muted-foreground">
                  Emails dispatch sequentially with a built-in 6-second interval between sends to
                  protect deliverability.
                </p>
              </div>
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex flex-col gap-3">
          <Button type="button" size="lg" className="w-full" asChild>
            <a href={getGoogleLoginUrl()}>
              <Lock className="h-4 w-4" />
              Connect with Google (Gmail OAuth 2.0)
            </a>
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Least-privilege access: only requests <code>gmail.send</code> and verified profile
            identity for allowlisted accounts.
          </p>
        </CardFooter>
      </Card>
    </div>
  )
}
