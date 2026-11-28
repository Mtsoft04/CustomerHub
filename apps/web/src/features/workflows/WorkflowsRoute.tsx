import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ArchiveDialog, RecordEditor } from '../customers/CustomerDialogs'
import { customerStatuses, customerTypes } from '../customers/types'
import { ApiError, type SessionRequest } from '../session/api'
import { Loading, MoreButton, Problem, SectionHeading, usePage } from '../workspaces/PortalUi'
import type { Workspace } from '../workspaces/types'
import '../customers/customers.css'
import './workflows.css'

const triggers = { CUSTOMER_CREATED: 'Khi tạo khách hàng', CUSTOMER_STATUS_CHANGED: 'Khi đổi trạng thái khách hàng',
  SALES_STAGE_CHANGED: 'Khi chuyển giai đoạn bán hàng', MANUAL: 'Chạy thủ công' } as const
const actions = { ASSIGN_OWNER: 'Phân công khách hàng', SET_STATUS: 'Đổi trạng thái khách hàng',
  CREATE_TASK: 'Tạo công việc', REMIND: 'Tạo lời nhắc chăm sóc' } as const
type Trigger = keyof typeof triggers
type ActionKind = keyof typeof actions
type Action = { kind: ActionKind; title?: string; delayHours?: number; membershipId?: string; replace?: boolean; status?: string }
type Rule = { id: string; name: string; trigger: Trigger; conditions: { customerStatus?: string; customerType?: string; salesStage?: string };
  actions: Action[]; enabled: boolean; revision: number }
type Options = { members: { id: string; user: { displayName: string } }[]; stages: { key: string; name: string }[] }
type Customer = { id: string; name: string; code: string }
type Run = { id: string; rule: { name: string; trigger: Trigger; revision: number }; customer: Customer & { deletedAt: string | null };
  state: 'QUEUED' | 'SUCCEEDED' | 'SKIPPED' | 'FAILED'; attempts: number; outcome: string | null; createdAt: string; nextAttemptAt: string }
type Reminder = { id: string; title: string; dueAt: string; completedAt: string | null; customer: Customer; due: boolean }

const labels = { QUEUED: 'Đang chờ', SUCCEEDED: 'Hoàn tất', SKIPPED: 'Bỏ qua', FAILED: 'Thất bại' }
const outcomes: Record<string, string> = {
  RULE_DISABLED: 'Quy tắc đã tắt', RULE_ACTOR_UNAVAILABLE: 'Người cấu hình không còn quyền chạy',
  CUSTOMER_UNAVAILABLE: 'Hồ sơ đã được gộp hoặc xóa', ASSIGNEE_UNAVAILABLE: 'Người được phân công không còn khả dụng',
  EXECUTION_ERROR: 'Lỗi khi thực thi', NO_CHANGE: 'Dữ liệu đã khớp với quy tắc', CONDITION_NOT_MET: 'Điều kiện chưa khớp',
}
const fmt = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
function date(value: string) { return fmt.format(new Date(value)) }
function send(body: unknown, method = 'POST') { return { method, body: JSON.stringify(body) } }

function RuleEditor({ existing, options, close, save }: {
  existing?: Rule; options: Options; close: () => void; save: (value: unknown) => Promise<void>
}) {
  const [trigger, setTrigger] = useState<Trigger>(existing?.trigger ?? 'CUSTOMER_CREATED')
  const [steps, setSteps] = useState(() => (existing?.actions ?? [{ kind: 'CREATE_TASK' } as Action])
    .map((action) => ({ id: crypto.randomUUID(), ...action })))

  function shift(index: number, direction: number) {
    setSteps((current) => {
      const next = [...current]
      const other = index + direction
      next[index] = current[other]
      next[other] = current[index]
      return next
    })
  }

  return <RecordEditor title={existing ? 'Sửa quy tắc' : 'Thêm quy tắc'}
    description="Chọn sự kiện, điều kiện tùy chọn và các hành động theo thứ tự thực thi."
    close={close} conflict="Quy tắc vừa được cập nhật. Tải lại trước khi lưu thay đổi." save={async (form) => {
      const conditions = Object.fromEntries(['customerStatus', 'customerType', 'salesStage'].flatMap((key) => {
        const value = form.get(key)
        return value ? [[key, value]] : []
      }))
      await save({ name: form.get('name'), trigger, conditions, actions: steps.map(({ kind, id }) => {
        if (kind === 'ASSIGN_OWNER') return { kind, membershipId: form.get(id + '-owner'), replace: form.has(id + '-replace') }
        if (kind === 'SET_STATUS') return { kind, status: form.get(id + '-status') }
        return { kind, title: form.get(id + '-title'), delayHours: Number(form.get(id + '-hours')) }
      }), ...(existing ? { revision: existing.revision } : { enabled: form.has('enabled') }) })
    }}>
    <label className="crm-field"><span>Tên quy tắc</span><Input name="name" required maxLength={100} defaultValue={existing?.name ?? ''} /></label>
    <label className="crm-field"><span>Sự kiện</span><select value={trigger} onChange={(event) => setTrigger(event.target.value as Trigger)}>
      {Object.entries(triggers).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    <h3 className="crm-field-wide text-sm font-semibold">Điều kiện</h3>
    <label className="crm-field"><span>Trạng thái của khách hàng</span><select name="customerStatus" defaultValue={existing?.conditions.customerStatus ?? ''}>
      <option value="">Bất kỳ</option>{Object.entries(customerStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    <label className="crm-field"><span>Loại khách hàng</span><select name="customerType" defaultValue={existing?.conditions.customerType ?? ''}>
      <option value="">Bất kỳ</option>{Object.entries(customerTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    {trigger === 'SALES_STAGE_CHANGED' && <label className="crm-field"><span>Giai đoạn đích</span><select name="salesStage" defaultValue={existing?.conditions.salesStage ?? ''}>
      <option value="">Bất kỳ</option>{options.stages.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
    </select></label>}
    <h3 className="crm-field-wide text-sm font-semibold">Hành động theo thứ tự</h3>
    {steps.map((step, index) => <fieldset key={step.id} className="crm-field-wide workflow-step">
      <legend className="text-sm font-medium">Bước {index + 1}</legend>
      <div className="crm-inline-actions">
        <label className="crm-field"><span>Hành động</span><select value={step.kind} onChange={(event) => {
          setSteps((current) => current.map((item) => item.id === step.id ? { id: step.id, kind: event.target.value as ActionKind } : item))
        }}>{Object.entries(actions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <Button type="button" variant="ghost" size="icon" disabled={index === 0} aria-label={`Đưa bước ${index + 1} lên`} onClick={() => shift(index, -1)}><ArrowUp aria-hidden="true" /></Button>
        <Button type="button" variant="ghost" size="icon" disabled={index === steps.length - 1} aria-label={`Đưa bước ${index + 1} xuống`} onClick={() => shift(index, 1)}><ArrowDown aria-hidden="true" /></Button>
        <Button type="button" variant="ghost" size="icon" disabled={steps.length === 1} aria-label={`Xóa bước ${index + 1}`}
          onClick={() => setSteps((current) => current.filter(({ id }) => id !== step.id))}><Trash2 aria-hidden="true" /></Button>
      </div>
      {step.kind === 'ASSIGN_OWNER' ? <>
        <label className="crm-field"><span>Người được phân công</span><select name={step.id + '-owner'} defaultValue={step.membershipId ?? ''} required>
          <option value="">Chọn thành viên</option>{options.members.map(({ id, user }) => <option key={id} value={id}>{user.displayName}</option>)}
        </select></label>
        <label className="crm-check"><input name={step.id + '-replace'} type="checkbox" defaultChecked={step.replace ?? false} /> Thay người phụ trách hiện tại</label>
      </> : step.kind === 'SET_STATUS' ? <label className="crm-field"><span>Trạng thái mới</span><select name={step.id + '-status'} defaultValue={step.status ?? 'ACTIVE'}>
        {Object.entries(customerStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label> : <div className="crm-fields" key={step.kind}>
        <label className="crm-field"><span>Tiêu đề bước</span><Input name={step.id + '-title'} maxLength={160} defaultValue={step.title ?? ''} required /></label>
        <label className="crm-field"><span>Đến hạn sau (giờ)</span><Input name={step.id + '-hours'} type="number" min={0} max={720} defaultValue={step.delayHours ?? 0} required /></label>
      </div>}
    </fieldset>)}
    <Button type="button" variant="outline" className="w-fit" disabled={steps.length >= 8}
      onClick={() => setSteps((current) => [...current, { id: crypto.randomUUID(), kind: 'REMIND' }])}>Thêm hành động</Button>
    {!existing && <label className="crm-check"><input name="enabled" type="checkbox" defaultChecked /> Bật ngay</label>}
  </RecordEditor>
}

function Reminders({ endpoint, base, request, canWrite }: { endpoint: string; base: string; request: SessionRequest; canWrite: boolean }) {
  const [filter, setFilter] = useState('OPEN')
  const [completing, setCompleting] = useState<Reminder>()
  const list = usePage<Reminder>(request, endpoint + '/reminders?status=' + filter)
  const rows = list.data?.pages.flatMap((page) => page.items) ?? []
  return <section className="crm-panel" aria-label="Lời nhắc chăm sóc">
    <div className="crm-panel-heading"><h2>Lời nhắc chăm sóc</h2>
      <label className="crm-field"><span>Trạng thái lời nhắc</span><select value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="OPEN">Đang mở</option><option value="DUE">Đến hạn</option><option value="DONE">Đã hoàn tất</option>
      </select></label>
    </div>
    {list.isPending && <Loading text="Đang tải lời nhắc…" />}
    {list.isError && <Problem text="Không thể tải lời nhắc." retry={() => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())} />}
    {list.isSuccess && !rows.length && <p className="hub-muted">Chưa có lời nhắc phù hợp.</p>}
    <ul>{rows.map((row) => <li key={row.id} className="workflow-row">
      <div><strong>{row.title}</strong> {row.due && <Badge variant="outline">Đến hạn</Badge>}
        <p className="hub-muted">Hạn {date(row.dueAt)} {row.completedAt && ` · Hoàn tất ${date(row.completedAt)}`}</p>
        <Link className="hub-back mb-0!" to={`${base}/${row.customer.id}`}>{row.customer.name}</Link>
      </div>
      {!row.completedAt && canWrite && <Button variant="outline" onClick={() => setCompleting(row)}>Hoàn tất lời nhắc</Button>}
    </li>)}</ul>
    {list.hasNextPage && <MoreButton pending={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />}
    {completing && <ArchiveDialog title="Hoàn tất lời nhắc?" description={completing.title} confirmLabel="Hoàn tất"
      close={() => setCompleting(undefined)} archive={async () => {
        await request(`${endpoint}/reminders/${completing.id}/complete`, send({}))
        await list.refetch()
      }} />}
  </section>
}

function ExecutionHistory({ endpoint, base, request }: { endpoint: string; base: string; request: SessionRequest }) {
  const list = usePage<Run>(request, endpoint + '/runs')
  const rows = list.data?.pages.flatMap((page) => page.items) ?? []
  const queued = rows.some(({ state }) => state === 'QUEUED')
  const refetch = list.refetch
  const [retrying, setRetrying] = useState<Run>()
  useEffect(() => {
    if (!queued) return
    const timer = window.setInterval(() => void refetch(), 3500)
    return () => window.clearInterval(timer)
  }, [queued, refetch])
  return <section className="crm-panel" aria-label="Nhật ký workflow">
    <div className="crm-panel-heading"><h2>Nhật ký workflow</h2><Button variant="outline" onClick={() => void refetch()}>Làm mới nhật ký</Button></div>
    {list.isPending && <Loading text="Đang tải nhật ký…" />}
    {list.isError && <Problem text="Không thể tải nhật ký." retry={() => void (list.isFetchNextPageError ? list.fetchNextPage() : refetch())} />}
    {list.isSuccess && !rows.length && <p className="hub-muted">Chưa ghi nhận lần thực thi nào.</p>}
    <ul>{rows.map((row) => <li key={row.id} className="workflow-row">
      <div>
        <div className="crm-inline-actions"><strong>{row.rule.name}</strong><Badge variant="outline">{labels[row.state]}</Badge></div>
        <p className="hub-muted">{date(row.createdAt)} · Phiên bản {row.rule.revision} · {row.attempts} lần thử</p>
        {row.customer.deletedAt ? <p className="hub-muted">{row.customer.name}</p>
          : <Link className="hub-back mb-0!" to={`${base}/${row.customer.id}`}>{row.customer.name}</Link>}
        {row.outcome && <p className="hub-muted">{outcomes[row.outcome] ?? row.outcome}</p>}
        {row.state === 'QUEUED' && !!row.attempts && <p className="hub-muted">Lần thử tiếp theo {date(row.nextAttemptAt)}</p>}
      </div>
      {row.state === 'FAILED' && <Button variant="outline" onClick={() => setRetrying(row)}>Chạy lại</Button>}
    </li>)}</ul>
    {list.hasNextPage && <MoreButton pending={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />}
    {retrying && <ArchiveDialog title="Chạy lại workflow?" description={`Dùng cấu hình phiên bản ${retrying.rule.revision} đã lưu cho lần thực thi này.`}
      confirmLabel="Xếp hàng lại" close={() => setRetrying(undefined)} archive={async () => {
        await request(`${endpoint}/runs/${retrying.id}/retry`, send({}))
        await refetch()
      }} />}
  </section>
}

function WorkflowPage({ workspace, request }: { workspace: Workspace; request: SessionRequest }) {
  const endpoint = `/workspaces/${workspace.id}/workflows`
  const base = `/workspaces/${workspace.id}/customers`
  const canManage = ['OWNER', 'ADMIN'].includes(workspace.role)
  const [search, setSearch] = useSearchParams()
  const view = canManage && search.get('view') !== 'reminders' ? search.get('view') === 'runs' ? 'runs' : 'rules' : 'reminders'
  const cache = useQueryClient()
  const rules = useQuery({ queryKey: [endpoint + '/rules'],
    queryFn: ({ signal }) => request<Rule[]>(endpoint + '/rules', { signal }), enabled: canManage })
  const options = useQuery({ queryKey: [endpoint + '/options'],
    queryFn: ({ signal }) => request<Options>(endpoint + '/options', { signal }), enabled: canManage })
  const [editing, setEditing] = useState<Rule | 'new'>()
  const [toggling, setToggling] = useState<Rule>()
  const [running, setRunning] = useState<Rule>()
  const [manualError, setManualError] = useState('')
  const refreshRuns = () => void cache.invalidateQueries({ queryKey: [endpoint + '/runs'] })

  return <div className="workflow-page">
    <Link className="hub-back" to={`/workspaces/${workspace.id}`}><ArrowLeft size={17} aria-hidden="true" /> {workspace.name}</Link>
    <div className="crm-page-heading">
      <SectionHeading title="Tự động hóa" description="Quy tắc chăm sóc, nhật ký thực thi và lời nhắc trong workspace." />
      {canManage && <Button className="crm-primary" disabled={!options.data || (rules.data?.length ?? 0) >= 25}
        onClick={() => setEditing('new')}><Plus aria-hidden="true" /> Thêm quy tắc</Button>}
    </div>
    <nav className="crm-inline-actions" aria-label="Màn hình tự động hóa">
      {(canManage ? [['rules', 'Quy tắc'], ['runs', 'Nhật ký'], ['reminders', 'Lời nhắc']] : [['reminders', 'Lời nhắc']]).map(([key, label]) =>
        <Button key={key} variant={view === key ? 'default' : 'outline'} aria-pressed={view === key} onClick={() => setSearch({ view: key })}>{label}</Button>)}
    </nav>
    {canManage && options.isError && <Problem text="Không thể tải thành viên hoặc giai đoạn." retry={() => void options.refetch()} />}
    {view === 'reminders' && <Reminders endpoint={endpoint} base={base} request={request} canWrite={workspace.role !== 'VIEWER'} />}
    {view === 'runs' && <ExecutionHistory endpoint={endpoint} base={base} request={request} />}
    {view === 'rules' && <section className="crm-panel" aria-label="Quy tắc tự động hóa">
      <div className="crm-panel-heading"><h2>Quy tắc tự động hóa</h2></div>
      {rules.isPending && <Loading text="Đang tải quy tắc…" />}
      {rules.isError && <Problem text="Không thể tải quy tắc." retry={() => void rules.refetch()} />}
      {rules.isSuccess && !rules.data.length && <p className="hub-muted">Workspace chưa có quy tắc.</p>}
      <ul>{rules.data?.map((rule) => <li key={rule.id} className="workflow-row">
        <div><strong>{rule.name}</strong> <Badge variant="outline">{rule.enabled ? 'Đang bật' : 'Đã tắt'}</Badge>
          <p className="hub-muted">{triggers[rule.trigger]} · {rule.actions.length} hành động</p>
        </div>
        <div className="crm-inline-actions">
          <Button variant="outline" disabled={!options.data} onClick={() => setEditing(rule)}>Sửa quy tắc</Button>
          <Button variant="outline" onClick={() => setToggling(rule)}>{rule.enabled ? 'Tắt quy tắc' : 'Bật quy tắc'}</Button>
          {rule.enabled && rule.trigger === 'MANUAL' && <Button variant="outline" onClick={() => {
            setManualError('')
            setRunning(rule)
          }}>Chạy quy tắc</Button>}
        </div>
      </li>)}</ul>
    </section>}
    {editing && options.data && <RuleEditor existing={editing === 'new' ? undefined : editing} options={options.data}
      close={() => setEditing(undefined)} save={async (body) => {
        await request(endpoint + '/rules' + (editing === 'new' ? '' : '/' + editing.id), send(body, editing === 'new' ? 'POST' : 'PATCH'))
        await rules.refetch()
      }} />}
    {toggling && <ArchiveDialog title={toggling.enabled ? 'Tắt quy tắc?' : 'Bật quy tắc?'}
      description={toggling.enabled ? 'Các lần đang chờ của quy tắc này sẽ được bỏ qua.' : toggling.name}
      confirmLabel={toggling.enabled ? 'Tắt quy tắc' : 'Bật quy tắc'} close={() => setToggling(undefined)} archive={async () => {
        await request(`${endpoint}/rules/${toggling.id}/state`, send({ enabled: !toggling.enabled, revision: toggling.revision }, 'PATCH'))
        await rules.refetch()
        refreshRuns()
      }} />}
    {running && <RecordEditor title="Chạy quy tắc" description={running.name} close={() => setRunning(undefined)} save={async (form) => {
      setManualError('')
      const code = String(form.get('code') ?? '').trim()
      if (!code) {
        setManualError('Nhập mã khách hàng.')
        return false
      }
      try {
        await request(`${endpoint}/rules/${running.id}/run`, send({ customerCode: code }))
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 404) throw error
        setManualError('Không tìm thấy hồ sơ theo mã này hoặc quy tắc đã tắt.')
        return false
      }
      refreshRuns()
      setSearch({ view: 'runs' })
    }}>
      <label className="crm-field"><span>Mã khách hàng</span><Input name="code" required maxLength={40} /></label>
      {manualError && <Problem text={manualError} />}
    </RecordEditor>}
  </div>
}

export function WorkflowsRoute({ request }: { request: SessionRequest }) {
  const { workspaceId = '' } = useParams()
  const workspace = useQuery({ queryKey: ['workspace', workspaceId],
    queryFn: ({ signal }) => request<Workspace>(`/workspaces/${encodeURIComponent(workspaceId)}`, { signal }) })
  if (workspace.isPending) return <Loading text="Đang mở workspace…" />
  if (workspace.isError) return <Problem text="Không thể mở workspace." retry={() => void workspace.refetch()} />
  return <WorkflowPage key={workspaceId} workspace={workspace.data} request={request} />
}
