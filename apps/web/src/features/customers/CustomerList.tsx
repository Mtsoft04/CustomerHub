import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { tableFeatures, useTable } from '@tanstack/react-table'
import type { ColumnDef } from '@tanstack/react-table'
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpRight, ContactRound, Ellipsis, Plus, Settings2, SlidersHorizontal, Trash2 } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { SessionRequest } from '../session/api'
import { Loading, Problem, SectionHeading, usePage } from '../workspaces/PortalUi'
import type { Workspace } from '../workspaces/types'
import { AssignmentEditor, CustomerSettings, type Classification, type Definition, type Owner } from './CustomerSettings'
import { CustomerExport, CustomerImport, CustomerSavedViews, type Match } from './CustomerDataTools'
import { ArchiveDialog, CustomerEditor } from './CustomerDialogs'
import { customerStatuses, customerTypes, segmentLabels, type Customer } from './types'

const features = tableFeatures({})
const columnLabels = {
  code: 'Mã', name: 'Khách hàng', type: 'Loại', status: 'Trạng thái', email: 'Email', phone: 'Điện thoại',
  group: 'Nhóm', source: 'Nguồn', owner: 'Người phụ trách',
  createdAt: 'Ngày tạo', updatedAt: 'Cập nhật', deletedAt: 'Ngày xóa',
} as const
type Column = keyof typeof columnLabels
const defaults: Column[] = ['name', 'code', 'type', 'status', 'email', 'phone', 'group', 'source', 'owner', 'createdAt', 'updatedAt']
const sortable = new Set(['code', 'name', 'status', 'createdAt', 'updatedAt', 'owner'])
const sizes = ['10', '25', '50', '100']
const day = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short' })
const filterLabels = {
  segment: 'Phân khúc', q: 'Tìm kiếm', type: 'Loại', status: 'Trạng thái', industry: 'Ngành',
  missingEmail: 'Email', missingPhone: 'Điện thoại',
  groupId: 'Nhóm', sourceId: 'Nguồn', tagId: 'Thẻ', ownerMembershipId: 'Người phụ trách', unassigned: 'Chưa phân công',
  customFieldId: 'Trường tùy chỉnh', customFieldQuery: 'Giá trị',
  createdFrom: 'Tạo từ', createdTo: 'Tạo đến', updatedFrom: 'Cập nhật từ', updatedTo: 'Cập nhật đến',
} as const
type Filter = keyof typeof filterLabels

interface CustomerRow extends Customer {
  owner: { user: { displayName: string } } | null
  classifications: { classification: { kind: 'GROUP' | 'SOURCE'; name: string } }[]
}

interface CustomerPage {
  items: CustomerRow[]
  page: number
  pageSize: number
  totalItems: number
  totalPages: number
}

export function CustomerStatusBadge({ status }: { status: Customer['status'] }) {
  return <Badge className="crm-status" data-status={status} variant="outline">{customerStatuses[status]}</Badge>
}

export function useInvalidateCustomers(base: string) {
  const client = useQueryClient()
  return () => void client.invalidateQueries({
    predicate: ({ queryKey: [key] }) =>
      typeof key === 'string' && (key === base || key.startsWith(base + '?') || key === base + '/trash' || key.startsWith(base + '/trash?')),
  })
}

function readColumns(key: string): Column[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!Array.isArray(values)) return defaults
    const usable = values.filter((field): field is Column => typeof field === 'string' && Object.hasOwn(columnLabels, field))
    return [...new Set<Column>(['name', ...usable])]
  } catch {
    return defaults
  }
}

function formatCell(row: CustomerRow, field: Column): ReactNode {
  if (field === 'status') return <CustomerStatusBadge status={row.status} />
  if (field === 'type') return customerTypes[row.type]
  if (field === 'owner') return row.owner?.user.displayName ?? '—'
  if (field === 'group' || field === 'source') return row.classifications?.filter(({ classification }) =>
    classification.kind === (field === 'group' ? 'GROUP' : 'SOURCE')).map(({ classification }) => classification.name).join(', ') || '—'
  if (field === 'createdAt' || field === 'updatedAt' || field === 'deletedAt') {
    return row[field] ? day.format(new Date(row[field])) : '—'
  }
  return row[field] ?? '—'
}

function CustomerTable({ rows, columns, base, trash, sort, direction, onSort, canSelect, selected, onSelect, onRestore, onArchive }: {
  rows: CustomerRow[]
  columns: Column[]
  base: string
  trash: boolean
  sort: string
  direction: string
  onSort: (field: Column) => void
  canSelect: boolean
  selected: string[]
  onSelect: (ids: string[]) => void
  onRestore: (id: string) => void
  onArchive: (id: string) => void
}) {
  const all = rows.length > 0 && rows.every(({ id }) => selected.includes(id))
  const visible = trash && !columns.includes('deletedAt') ? [...columns, 'deletedAt' as const] : columns
  const definitions: ColumnDef<typeof features, CustomerRow>[] = visible.map((field) => ({
    id: field, accessorKey: field, header: columnLabels[field],
    cell: ({ row }) => field === 'name' && !trash
      ? <Link to={`${base}/${row.original.id}`}>{row.original.name} <ArrowUpRight size={14} aria-hidden="true" /></Link>
      : formatCell(row.original, field),
  }))
  const table = useTable({ features, columns: definitions, data: rows, getRowId: (row) => row.id })

  return (
    <div className="crm-table-scroll">
      <table className="crm-table crm-customer-table" data-selectable={canSelect || undefined}>
        <caption className="sr-only">{trash ? 'Khách hàng đã xóa' : 'Danh sách khách hàng'}</caption>
        <thead>{table.getHeaderGroups().map((group) => (
          <tr key={group.id}>
            {canSelect && <th className="crm-select-cell" scope="col"><input type="checkbox" aria-label="Chọn cả trang" checked={all}
              onChange={() => onSelect(all ? [] : rows.map(({ id }) => id))} /></th>}
            {group.headers.map((header) => {
              const field = header.column.id as Column
              return <th key={header.id} scope="col" className={field === 'name' ? 'crm-name-cell' : field === 'status' ? '' : 'crm-hide-small'}
                aria-sort={sort === field ? direction === 'asc' ? 'ascending' : 'descending' : undefined}>
                {sortable.has(field) ? <button type="button" className="inline-flex items-center gap-1 text-start" onClick={() => onSort(field)}>
                  <table.FlexRender header={header} />
                  {sort === field && (direction === 'asc' ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />)}
                </button> : <table.FlexRender header={header} />}
              </th>
            })}
            <th scope="col"><span className={trash ? undefined : 'sr-only'}>Thao tác</span></th>
          </tr>
        ))}</thead>
        <tbody>{table.getRowModel().rows.map((row) => (
          <tr key={row.id}>
            {canSelect && <td className="crm-select-cell"><input type="checkbox" aria-label={`Chọn ${row.original.name}`} checked={selected.includes(row.id)}
              onChange={() => onSelect(selected.includes(row.id) ? selected.filter((id) => id !== row.id) : [...selected, row.id])} /></td>}
            {row.getAllCells().map((cell) => cell.column.id === 'name'
              ? <th key={cell.id} className="crm-name-cell" scope="row"><table.FlexRender cell={cell} /></th>
              : <td key={cell.id} className={cell.column.id === 'status' ? '' : 'crm-hide-small'}><table.FlexRender cell={cell} /></td>)}
            {trash ? <td><Button variant="outline" onClick={() => onRestore(row.id)}>Khôi phục</Button></td>
              : <td><DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Thao tác với ${row.original.name}`} />}>
                  <Ellipsis aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem render={<Link to={`${base}/${row.id}`} />}>Mở hồ sơ</DropdownMenuItem>
                  <DropdownMenuItem render={<Link to={`${base}/${row.id}?tab=activity`} />}>Xem tương tác</DropdownMenuItem>
                  {canSelect && <DropdownMenuItem variant="destructive" onClick={() => onArchive(row.id)}>Xóa mềm</DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu></td>}
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}

function SearchField({ value, update }: { value: string; update: (value: string) => void }) {
  const [edit, setEdit] = useState({ source: value, draft: value })
  const draft = edit.source === value ? edit.draft : value
  const onUpdate = useRef(update)
  useEffect(() => { onUpdate.current = update }, [update])
  useEffect(() => {
    if (draft.trim() === value) return
    const timer = setTimeout(() => onUpdate.current(draft.trim()), 350)
    return () => clearTimeout(timer)
  }, [draft, value])

  return <label className="crm-field crm-search"><span>Tìm khách hàng</span>
    <Input name="q" type="search" value={draft} maxLength={120}
      placeholder="Tên, mã, email, điện thoại hoặc mã số thuế" onChange={(event) => setEdit({ source: value, draft: event.target.value })} />
  </label>
}

function dateParam(name: Filter, value: string) {
  if (!value || !/^(created|updated)(From|To)$/.test(name)) return value
  const date = new Date(value + 'T00:00:00')
  if (!Number.isFinite(date.getTime())) return value
  if (name.endsWith('To')) date.setDate(date.getDate() + 1)
  return date.toISOString()
}

function filterValue(name: Filter, value: string) {
  if (name === 'type') return customerTypes[value as Customer['type']] ?? value
  if (name === 'segment') return segmentLabels[value as keyof typeof segmentLabels] ?? value
  if (name === 'status') return customerStatuses[value as Customer['status']] ?? value
  if (name === 'missingEmail' || name === 'missingPhone') return value === 'true' ? 'Chưa có' : 'Đã có'
  return value
}

type Batch = { action: 'DELETE' | 'RESTORE' | 'STATUS'; ids: string[]; status?: Customer['status'] }

export function CustomerList({ workspace, userId, request }: { workspace: Workspace; userId: string; request: SessionRequest }) {
  const base = `/workspaces/${workspace.id}/customers`
  const [search, setSearch] = useSearchParams()
  const navigate = useNavigate()
  const invalidate = useInvalidateCustomers(base)
  const canManage = workspace.role === 'OWNER' || workspace.role === 'ADMIN'
  const trash = canManage && search.get('trash') === '1'
  const [setting, setSetting] = useState(false)
  const [dataTool, setDataTool] = useState<'import' | 'export'>()
  const dataPath = `/workspaces/${workspace.id}/customer-data`
  const [assigning, setAssigning] = useState(false)
  const settingsPath = `/workspaces/${workspace.id}/customer-settings`
  const classifications = usePage<Classification>(request, settingsPath + '/classifications')
  const definitions = usePage<Definition>(request, settingsPath + '/fields')
  const owners = usePage<Owner>(request, settingsPath + '/owners', canManage)
  const classificationList = classifications.data?.pages.flatMap((page) => page.items) ?? []
  const fieldList = definitions.data?.pages.flatMap((page) => page.items) ?? []
  const ownerList = owners.data?.pages.flatMap((page) => page.items) ?? []
  const [creating, setCreating] = useState(false)
  const [selection, setSelection] = useState<{ key: string; ids: string[] }>({ key: '', ids: [] })
  const [batch, setBatch] = useState<Batch | null>(null)
  const [status, setStatus] = useState<Customer['status']>('ACTIVE')
  const [notice, setNotice] = useState('')
  const [mutationError, setMutationError] = useState('')
  const [pending, setPending] = useState(false)
  const preferenceKey = `customerhub.columns.${userId}.${workspace.id}`
  const [columns, setColumns] = useState(() => readColumns(preferenceKey))
  const sort = search.get('sort') ?? 'createdAt'
  const direction = search.get('direction') ?? 'desc'
  const page = search.get('page') ?? '1'
  const size = search.get('pageSize') ?? '25'
  const params = new URLSearchParams({
    sort: sortable.has(sort) ? sort : 'createdAt', direction: direction === 'asc' ? 'asc' : 'desc',
    page: /^\d{1,4}$|^10000$/.test(page) && Number(page) > 0 ? page : '1', pageSize: sizes.includes(size) ? size : '25',
  })
  const active: [Filter, string][] = []
  for (const key of Object.keys(filterLabels) as Filter[]) {
    const value = search.get(key)
    if (value && (!['customFieldId', 'customFieldQuery'].includes(key) || (search.get('customFieldId') && search.get('customFieldQuery')))) {
      active.push([key, value])
      params.set(key, dateParam(key, value))
    }
  }
  const path = `${base}${trash ? '/trash' : ''}?${params}`
  const list = useQuery({
    queryKey: [path], queryFn: ({ signal }) => request<CustomerPage>(path, { signal }),
    placeholderData: keepPreviousData,
  })
  const rows = list.isPlaceholderData ? [] : list.data?.items ?? []
  const selected = selection.key === path ? selection.ids.filter((id) => rows.some((row) => row.id === id)) : []
  const displayedPage = list.data?.page ?? 1
  const totalPages = list.data?.totalPages ?? 0

  function chooseColumns(next: Column[]) {
    setColumns(next)
    try { localStorage.setItem(preferenceKey, JSON.stringify(next)) } catch { /* Preferences are optional. */ }
  }

  function patchParams(patch: Record<string, string>, resetPage = true) {
    setSearch((previous) => {
      const current = new URLSearchParams(previous)
      for (const [key, value] of Object.entries(patch)) {
        if (value) current.set(key, value)
        else current.delete(key)
      }
      if (resetPage) current.delete('page')
      return current
    }, { replace: true })
  }

  function filters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    patchParams(Object.fromEntries((Object.keys(filterLabels) as Filter[]).map((key) => [
      key, String(data.get(key) ?? '').trim(),
    ])))
  }

  async function applyBatch(input: Batch) {
    setNotice('')
    setMutationError('')
    const result = await request<{ processed: number }>(base + '/bulk', { method: 'POST', body: JSON.stringify(input) })
    setSelection({ key: '', ids: [] })
    invalidate()
    setNotice(`Đã cập nhật ${result.processed} khách hàng.`)
  }

  async function updateStatus() {
    setPending(true)
    try {
      await applyBatch({ ids: selected, action: 'STATUS', status })
    } catch {
      setMutationError('Không thể cập nhật các khách hàng đã chọn. Hãy tải lại danh sách rồi thử lại.')
    } finally {
      setPending(false)
    }
  }

  if (setting && canManage) return <CustomerSettings workspaceId={workspace.id} request={request} close={() => {
    setSetting(false)
    void classifications.refetch()
    void definitions.refetch()
  }} />

  return (
    <>
      <Link className="hub-back"  to={`/workspaces/${workspace.id}`}><ArrowLeft aria-hidden="true" size={17} /> {workspace.name}</Link>
      <div className="crm-page-heading">
        <SectionHeading title={trash ? 'Thùng rác khách hàng' : 'Khách hàng'}
          description={!list.isPlaceholderData && list.data ? `${list.data.totalItems.toLocaleString('vi-VN')} khách hàng` : undefined} />
        <div className="crm-inline-actions">
          {canManage && !trash && <>
            <Button variant="outline" onClick={() => setDataTool('import')}>Nhập tệp</Button>
            <Button variant="outline" onClick={() => setDataTool('export')}>Xuất dữ liệu</Button>
          </>}
          {canManage && <Button variant="outline" className="crm-action" onClick={() => setSetting(true)}>
            <Settings2 aria-hidden="true" /> Cấu hình
          </Button>}
          {canManage && <Button variant="outline" className="crm-action" onClick={() => patchParams({ trash: trash ? '' : '1' })}>
            <Trash2 aria-hidden="true" /> {trash ? 'Danh sách đang dùng' : 'Thùng rác'}
          </Button>}
          {!trash && workspace.role !== 'VIEWER' &&
            <Button className="crm-primary" onClick={() => setCreating(true)}><Plus aria-hidden="true" /> Thêm khách hàng</Button>}
        </div>
      </div>
      <form className="crm-panel grid gap-3" onSubmit={filters}>
        <div className="crm-filters mb-0!">
          <SearchField value={search.get('q') ?? ''} update={(q) => patchParams({ q })} />
          <label className="crm-field"><span>Trạng thái</span>
            <select name="status" key={search.get('status') ?? ''} defaultValue={search.get('status') ?? ''}><option value="">Tất cả trạng thái</option>
              {Object.entries(customerStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="crm-field"><span>Loại khách hàng</span>
            <select name="type" key={search.get('type') ?? ''} defaultValue={search.get('type') ?? ''}><option value="">Tất cả loại</option>
              {Object.entries(customerTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <Button className="crm-filter-button" type="submit" variant="outline">Lọc</Button>
        </div>
        <details open={active.some(([name]) => !['q', 'type', 'status'].includes(name)) || undefined}>
          <summary className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm font-medium"><SlidersHorizontal size={17} aria-hidden="true" /> Bộ lọc nâng cao</summary>
          <div className="crm-filters mt-2">
            <label className="crm-field"><span>Ngành</span><Input name="industry" maxLength={100} defaultValue={search.get('industry') ?? ''} /></label>
            {(['missingEmail', 'missingPhone'] as const).map((name) => <label className="crm-field" key={name}>
              <span>{filterLabels[name]}</span><select name={name} key={search.get(name) ?? ''} defaultValue={search.get(name) ?? ''}>
                <option value="">Tất cả</option><option value="true">Chưa có</option><option value="false">Đã có</option></select>
            </label>)}
            <label className="crm-field"><span>Phân khúc</span>
              <select name="segment" key={search.get('segment') ?? ''} defaultValue={search.get('segment') ?? ''}>
                <option value="">Tất cả phân khúc</option>
                {Object.entries(segmentLabels).map(([code, label]) => <option value={code} key={code}>{label}</option>)}
              </select>
            </label>
            {([['groupId', 'GROUP'], ['sourceId', 'SOURCE'], ['tagId', 'TAG']] as const).map(([name, kind]) => (
              <label className="crm-field" key={name}><span>{filterLabels[name]}</span>
                <select name={name} key={search.get(name) ?? ''} defaultValue={search.get(name) ?? ''}>
                  <option value="">Tất cả</option>{classificationList.filter((item) => item.kind === kind).map((item) =>
                    <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>))}
            {canManage && <><label className="crm-field"><span>Người phụ trách</span>
              <select name="ownerMembershipId" key={search.get('ownerMembershipId') ?? ''} defaultValue={search.get('ownerMembershipId') ?? ''}>
                <option value="">Tất cả</option>{ownerList.map((item) => <option key={item.id} value={item.id}>{item.user.displayName}</option>)}
              </select>
            </label><label className="crm-field"><span>Chưa phân công</span>
              <select name="unassigned" key={search.get('unassigned') ?? ''} defaultValue={search.get('unassigned') ?? ''}>
                <option value="">Tất cả</option><option value="true">Chỉ khách hàng chưa phân công</option>
              </select></label></>}
            <label className="crm-field"><span>Trường tùy chỉnh</span>
              <select name="customFieldId" key={search.get('customFieldId') ?? ''} defaultValue={search.get('customFieldId') ?? ''}>
                <option value="">Không lọc</option>{fieldList.filter((item) => !item.archivedAt && item.type !== 'MULTI_SELECT').map((item) =>
                  <option key={item.id} value={item.id}>{item.name}</option>)}
              </select></label>
            <label className="crm-field"><span>Giá trị trường</span><Input name="customFieldQuery" maxLength={400}
              key={search.get('customFieldQuery') ?? ''} defaultValue={search.get('customFieldQuery') ?? ''} /></label>
            {(['createdFrom', 'createdTo', 'updatedFrom', 'updatedTo'] as const).map((name) => <label className="crm-field" key={name}>
              <span>{filterLabels[name]}</span><Input type="date" name={name} key={search.get(name) ?? ''} defaultValue={search.get(name) ?? ''} />
            </label>)}
          </div>
          <div className="crm-inline-actions">
            <Button type="reset" variant="ghost">Bỏ thay đổi bộ lọc</Button>
            {classifications.hasNextPage && <Button type="button" variant="outline" onClick={() => void classifications.fetchNextPage()}>Tải thêm phân loại</Button>}
            {owners.hasNextPage && <Button type="button" variant="outline" onClick={() => void owners.fetchNextPage()}>Tải thêm thành viên</Button>}
            {definitions.hasNextPage && <Button type="button" variant="outline" onClick={() => void definitions.fetchNextPage()}>Tải thêm trường</Button>}
          </div>
        </details>
        {active.length > 0 && <div className="crm-inline-actions">
          {active.map(([name, value]) => <Button variant="outline" key={name} type="button"
            aria-label={`Bỏ bộ lọc ${filterLabels[name]}`} onClick={() => patchParams({ [name]: '' })}>
            {filterLabels[name]} · {(classificationList.find(({ id }) => id === value)?.name ??
              ownerList.find(({ id }) => id === value)?.user.displayName ??
              fieldList.find(({ id }) => id === value)?.name ?? filterValue(name, value))} ×
          </Button>)}
          <Button variant="ghost" type="button" onClick={() => patchParams(Object.fromEntries(active.map(([name]) => [name, ''])))}>
            Xóa bộ lọc
          </Button>
        </div>}
      </form>

      {!trash && <CustomerSavedViews endpoint={dataPath} request={request} query={new URLSearchParams([...active, ['sort', sort], ['direction', direction], ['pageSize', size]])} apply={(query) => setSearch(query)} />}

      <details className="crm-panel">
        <summary className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium"><Settings2 size={17} aria-hidden="true" /> Cài đặt cột</summary>
        <div className="mt-3 grid gap-1">
          {Object.entries(columnLabels).filter(([name]) => name !== 'deletedAt').map(([name, label]) => {
            const field = name as Column
            const index = columns.indexOf(field)
            function move(offset: number) {
              const next = [...columns]
              const target = index + offset
              next[index] = next[target]
              next[target] = field
              chooseColumns(next)
            }
            return <div className="flex items-center gap-2" key={name}>
              <label className="flex min-w-36 items-center gap-2 text-sm">
                <input type="checkbox" checked={index >= 0} disabled={field === 'name'}
                  onChange={() => chooseColumns(index >= 0 ? columns.filter((key) => key !== field) : [...columns, field])} />{label}
              </label>
              {index > 0 && <Button variant="ghost" size="icon" aria-label={`Đưa cột ${label} sang trái`}
                disabled={index <= 1} onClick={() => move(-1)}><ArrowLeft aria-hidden="true" /></Button>}
              {index > 0 && <Button variant="ghost" size="icon" aria-label={`Đưa cột ${label} sang phải`}
                disabled={index >= columns.length - 1} onClick={() => move(1)}><ArrowUpRight aria-hidden="true" /></Button>}
            </div>
          })}
          <Button variant="outline" className="w-fit" onClick={() => chooseColumns(defaults)}>Đặt lại cột</Button>
        </div>
      </details>

      {notice && <p className="hub-notice" role="status">{notice}</p>}
      {mutationError && <Problem text={mutationError} />}
      {selected.length > 0 && <div className="crm-panel crm-inline-actions">
        <strong>Đã chọn {selected.length} khách hàng</strong>
        {!trash && <>
          <label className="crm-field"><span>Trạng thái mới</span>
            <select value={status} onChange={(event) => setStatus(event.target.value as Customer['status'])}>
              {Object.entries(customerStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <Button variant="outline" disabled={pending} onClick={() => void updateStatus()}>Cập nhật trạng thái</Button>
          <Button variant="outline" disabled={pending} onClick={() => setAssigning(true)}>Phân loại đã chọn</Button>
        </>}
        <Button variant={trash ? 'outline' : 'destructive'} disabled={pending}
          onClick={() => setBatch({ ids: selected, action: trash ? 'RESTORE' : 'DELETE' })}>
          {trash ? 'Khôi phục đã chọn' : 'Xóa đã chọn'}
        </Button>
        <Button variant="ghost" onClick={() => setSelection({ key: '', ids: [] })}>Bỏ chọn</Button>
      </div>}

      {(list.isPending || list.isPlaceholderData) && <div className="crm-panel grid gap-2">
        <Loading text="Đang tải khách hàng…" />
        <div className="grid gap-2" aria-hidden="true">{[1, 2, 3].map((row) => <Skeleton className="h-9" key={row} />)}</div>
      </div>}
      {list.isError && <Problem text="Không thể tải khách hàng. Hãy kiểm tra quyền và bộ lọc."
        retry={() => void list.refetch()} />}
      {list.isSuccess && !list.isPlaceholderData && !rows.length && <div className="hub-empty">
        <ContactRound aria-hidden="true" size={25} />
        <h2>{active.length ? 'Không tìm thấy khách hàng phù hợp' : trash ? 'Thùng rác trống' : 'Chưa có khách hàng'}</h2>
      </div>}
      {rows.length > 0 && <>
        <CustomerTable rows={rows} columns={columns} base={base} trash={trash} sort={sort} direction={direction}
          onSort={(field) => patchParams({ sort: field, direction: sort === field && direction === 'asc' ? 'desc' : 'asc' })}
          canSelect={canManage} selected={selected} onSelect={(ids) => setSelection({ key: path, ids })}
          onRestore={(id) => setBatch({ action: 'RESTORE', ids: [id] })}
          onArchive={(id) => setBatch({ action: 'DELETE', ids: [id] })} />
        <nav className="mt-3 flex flex-wrap items-center gap-2" aria-label="Phân trang khách hàng">
          <label className="crm-field"><span>Số dòng mỗi trang</span>
            <select value={list.data?.pageSize ?? 25} onChange={(event) => patchParams({ pageSize: event.target.value })}>
              {sizes.map((limit) => <option value={limit} key={limit}>{limit}</option>)}
            </select>
          </label>
          <Button variant="outline" disabled={displayedPage <= 1} onClick={() => patchParams({ page: String(displayedPage - 1) }, false)}>Trang trước</Button>
          <p className="text-sm" aria-live="polite">Trang {displayedPage} / {totalPages}</p>
          <Button variant="outline" disabled={displayedPage >= totalPages} onClick={() => patchParams({ page: String(displayedPage + 1) }, false)}>Trang sau</Button>
        </nav>
      </>}

      {dataTool === 'import' && <CustomerImport endpoint={dataPath} request={request} close={() => setDataTool(undefined)} refresh={invalidate} />}
      {dataTool === 'export' && <CustomerExport endpoint={dataPath} request={request} close={() => setDataTool(undefined)}
        selected={selected} definitions={fieldList} filters={Object.fromEntries(params)} />}
      {creating && <CustomerEditor close={() => setCreating(false)} check={async ({ name, legalName, email, phone, taxCode }) =>
        (await request<Match[]>(dataPath + '/duplicates', { method: 'POST', body: JSON.stringify({ name, legalName, email, phone, taxCode }) }))
          .map(({ name, code }) => `${name} (${code})`)} save={async (data) => {
        const record = await request<Customer>(base, { method: 'POST', body: JSON.stringify(data) })
        invalidate()
        void navigate(`${base}/${record.id}`)
      }} />}
      {assigning && <AssignmentEditor request={request} workspaceId={workspace.id} close={() => setAssigning(false)}
        save={async (data) => {
          await request(settingsPath + '/bulk-assignment', { method: 'POST', body: JSON.stringify({ ...data, ids: selected }) })
          setSelection({ key: '', ids: [] })
          invalidate()
          setNotice('Đã cập nhật phân loại.')
        }} />}
      {batch && <ArchiveDialog title={batch.action === 'RESTORE' ? 'Khôi phục khách hàng?' : 'Xóa khách hàng?'}
        description={batch.action === 'RESTORE'
          ? `${batch.ids.length} khách hàng sẽ xuất hiện lại trong danh sách đang dùng.`
          : `${batch.ids.length} khách hàng sẽ được chuyển vào thùng rác và có thể khôi phục.`}
        confirmLabel={batch.action === 'RESTORE' ? 'Khôi phục' : undefined}
        close={() => setBatch(null)} archive={() => applyBatch(batch)} />}
    </>
  )
}
