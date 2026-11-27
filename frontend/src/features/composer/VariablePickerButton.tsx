import * as React from 'react'
import { Braces } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

const DEFAULT_VARIABLES = [
  { key: 'name', description: 'Recipient full or first name' },
  { key: 'email', description: 'Recipient email address' },
  { key: 'group', description: 'Company or group tag' },
  { key: 'company', description: 'Custom company variable' },
  { key: 'role', description: 'Recipient role or title' },
]

interface VariablePickerButtonProps {
  onSelect: (token: string) => void
  extraVariables?: string[]
  label?: string
}

export function VariablePickerButton({
  onSelect,
  extraVariables = [],
  label = 'Insert Variable',
}: VariablePickerButtonProps) {
  const [open, setOpen] = React.useState(false)

  const items = React.useMemo(() => {
    const known = new Map(DEFAULT_VARIABLES.map((v) => [v.key, v.description]))
    for (const extra of extraVariables) {
      if (!known.has(extra)) known.set(extra, 'Custom variable from batch')
    }
    return Array.from(known.entries()).map(([key, description]) => ({ key, description }))
  }, [extraVariables])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
          <Braces className="h-3.5 w-3.5" />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-0">
        <Command>
          <CommandInput placeholder="Search {{variable}}..." />
          <CommandList>
            <CommandEmpty>No matching variable.</CommandEmpty>
            <CommandGroup heading="Placeholders">
              {items.map((item) => (
                <CommandItem
                  key={item.key}
                  value={item.key}
                  onSelect={() => {
                    onSelect(`{{${item.key}}}`)
                    setOpen(false)
                  }}
                >
                  <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium">
                    {`{{${item.key}}}`}
                  </code>
                  <span className="truncate text-xs text-muted-foreground">{item.description}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
