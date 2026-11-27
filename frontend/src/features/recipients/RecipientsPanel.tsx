import * as React from 'react'
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { Edit3, Plus, Search, Trash2, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { BulkPasteDialog } from '@/features/recipients/BulkPasteDialog'
import { RecipientOverrideDialog } from '@/features/recipients/RecipientOverrideDialog'
import type { RowValidationIssue, StudioRecipientRow } from '@/lib/studioHelpers'

interface RecipientsTableMeta {
  rowIssues: Record<string, RowValidationIssue>
  onUpdateRow: (id: string, patch: Partial<StudioRecipientRow>) => void
  onRemoveRow: (id: string) => void
  onEditRow: (row: StudioRecipientRow) => void
}

// Static module-level columns ensure @tanstack/react-table never recreates cell
// component identities across keystrokes, preserving input cursor & focus.
const RECIPIENT_COLUMNS: ColumnDef<StudioRecipientRow>[] = [
  {
    id: 'recipient_name',
    header: 'Name',
    cell: ({ row, table }) => {
      const meta = table.options.meta as RecipientsTableMeta
      return (
        <Input
          aria-label={`Name for row ${row.index + 1}`}
          placeholder="Name"
          autoComplete="off"
          value={row.original.recipient_name}
          onChange={(e) =>
            meta.onUpdateRow(row.original.id, {
              recipient_name: e.target.value,
              variables: { ...row.original.variables, name: e.target.value },
            })
          }
          className="h-8 w-full px-2 text-xs"
        />
      )
    },
  },
  {
    id: 'recipient_email',
    header: 'Email',
    cell: ({ row, table }) => {
      const meta = table.options.meta as RecipientsTableMeta
      return (
        <Input
          aria-label={`Email for row ${row.index + 1}`}
          type="text"
          inputMode="email"
          placeholder="name@company.com"
          autoComplete="off"
          data-lpignore="true"
          data-1p-ignore="true"
          value={row.original.recipient_email}
          onChange={(e) => meta.onUpdateRow(row.original.id, { recipient_email: e.target.value })}
          className="h-8 w-full px-2 text-xs"
        />
      )
    },
  },
  {
    id: 'group_tag',
    header: 'Group',
    cell: ({ row, table }) => {
      const meta = table.options.meta as RecipientsTableMeta
      return (
        <Input
          aria-label={`Group for row ${row.index + 1}`}
          placeholder="default"
          autoComplete="off"
          value={row.original.group_tag}
          onChange={(e) => meta.onUpdateRow(row.original.id, { group_tag: e.target.value })}
          className="h-8 w-full px-2 text-xs"
        />
      )
    },
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row, table }) => {
      const meta = table.options.meta as RecipientsTableMeta
      const issue = meta.rowIssues[row.original.id]
      const hasOverride = Boolean(row.original.subject.trim() || row.original.body_text.trim())

      if (issue?.invalidEmail) {
        return <Badge variant="destructive">Invalid Email</Badge>
      }
      if (issue?.duplicateEmail) {
        return <Badge variant="warning">Duplicate</Badge>
      }
      if (issue && issue.missingVariables.length > 0) {
        return (
          <Badge variant="warning">
            Missing {issue.missingVariables.map((v) => `{{${v}}}`).join(', ')}
          </Badge>
        )
      }
      if (issue?.missingContent) {
        return <Badge variant="destructive">No Content</Badge>
      }
      return (
        <div className="flex flex-wrap gap-1">
          <Badge variant="success">Ready</Badge>
          {hasOverride && <Badge variant="secondary">Custom</Badge>}
        </div>
      )
    },
  },
  {
    id: 'actions',
    header: '',
    cell: ({ row, table }) => {
      const meta = table.options.meta as RecipientsTableMeta
      return (
        <div className="flex items-center justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => meta.onEditRow(row.original)}
            aria-label={`Customize ${row.original.recipient_email || 'recipient'}`}
          >
            <Edit3 className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-destructive"
            onClick={() => meta.onRemoveRow(row.original.id)}
            aria-label={`Remove ${row.original.recipient_email || 'recipient'}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )
    },
  },
]

interface RecipientsPanelProps {
  rows: StudioRecipientRow[]
  rowIssues: Record<string, RowValidationIssue>
  uniqueGroups: string[]
  onAddRecipient: (input: { name: string; email: string; group?: string }) => void
  onUpdateRow: (id: string, patch: Partial<StudioRecipientRow>) => void
  onRemoveRow: (id: string) => void
  onClearRows: () => void
  onImportRows: (rows: StudioRecipientRow[], strategy: 'append' | 'replace') => void
}

export function RecipientsPanel({
  rows,
  rowIssues,
  uniqueGroups,
  onAddRecipient,
  onUpdateRow,
  onRemoveRow,
  onClearRows,
  onImportRows,
}: RecipientsPanelProps) {
  const [search, setSearch] = React.useState('')
  const [groupFilter, setGroupFilter] = React.useState('__all__')
  const [editingRow, setEditingRow] = React.useState<StudioRecipientRow | null>(null)

  // Quick-Add bar state for fast keyboard entry alongside Bulk Paste
  const [quickName, setQuickName] = React.useState('')
  const [quickEmail, setQuickEmail] = React.useState('')
  const [quickGroup, setQuickGroup] = React.useState('')
  const quickNameRef = React.useRef<HTMLInputElement | null>(null)

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!quickEmail.trim()) {
      toast.error('Enter an email address to add.')
      return
    }
    onAddRecipient({
      name: quickName,
      email: quickEmail,
      group: quickGroup || 'default',
    })
    setQuickName('')
    setQuickEmail('')
    setQuickGroup('')
    quickNameRef.current?.focus()
  }

  const filteredRows = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((row) => {
      if (groupFilter !== '__all__' && row.group_tag !== groupFilter) return false
      if (!q) return true
      return (
        row.recipient_email.toLowerCase().includes(q) ||
        row.recipient_name.toLowerCase().includes(q) ||
        row.group_tag.toLowerCase().includes(q)
      )
    })
  }, [rows, search, groupFilter])

  const tableMeta: RecipientsTableMeta = React.useMemo(
    () => ({
      rowIssues,
      onUpdateRow,
      onRemoveRow,
      onEditRow: setEditingRow,
    }),
    [rowIssues, onUpdateRow, onRemoveRow],
  )

  const table = useReactTable({
    data: filteredRows,
    columns: RECIPIENT_COLUMNS,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    meta: tableMeta,
  })

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex flex-col gap-3 space-y-0 pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Users className="h-4 w-4 text-primary" />
            3. Recipients ({rows.length})
          </CardTitle>
          <CardDescription className="text-xs">
            Type recipients one-by-one, paste a list via Bulk Paste / CSV, or customize any row.
          </CardDescription>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <BulkPasteDialog onImport={onImportRows} />
          {rows.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground hover:text-destructive"
              onClick={onClearRows}
            >
              Clear
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-3">
        {/* Quick-Add Form (Type Name + Email + Group and press Enter) */}
        <form
          onSubmit={handleQuickAdd}
          className="grid grid-cols-1 gap-2 rounded-lg border bg-muted/30 p-2.5 sm:grid-cols-12"
        >
          <Input
            ref={quickNameRef}
            aria-label="New recipient name"
            placeholder="Name (e.g. Alok)"
            autoComplete="off"
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            className="h-8 bg-background text-xs sm:col-span-3"
          />
          <Input
            aria-label="New recipient email"
            type="text"
            inputMode="email"
            placeholder="Email (e.g. alok@company.com)"
            autoComplete="off"
            data-lpignore="true"
            data-1p-ignore="true"
            value={quickEmail}
            onChange={(e) => setQuickEmail(e.target.value)}
            className="h-8 bg-background text-xs sm:col-span-5"
          />
          <Input
            aria-label="New recipient group"
            placeholder="Group (optional)"
            autoComplete="off"
            value={quickGroup}
            onChange={(e) => setQuickGroup(e.target.value)}
            className="h-8 bg-background text-xs sm:col-span-2"
          />
          <Button type="submit" size="sm" className="h-8 gap-1 whitespace-nowrap sm:col-span-2">
            <Plus className="h-3.5 w-3.5" />
            Add
          </Button>
        </form>

        {/* Search & Group Filter */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search recipients..."
              autoComplete="off"
              data-lpignore="true"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 pl-8 text-xs"
            />
          </div>
          <Select value={groupFilter} onValueChange={setGroupFilter}>
            <SelectTrigger className="h-8 w-full text-xs sm:w-40">
              <SelectValue placeholder="All groups" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All Groups</SelectItem>
              {uniqueGroups.map((g) => (
                <SelectItem key={g} value={g}>
                  {g}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Editable Recipients Table */}
        <div className="min-h-[340px] max-h-[430px] flex-1 overflow-y-auto overflow-x-hidden rounded-lg border">
          <Table className="w-full table-fixed">
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id}>
                  {hg.headers.map((header) => {
                    const widthClass =
                      header.id === 'recipient_name'
                        ? 'w-[21%]'
                        : header.id === 'recipient_email'
                          ? 'w-[34%]'
                          : header.id === 'group_tag'
                            ? 'w-[17%]'
                            : header.id === 'status'
                              ? 'w-[16%]'
                              : 'w-[12%]'
                    return (
                      <TableHead key={header.id} className={`h-9 px-2 text-xs ${widthClass}`}>
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </TableHead>
                    )
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.length > 0 ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.original.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className="px-2 py-1.5">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={RECIPIENT_COLUMNS.length} className="h-56 text-center">
                    <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                      <UserPlus className="h-7 w-7 opacity-40" />
                      <p className="text-sm font-medium text-foreground">No recipients added yet</p>
                      <p className="max-w-xs text-xs">
                        Type a name &amp; email above and press <strong>Add</strong>, or click{' '}
                        <strong>Bulk Paste / CSV</strong> to import a list.
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      <RecipientOverrideDialog
        key={editingRow?.id ?? 'none'}
        row={editingRow}
        open={editingRow !== null}
        onOpenChange={(open) => {
          if (!open) setEditingRow(null)
        }}
        onSave={onUpdateRow}
      />
    </Card>
  )
}
