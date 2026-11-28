import { useState } from 'react'
import type { FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, GripVertical, History, Plus, Settings2 } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { RecordEditor } from '../customers/CustomerDialogs'
import type { SessionRequest } from '../session/api'
import { Loading, MoreButton, Problem, SectionHeading, usePage } from '../workspaces/PortalUi'
import type { Workspace } from '../workspaces/types'
import '../customers/customers.css'
import './sales.css'

type Stage = { key: string; name: string; kind: 'OPEN' | 'WON' | 'LOST'; position: number; probability: number; count: number }
type Customer = { id: string; name: string; code: string; status: string }
type Opportunity = { id: string; title: string; amount: string; currency: string; expectedCloseOn: string | null; notes: string | null;
  version: number; stageKey: string; customer: Customer }
type Movement = { id: string; occurredAt: string; fromStage: Stage | null; toStage: Stage }
type Forecast = { total: number; open: number; undated: number; won: number; lost: number; winRate: number | null;
  range: { from: string; to: string }; currencies: { currency: string; expected: string; weighted: string; wonAmount: string }[] }

const day = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'UTC' })
const timestamp = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
function date(value: string) { return day.format(new Date(value + 'T00:00:00Z')) }
function money(value: string, currency: string) {
  const [whole, decimal] = value.split('.')
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${decimal && decimal !== '00' ? ',' + decimal : ''} ${currency}`
}
function json(body: unknown, method = 'POST') { return { method, body: JSON.stringify(body) } }
const stale = 'Cơ hội vừa được cập nhật. Đóng cửa sổ và tải lại bảng trước khi thử lại.'

function OpportunityEditor({ base, stages, customer, existing, request, close, save }: {
  base: string; stages: Stage[]; customer?: Customer; existing?: Opportunity; request: SessionRequest; close: () => void
  save: (input: Record<string, unknown>) => Promise<void>
}) {
  const [input, setInput] = useState('')
  const [term, setTerm] = useState('')
  const lookup = useQuery({
    queryKey: [base, 'sales-lookup', term],
    queryFn: ({ signal }) => request<{ items: Customer[] }>(base + '?' + new URLSearchParams({ q: term, page: '1', pageSize: '25' }), { signal }),
    enabled: !!term && !existing,
  })
  const options = lookup.data?.items ?? []
  return <RecordEditor title={existing ? 'Sửa cơ hội' : 'Tạo cơ hội'} description={existing
    ? `Khách hàng ${existing.customer.name}` : 'Chọn hồ sơ khách hàng, giai đoạn và giá trị dự kiến.'}
    close={close} conflict={stale} save={async (form) => {
      await save({
        title: String(form.get('title') ?? '').trim(), amount: String(form.get('amount') ?? '').trim(),
        currency: String(form.get('currency') ?? '').trim().toUpperCase(), expectedCloseOn: form.get('expectedCloseOn') || null,
        notes: String(form.get('notes') ?? '').trim() || null,
        ...(existing ? { version: existing.version } : { customerId: form.get('customerId'), stageKey: form.get('stageKey') }),
      })
    }}>
    {!existing && <>
      <label className="crm-field"><span>Tên hoặc mã khách hàng</span><Input value={input} onChange={(event) => setInput(event.target.value)} maxLength={120} /></label>
      <Button type="button" variant="outline" className="self-end" disabled={!input.trim()} onClick={() => {
        if (term === input.trim()) void lookup.refetch()
        else setTerm(input.trim())
      }}>Tìm hồ sơ</Button>
      {term && lookup.isPending && <Loading text="Đang tìm khách hàng…" />}
      {lookup.isError && <Problem text="Không thể tìm khách hàng." retry={() => void lookup.refetch()} />}
      {lookup.isSuccess && !options.length && <p className="hub-muted">Không tìm thấy hồ sơ phù hợp.</p>}
      <label className="crm-field"><span>Khách hàng</span><select name="customerId" defaultValue={customer?.id ?? ''} required key={term}>
        <option value="">Chọn khách hàng</option>
        {customer && !options.some(({ id }) => id === customer.id) && <option value={customer.id}>{customer.name} · {customer.code}</option>}
        {options.map(({ id, name, code }) => <option value={id} key={id}>{name} · {code}</option>)}
      </select></label>
      <label className="crm-field"><span>Giai đoạn ban đầu</span><select name="stageKey" required>
        {stages.filter(({ kind }) => kind === 'OPEN').map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
      </select></label>
    </>}
    <label className="crm-field crm-field-wide"><span>Tên cơ hội</span><Input name="title" defaultValue={existing?.title ?? ''} required maxLength={160} /></label>
    <label className="crm-field"><span>Giá trị dự kiến</span><Input name="amount" inputMode="decimal" pattern="[0-9]{1,16}(\.[0-9]{1,2})?"
      title="Dùng dấu chấm cho phần thập phân" defaultValue={existing?.amount ?? ''} required /></label>
    <label className="crm-field"><span>Mã tiền tệ</span><Input name="currency" pattern="[A-Z]{3}" maxLength={3} defaultValue={existing?.currency ?? 'VND'} required /></label>
    <label className="crm-field"><span>Ngày dự kiến chốt</span><Input name="expectedCloseOn" type="date" defaultValue={existing?.expectedCloseOn ?? ''} /></label>
    <label className="crm-field crm-field-wide"><span>Ghi chú</span><Textarea name="notes" maxLength={2000} defaultValue={existing?.notes ?? ''} /></label>
  </RecordEditor>
}

function MovementHistory({ endpoint, item, request, close }: { endpoint: string; item: Opportunity; request: SessionRequest; close: () => void }) {
  const history = usePage<Movement>(request, `${endpoint}/opportunities/${item.id}/history`)
  const rows = history.data?.pages.flatMap((page) => page.items) ?? []
  return <Dialog open onOpenChange={(open) => { if (!open) close() }}>
    <DialogContent className="crm-dialog" showCloseButton={false}>
      <DialogHeader><DialogTitle>Lịch sử giai đoạn</DialogTitle><DialogDescription>{item.title}</DialogDescription></DialogHeader>
      <div className="w-full max-h-[50vh] overflow-auto">
        {history.isPending && <Loading text="Đang tải lịch sử…" />}
        {history.isError && <Problem text="Không thể tải lịch sử." retry={() => void (history.isFetchNextPageError ? history.fetchNextPage() : history.refetch())} />}
        {history.isSuccess && !rows.length && <p className="hub-muted">Chưa có thay đổi giai đoạn.</p>}
        <ol className="grid gap-2">{rows.map(({ id, occurredAt, fromStage, toStage }) => <li className="sales-lead" key={id}>
          <strong>{fromStage ? `${fromStage.name} → ${toStage.name}` : `Tạo ở ${toStage.name}`}</strong>
          <time className="hub-muted" dateTime={occurredAt}>{timestamp.format(new Date(occurredAt))}</time>
        </li>)}</ol>
        {history.hasNextPage && <MoreButton pending={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()} />}
      </div>
      <DialogFooter><DialogClose render={<Button variant="outline" />}>Đóng</DialogClose></DialogFooter>
    </DialogContent>
  </Dialog>
}

function StageColumn({ stage, endpoint, base, customerId, request, canWrite, dragging, onDrag, onDrop, onEdit, onMove, onHistory }: {
  stage: Stage; endpoint: string; base: string; customerId: string | null; request: SessionRequest; canWrite: boolean
  dragging: Opportunity | null; onDrag: (item: Opportunity | null) => void; onDrop: () => void
  onEdit: (item: Opportunity) => void; onMove: (item: Opportunity) => void; onHistory: (item: Opportunity) => void
}) {
  const params = new URLSearchParams({ stageKey: stage.key, ...(customerId ? { customerId } : {}) })
  const listing = usePage<Opportunity>(request, endpoint + '/opportunities?' + params, stage.count > 0)
  const rows = stage.count > 0 ? listing.data?.pages.flatMap((page) => page.items) ?? [] : []
  const accepts = canWrite && !!dragging && dragging.stageKey !== stage.key
  return <section className="sales-column" data-kind={stage.kind} data-drop-target={accepts || undefined} aria-label={stage.name}
    onDragOver={(event) => { if (accepts) { event.preventDefault(); event.dataTransfer.dropEffect = 'move' } }}
    onDrop={(event) => { if (accepts) { event.preventDefault(); onDrop() } }}>
    <header className="sales-column-heading">
      <h2>{stage.name}</h2><Badge variant="outline">{stage.count}</Badge>
      {stage.kind === 'OPEN' && <p className="hub-muted">Xác suất {stage.probability}%</p>}
    </header>
    {!stage.count && <p className="sales-empty">Chưa có cơ hội</p>}
    {stage.count > 0 && listing.isPending && <Loading text="Đang tải cơ hội…" />}
    {listing.isError && <Problem text="Không thể tải cơ hội." retry={() => void (listing.isFetchNextPageError ? listing.fetchNextPage() : listing.refetch())} />}
    <ul className="grid gap-2">{rows.map((item) => <li className="sales-card" key={item.id}
      draggable={canWrite} onDragStart={(event) => {
        if (!canWrite) return
        event.dataTransfer.setData('text/plain', item.id)
        event.dataTransfer.effectAllowed = 'move'
        onDrag(item)
      }} onDragEnd={() => onDrag(null)}>
      <div className="sales-card-title"><strong>{item.title}</strong>{canWrite && <GripVertical size={16} aria-hidden="true" />}</div>
      <Link to={`${base}/${item.customer.id}`} className="hub-back mb-0!">{item.customer.name}</Link>
      <p className="sales-amount">{money(item.amount, item.currency)}</p>
      <p className="hub-muted">{item.expectedCloseOn ? `Dự kiến chốt ${date(item.expectedCloseOn)}` : 'Chưa có ngày dự kiến chốt'}</p>
      {item.notes && <p className="hub-muted line-clamp-2">{item.notes}</p>}
      <div className="crm-inline-actions">
        {canWrite && <>
          <Button variant="outline" size="sm" onClick={() => onMove(item)}>Chuyển</Button>
          <Button variant="ghost" size="sm" onClick={() => onEdit(item)}>Sửa</Button>
        </>}
        <Button variant="ghost" size="icon-sm" aria-label={`Lịch sử ${item.title}`} onClick={() => onHistory(item)}><History aria-hidden="true" /></Button>
      </div>
    </li>)}</ul>
    {listing.hasNextPage && stage.count > 0 && <MoreButton pending={listing.isFetchingNextPage} onClick={() => void listing.fetchNextPage()} />}
  </section>
}

function SalesForecast({ endpoint, customerId, request }: { endpoint: string; customerId: string | null; request: SessionRequest }) {
  const [span, setSpan] = useState<{ from: string; to: string }>()
  const params = new URLSearchParams({ ...span, ...(customerId ? { customerId } : {}) })
  const query = useQuery({ queryKey: [endpoint + '/forecast', params.toString()],
    queryFn: ({ signal }) => request<Forecast>(endpoint + '/forecast?' + params, { signal }) })
  const report = query.data
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setSpan({ from: String(data.get('from')), to: String(data.get('to')) })
  }
  return <section className="crm-panel" aria-label="Dự báo và tỷ lệ chốt">
    <div className="crm-panel-heading"><h2>Dự báo và tỷ lệ chốt</h2></div>
    <form className="crm-inline-actions" onSubmit={apply} key={report?.range.from + ':' + (report?.range.to ?? '')}>
      <label className="crm-field"><span>Từ ngày</span><Input name="from" type="date" defaultValue={report?.range.from ?? span?.from} required /></label>
      <label className="crm-field"><span>Đến ngày</span><Input name="to" type="date" defaultValue={report?.range.to ?? span?.to} required /></label>
      <Button type="submit" variant="outline" className="self-end">Áp dụng kỳ</Button>
    </form>
    {query.isPending && <Loading text="Đang tính dự báo…" />}
    {query.isError && <Problem text="Không thể tính dự báo. Hãy kiểm tra khoảng ngày, tối đa 366 ngày." retry={() => void query.refetch()} />}
    {report && <>
      <dl className="crm-information my-3">
        <div><dt>Cơ hội đang mở</dt><dd>{report.open}</dd></div>
        <div><dt>Thắng trong kỳ</dt><dd>{report.won}</dd></div>
        <div><dt>Mất trong kỳ</dt><dd>{report.lost}</dd></div>
        <div><dt>Tỷ lệ chốt</dt><dd>{report.winRate === null ? 'Chưa có cơ hội đã chốt' : `${report.winRate.toLocaleString('vi-VN')}%`}</dd></div>
      </dl>
      {!!report.undated && <p className="hub-muted mb-2">{report.undated} cơ hội chưa có ngày dự kiến chốt và nằm ngoài dự báo theo kỳ.</p>}
      {report.currencies.length ? <div className="crm-table-scroll"><table className="crm-table">
        <thead><tr>{['Tiền tệ', 'Giá trị đang mở', 'Dự báo theo xác suất', 'Giá trị đã thắng'].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{report.currencies.map(({ currency, expected, weighted, wonAmount }) => <tr key={currency}>
          <th scope="row">{currency}</th><td>{money(expected, currency)}</td><td>{money(weighted, currency)}</td><td>{money(wonAmount, currency)}</td>
        </tr>)}</tbody>
      </table></div> : <p className="hub-muted">Chưa có giá trị dự báo hoặc giá trị thắng trong kỳ đã chọn.</p>}
      <p className="hub-muted mt-2">Dự báo = giá trị đang mở × xác suất giai đoạn. Tỷ lệ chốt = số thắng / tổng số thắng và mất trong kỳ.</p>
    </>}
  </section>
}

function LeadList({ base, request, onStart }: { base: string; request: SessionRequest; onStart?: (customer: Customer) => void }) {
  const leads = usePage<Customer>(request, base + '?status=LEAD')
  const rows = leads.data?.pages.flatMap((page) => page.items) ?? []
  return <section className="crm-panel" aria-label="Khách hàng tiềm năng">
    <div className="crm-panel-heading"><h2>Khách hàng tiềm năng</h2><Link className="hub-back mb-0!" to={base + '?status=LEAD'}>Quản lý khách hàng tiềm năng</Link></div>
    {leads.isPending && <Loading text="Đang tải khách hàng tiềm năng…" />}
    {leads.isError && <Problem text="Không thể tải danh sách." retry={() => void (leads.isFetchNextPageError ? leads.fetchNextPage() : leads.refetch())} />}
    {leads.isSuccess && !rows.length && <p className="hub-muted">Chưa có khách hàng ở trạng thái tiềm năng.</p>}
    <ul className="grid gap-2">{rows.map((customer) => <li className="sales-lead" key={customer.id}>
      <div><Link to={`${base}/${customer.id}`} className="hub-back mb-0!">{customer.name}</Link><p className="hub-muted">{customer.code}</p></div>
      {onStart && <Button variant="outline" onClick={() => onStart(customer)}>Tạo cơ hội</Button>}
    </li>)}</ul>
    {leads.hasNextPage && <MoreButton pending={leads.isFetchingNextPage} onClick={() => void leads.fetchNextPage()} />}
  </section>
}

function SalesPage({ workspace, request }: { workspace: Workspace; request: SessionRequest }) {
  const [search, setSearch] = useSearchParams()
  const customerId = search.get('customerId')
  const view = search.get('view') ?? 'board'
  const base = `/workspaces/${workspace.id}/customers`
  const endpoint = `/workspaces/${workspace.id}/sales`
  const cache = useQueryClient()
  const canWrite = workspace.role !== 'VIEWER'
  const canManage = ['OWNER', 'ADMIN'].includes(workspace.role)
  const [editing, setEditing] = useState<{ customer?: Customer; existing?: Opportunity }>()
  const [moving, setMoving] = useState<{ item: Opportunity; stageKey?: string }>()
  const [dragging, setDragging] = useState<Opportunity | null>(null)
  const [history, setHistory] = useState<Opportunity>()
  const [settings, setSettings] = useState(false)
  const [stageEditing, setStageEditing] = useState<Stage | 'new'>()
  const board = useQuery({ queryKey: [endpoint + '/board', customerId],
    queryFn: ({ signal }) => request<Stage[]>(endpoint + '/board' + (customerId ? '?' + new URLSearchParams({ customerId }) : ''), { signal }) })
  const selectedCustomer = useQuery({ queryKey: [base, 'sales-customer', customerId],
    queryFn: ({ signal }) => request<Customer>(base + '/' + encodeURIComponent(customerId ?? ''), { signal }),
    enabled: Boolean(customerId),
  })
  const stages = board.data ?? []
  const refresh = () => void cache.invalidateQueries({
    predicate: ({ queryKey: [key] }) => typeof key === 'string' && key.startsWith(endpoint + '/'),
  })

  function show(next: string) {
    const params = new URLSearchParams(search)
    if (next === 'board') params.delete('view')
    else params.set('view', next)
    setSearch(params)
  }

  return <div className="sales-page">
    <Link to={`/workspaces/${workspace.id}`} className="hub-back"><ArrowLeft size={17} aria-hidden="true" /> {workspace.name}</Link>
    <div className="crm-page-heading"><SectionHeading title="Sales Pipeline" description="Cơ hội, giai đoạn bán hàng và dự báo doanh thu." />
      <div className="crm-inline-actions">
        {canManage && <Button variant="outline" aria-expanded={settings} onClick={() => setSettings(!settings)}><Settings2 aria-hidden="true" /> Giai đoạn</Button>}
        {canWrite && <Button className="crm-primary" disabled={!stages.length || (!!customerId && !selectedCustomer.data)} onClick={() => setEditing({ customer: selectedCustomer.data })}><Plus aria-hidden="true" /> Thêm cơ hội</Button>}
      </div>
    </div>
    <nav className="crm-inline-actions" aria-label="Màn hình bán hàng">
      {[['board', 'Bảng Kanban'], ['leads', 'Tiềm năng'], ['forecast', 'Dự báo']].map(([key, label]) => <Button key={key}
        variant={view === key ? 'default' : 'outline'} aria-pressed={view === key} onClick={() => show(key)}>{label}</Button>)}
      {customerId && selectedCustomer.data && <Badge variant="outline">{selectedCustomer.data.name}</Badge>}
      {customerId && <Button variant="ghost" onClick={() => {
        const params = new URLSearchParams(search)
        params.delete('customerId')
        setSearch(params)
      }}>Xem mọi khách hàng</Button>}
    </nav>
    {settings && canManage && <section className="crm-panel" aria-label="Cấu hình giai đoạn">
      <div className="crm-panel-heading"><h2>Cấu hình giai đoạn</h2><Button variant="outline" disabled={stages.length >= 15}
        onClick={() => setStageEditing('new')}>Thêm giai đoạn</Button></div>
      <ul className="grid gap-2">{stages.map((stage) => <li className="sales-lead" key={stage.key}>
        <span>{stage.name} · {stage.probability}%</span><Button variant="ghost" onClick={() => setStageEditing(stage)}>Sửa {stage.name}</Button>
      </li>)}</ul>
    </section>}
    {board.isError && <Problem text="Không thể tải bảng bán hàng hoặc hồ sơ ngoài phạm vi." retry={() => void board.refetch()} />}
    {view === 'forecast' && <SalesForecast key={customerId} endpoint={endpoint} customerId={customerId} request={request} />}
    {view === 'leads' && <LeadList base={base} request={request} onStart={canWrite && stages.length ? (customer) => setEditing({ customer }) : undefined} />}
    {view === 'board' && <>
      {board.isPending && <Loading text="Đang tải bảng bán hàng…" />}
      {stages.length > 0 && <div className="sales-board" role="region" aria-label="Bảng Kanban cơ hội" tabIndex={0}>
        {stages.map((stage) => <StageColumn key={stage.key} stage={stage} endpoint={endpoint} base={base} customerId={customerId}
          request={request} canWrite={canWrite} dragging={dragging} onDrag={setDragging}
          onDrop={() => { if (dragging) setMoving({ item: dragging, stageKey: stage.key }); setDragging(null) }}
          onEdit={(existing) => setEditing({ existing })} onMove={(item) => setMoving({ item })} onHistory={setHistory} />)}
      </div>}
    </>}
    {editing && <OpportunityEditor base={base} stages={stages} customer={editing.customer} existing={editing.existing}
      request={request} close={() => setEditing(undefined)} save={async (data) => {
        await request(endpoint + '/opportunities' + (editing.existing ? '/' + editing.existing.id : ''),
          json(data, editing.existing ? 'PATCH' : 'POST'))
        refresh()
      }} />}
    {moving && <RecordEditor title="Chuyển giai đoạn" description={moving.item.title} conflict={stale}
      close={() => setMoving(undefined)} save={async (data) => {
        await request(`${endpoint}/opportunities/${moving.item.id}/stage`, json({
          stageKey: data.get('stageKey'), version: moving.item.version,
        }, 'PATCH'))
        refresh()
      }}>
      <label className="crm-field crm-field-wide"><span>Giai đoạn mới</span><select name="stageKey" defaultValue={moving.stageKey ?? ''} required>
        <option value="">Chọn giai đoạn</option>
        {stages.filter(({ key }) => key !== moving.item.stageKey).map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
      </select></label>
    </RecordEditor>}
    {history && <MovementHistory endpoint={endpoint} item={history} request={request} close={() => setHistory(undefined)} />}
    {stageEditing && <RecordEditor title={stageEditing === 'new' ? 'Thêm giai đoạn' : 'Sửa giai đoạn'}
      description="Xác suất của giai đoạn mở được dùng để tính dự báo doanh thu." close={() => setStageEditing(undefined)}
      save={async (form) => {
        const probability = form.get('probability')
        await request(endpoint + '/stages' + (stageEditing === 'new' ? '' : '/' + stageEditing.key), json({
          name: form.get('name'), ...(probability !== null ? { probability: Number(probability) } : {}),
        }, stageEditing === 'new' ? 'POST' : 'PATCH'))
        refresh()
      }}>
      <label className="crm-field"><span>Tên giai đoạn</span><Input name="name" required maxLength={80} defaultValue={stageEditing === 'new' ? '' : stageEditing.name} /></label>
      {(stageEditing === 'new' || stageEditing.kind === 'OPEN') && <label className="crm-field"><span>Xác suất (%)</span>
        <Input type="number" min={0} max={100} name="probability" required defaultValue={stageEditing === 'new' ? 0 : stageEditing.probability} />
      </label>}
    </RecordEditor>}
  </div>
}

export function SalesRoute({ request }: { request: SessionRequest }) {
  const { workspaceId = '' } = useParams()
  const workspace = useQuery({ queryKey: ['workspace', workspaceId],
    queryFn: ({ signal }) => request<Workspace>(`/workspaces/${encodeURIComponent(workspaceId)}`, { signal }) })
  if (workspace.isPending) return <Loading text="Đang mở workspace…" />
  if (workspace.isError) return <Problem text="Không thể mở workspace." retry={() => void workspace.refetch()} />
  return <SalesPage key={workspaceId} workspace={workspace.data} request={request} />
}
