import {
  AlertTriangle,
  CheckCircle2,
  History,
  LogOut,
  Mail,
  Moon,
  RefreshCw,
  Send,
  Sun,
} from 'lucide-react'

import { useAuth } from '@/app/AuthContext'
import { useTheme } from '@/app/ThemeProvider'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Progress } from '@/components/ui/progress'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { getGoogleLoginUrl } from '@/lib/api'

export type AppView = 'studio' | 'history'

interface HeaderProps {
  activeView: AppView
  onViewChange: (view: AppView) => void
}

export function Header({ activeView, onViewChange }: HeaderProps) {
  const { user, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()

  if (!user) return null

  const quotaPercent =
    user.daily_limit > 0 ? Math.min(100, Math.round((user.daily_sent / user.daily_limit) * 100)) : 0
  const initials = (user.name || user.email).slice(0, 2).toUpperCase()

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <Mail className="h-4 w-4" />
            </div>
            <div>
              <span className="text-sm font-semibold tracking-tight">Custom Email Agent</span>
              <p className="hidden text-[11px] text-muted-foreground sm:block">
                Gmail OAuth 2.0 Studio
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-lg bg-muted p-1" aria-label="Primary">
            <Button
              type="button"
              variant={activeView === 'studio' ? 'secondary' : 'ghost'}
              size="sm"
              className={activeView === 'studio' ? 'bg-background shadow-xs' : ''}
              onClick={() => onViewChange('studio')}
            >
              <Send className="h-3.5 w-3.5" />
              Studio
            </Button>
            <Button
              type="button"
              variant={activeView === 'history' ? 'secondary' : 'ghost'}
              size="sm"
              className={activeView === 'history' ? 'bg-background shadow-xs' : ''}
              onClick={() => onViewChange('history')}
            >
              <History className="h-3.5 w-3.5" />
              History
            </Button>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {/* Daily Send Quota Meter */}
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="hidden w-36 flex-col gap-1 sm:flex">
                <div className="flex items-center justify-between text-[11px] font-medium">
                  <span className="text-muted-foreground">Daily Quota</span>
                  <span>
                    {user.daily_sent} / {user.daily_limit}
                  </span>
                </div>
                <Progress value={quotaPercent} className="h-1.5" />
              </div>
            </TooltipTrigger>
            <TooltipContent>
              {user.daily_limit - user.daily_sent} emails remaining in today&apos;s UTC safety cap.
            </TooltipContent>
          </Tooltip>

          {/* Gmail OAuth Status Pill */}
          {user.gmail_connected ? (
            <Badge variant="success" className="hidden md:inline-flex">
              <CheckCircle2 className="h-3 w-3" />
              Gmail Connected
            </Badge>
          ) : (
            <Button type="button" variant="outline" size="sm" asChild>
              <a href={getGoogleLoginUrl()} className="text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                Reconnect Gmail
              </a>
            </Button>
          )}

          {/* Theme Toggle */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>

          {/* User Account Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="relative h-9 w-9 rounded-full p-0"
                aria-label="Account menu"
              >
                <Avatar className="h-8 w-8">
                  <AvatarImage src={user.avatar_url ?? undefined} alt={user.name || user.email} />
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>
                <div className="flex flex-col space-y-0.5">
                  <span className="text-sm font-medium text-foreground">
                    {user.name || 'Authorized Sender'}
                  </span>
                  <span className="truncate text-xs font-normal text-muted-foreground">
                    {user.email}
                  </span>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <a href={getGoogleLoginUrl()}>
                  <RefreshCw className="h-4 w-4" />
                  Refresh Gmail OAuth
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void logout()}>
                <LogOut className="h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
