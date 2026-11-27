import { Gauge } from 'lucide-react'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import type { PacingConfig } from '@/types/api'

interface PacingSettingsCardProps {
  pacing: PacingConfig
  onChange: (next: PacingConfig) => void
}

export function PacingSettingsCard({ pacing, onChange }: PacingSettingsCardProps) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Gauge className="h-4 w-4 text-primary" />
          Deliverability &amp; Pacing
        </CardTitle>
        <CardDescription className="text-xs">
          Interleaves corporate domains and spaces sends to protect inbox placement.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-3 rounded-lg border p-2.5">
          <div className="space-y-0.5">
            <Label htmlFor="interleave-switch" className="text-xs font-medium">
              Domain Interleaving
            </Label>
            <p className="text-[11px] text-muted-foreground">
              Alternates across domains (Company A → Company B → Gmail).
            </p>
          </div>
          <Switch
            id="interleave-switch"
            checked={pacing.interleave_domains}
            onCheckedChange={(checked) => onChange({ ...pacing, interleave_domains: checked })}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="min-delay" className="text-xs">
              Min Delay (sec)
            </Label>
            <Input
              id="min-delay"
              type="number"
              min={0}
              max={60}
              step={0.5}
              className="h-8 text-xs"
              value={pacing.min_delay_sec}
              onChange={(e) =>
                onChange({ ...pacing, min_delay_sec: Math.max(0, Number(e.target.value) || 0) })
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="max-delay" className="text-xs">
              Max Delay (sec)
            </Label>
            <Input
              id="max-delay"
              type="number"
              min={0}
              max={120}
              step={0.5}
              className="h-8 text-xs"
              value={pacing.max_delay_sec}
              onChange={(e) =>
                onChange({
                  ...pacing,
                  max_delay_sec: Math.max(pacing.min_delay_sec, Number(e.target.value) || 0),
                })
              }
            />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
