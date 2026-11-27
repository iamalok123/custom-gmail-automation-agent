import * as React from 'react'
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { Edit3, Plus, Search, Trash2, Users } from 'lucide-react'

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

interface RecipientsPanelProps {
  rows: StudioRecipientRow[]
  rowIssues: Record<string, RowValidationIssue>
  uniqueGroups: string[]
  onAddRow: () => void
  onUpdateRow: (id: string, patch: Partial<StudioRecipientRow>) => void
  onRemoveRow: (id: string) => void
  onImportRows: (rows: StudioRecipientRow[], strategy: 'append' | 'replace') => void
}

export function RecipientsPanel({
  rows,
  rowIssues,
  uniqueGroups,
  onAddRow,
  onUpdateRow,
  onRemoveRow,
  onImportRows,
}: RecipientsPanelProps) {
  const [search, setSearch] = React.useState('')
  const [groupFilter, setGroupFilter] = React.useState('__all__')
  const [editingRow, setEditingRow] = React.useState<StudioRecipientRow | null>(null)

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

  const columns = React.useMemo<ColumnDef<StudioRecipientRow>[]>(
    () => [
      {
        id: 'recipient_name',
        header: 'Name',
        cell: ({ row }) => (
          <Input
            aria-label={`Name for row ${row.index + 1}`}
            placeholder="Alex Morgan"
            autoComplete="off"
            value={row.original.recipient_name}
            onChange={(e) =>
              onUpdateRow(row.original.id, {
                recipient_name: e.target.value,
                variables: { ...row.original.variables, name: e.target.value },
              })
            }
            className="h-8 w-full px-2 text-xs"
          />
        ),
      },
      {
        id: 'recipient_email',
        header: 'Email',
        cell: ({ row }) => (
          <Input
            aria-label={`Email for row ${row.index + 1}`}
            type="email"
            placeholder="alex@company.com"
            autoComplete="off"
            data-lpignore="true"
            value={row.original.recipient_email}
            onChange={(e) => onUpdateRow(row.original.id, { recipient_email: e.target.value })}
            className="h-8 w-full px-2 text-xs"
          />
        ),
      },
      {
        id: 'group_tag',
        header: 'Group',
        cell: ({ row }) => (
          <Input
            aria-label={`Group for row ${row.index + 1}`}
            placeholder="Company A"
            autoComplete="off"
            value={row.original.group_tag}
            onChange={(e) => onUpdateRow(row.original.id, { group_tag: e.target.value })}
            className="h-8 w-full px-2 text-xs"
          />
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => {
          const issue = rowIssues[row.original.id]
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
            return <Badge variant="destructive">No Subject/Body</Badge>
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
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => setEditingRow(row.original)}
              aria-label={`Customize ${row.original.recipient_email || 'recipient'}`}
            >
              <Edit3 className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive"
              onClick={() => onRemoveRow(row.original.id)}
              disabled={rows.length <= 1}
              aria-label={`Remove ${row.original.recipient_email || 'recipient'}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    [onRemoveRow, onUpdateRow, rowIssues, rows.length],
  )

  const table = useReactTable({
    data: filteredRows,
    columns,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
  })

  return (
    <Card className="flex flex-col">
      <CardHeader className="flex flex-col gap-3 space-y-0 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Users className="h-4 w-4 text-primary" />
            Recipients ({rows.length})
          </CardTitle>
          <CardDescription>
            Edit inline, tag groups, or click the edit icon for custom Subject/Body per user.
          </CardDescription>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <BulkPasteDialog onImport={onImportRows} />
          <Button type="button" size="sm" onClick={onAddRow} className="gap-1.5 whitespace-nowrap">
            <Plus className="h-3.5 w-3.5" />
            Add Row
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Filter by name, email, or group..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 text-sm"
            />
          </div>
          <Select value={groupFilter} onValueChange={setGroupFilter}>
            <SelectTrigger className="w-full sm:w-44">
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

        <div className="max-h-[340px] overflow-y-auto overflow-x-hidden rounded-lg border">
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
                      <TableHead key={header.id} className={`px-2 ${widthClass}`}>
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
                      <TableCell key={cell.id} className="px-2 py-2">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                    No matching recipients.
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
