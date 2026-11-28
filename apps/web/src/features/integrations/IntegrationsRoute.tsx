import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Database, Play, Plus, Settings2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ArchiveDialog, RecordEditor } from '../customers/CustomerDialogs'
import type { SessionRequest } from '../session/api'
import { Loading, MoreButton, Problem, SectionHeading, usePage } from '../workspaces/PortalUi'
import type { Workspace } from '../workspaces/types'
import '../customers/customers.css'
import './integrations.css'

const sourceLabels = { FILE: 'Excel / CSV', WEBHOOK: 'Webhook', REST: 'REST API', DATABASE: 'PostgreSQL', GOOGLE_SHEETS: 'Google Sheets' } as const
type Kind = keyof typeof sourceLabels
type Profile = { key: string; kind: Kind }
type Source = { id: string; name: string; kind: Kind; profile: string | null; mapping: Record<string, string>; enabled: boolean;
  intervalMinutes: number | null; nextRunAt: string | null }
type Run = { id: string; trigger: string; outcome: string; processed: number; conflicts: number; errorCode: string | null;
  startedAt: string; finishedAt: string | null }
type Issue = { id: string; rowNumber: number; code: string; resolution: string | null;
  current?: { label: string; occurredAt: string; amount: string | null; currency: string | null } | null;
  incoming: { customerCode: string; externalCustomerId: string; transaction: {
    externalTransactionId: string; label: string; occurredAt: string; amount: string | null; currency: string | null
  } | null } | null }
type Decision = 'KEEP_EXISTING' | 'ACCEPT_INCOMING'
type Grant = { token: string; sourceId: string }

const mappingLabels = {
  customerCode: 'Mã khách hàng trong CustomerHub', externalCustomerId: 'ID khách hàng ở nguồn',
  externalTransactionId: 'ID giao dịch', label: 'Tên giao dịch', occurredAt: 'Thời điểm giao dịch', amount: 'Số tiền', currency: 'Đơn vị tiền',
}
const outcomes: Record<string, string> = {
  RUNNING: 'Đang chạy', COMPLETED: 'Hoàn tất', WITH_ISSUES: 'Có dòng cần xử lý', FAILED: 'Thất bại',
}
const triggers: Record<string, string> = { MANUAL: 'Chạy tay', SCHEDULE: 'Theo lịch', FILE: 'Tệp', WEBHOOK: 'Webhook' }
const issues: Record<string, string> = {
  INVALID_ROW: 'Thiếu mã hoặc giá trị không hợp lệ', INVALID_TRANSACTION: 'Giao dịch thiếu trường hoặc sai định dạng',
  CUSTOMER_NOT_FOUND: 'Không tìm thấy mã khách hàng đang dùng', IDENTITY_CONFLICT: 'ID nguồn đã gắn với một khách hàng khác',
  TRANSACTION_CHANGED: 'Giao dịch nguồn khác bản đang lưu', INVALID_FILE: 'Tệp CSV/XLSX không hợp lệ',
  INVALID_ROWS: 'Dữ liệu nguồn phải là mảng bản ghi', INVALID_HEADERS: 'Tiêu đề cột không hợp lệ',
  ROW_LIMIT: 'Lô vượt 500 dòng', INVALID_CONNECTOR_CONFIG: 'Cấu hình kết nối không hợp lệ',
  CONNECTOR_SECRET_MISSING: 'Máy chủ thiếu thông tin xác thực', CONNECTOR_RESPONSE: 'Nguồn trả phản hồi không hợp lệ',
  RESPONSE_LIMIT: 'Phản hồi vượt giới hạn dung lượng', SYNC_FAILED: 'Không thể hoàn tất đồng bộ',
  LEASE_EXPIRED: 'Lần chạy bị ngắt trước khi hoàn tất',
}

const formatDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
function date(value: string) { return formatDate.format(new Date(value)) }
function isPull(kind: Kind) { return kind !== 'FILE' && kind !== 'WEBHOOK' }
function post(body?: unknown) { return { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) } }

function SourceEditor({ source, profiles, close, save }: {
  source: Source | null; profiles: Profile[]; close: () => void; save: (data: unknown) => Promise<void>
}) {
  const [kind, setKind] = useState<Kind>(source?.kind ?? 'FILE')
  const available = profiles.filter((item) => item.kind === kind)
  return <RecordEditor title={source ? 'Sửa nguồn tích hợp' : 'Thêm nguồn tích hợp'}
    description="Nhập tên cột hoặc khóa của nguồn. Hai mã khách hàng là bắt buộc."
    close={close} conflict="Cấu hình đã tồn tại hoặc nguồn đang chạy. Hãy kiểm tra lại trước khi lưu."
    save={async (data) => {
      const mapping = Object.fromEntries(Object.keys(mappingLabels).flatMap((key) => {
        const value = String(data.get(key) ?? '').trim()
        return value ? [[key, value]] : []
      }))
      const interval = String(data.get('intervalMinutes') ?? '')
      await save({ name: data.get('name'), mapping, enabled: data.has('enabled'), intervalMinutes: interval ? Number(interval) : null,
        ...(source ? {} : { kind, ...(isPull(kind) ? { profile: data.get('profile') } : {}) }) })
    }}>
    <label className="crm-field"><span>Tên nguồn</span><Input name="name" maxLength={120} defaultValue={source?.name ?? ''} required /></label>
    <label className="crm-field"><span>Loại nguồn</span><select value={kind} onChange={(event) => setKind(event.target.value as Kind)} disabled={!!source}>
      {Object.entries(sourceLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
    </select></label>
    {isPull(kind) && <>
      {!source ? <label className="crm-field"><span>Hồ sơ kết nối máy chủ</span><select name="profile" key={kind} required defaultValue="">
        <option value="">Chọn hồ sơ kết nối</option>{available.map(({ key }) => <option key={key} value={key}>{key}</option>)}
      </select></label> : <p className="hub-muted">Hồ sơ kết nối {source.profile}</p>}
      <label className="crm-field"><span>Lặp lại mỗi bao nhiêu phút</span>
        <Input name="intervalMinutes" type="number" min={5} max={10080} placeholder="Để trống để chạy tay"
          defaultValue={source?.intervalMinutes ?? undefined} /></label>
      {!source && !available.length && <p className="hub-muted crm-field-wide">Máy chủ chưa cấu hình hồ sơ kết nối loại này cho workspace.</p>}
    </>}
    <h3 className="crm-field-wide text-sm font-semibold">Ánh xạ dữ liệu</h3>
    {Object.entries(mappingLabels).map(([key, label]) => {
      const required = key === 'customerCode' || key === 'externalCustomerId'
      return <label className="crm-field" key={key}><span>{label}</span><Input name={key} maxLength={120} required={required}
        defaultValue={source?.mapping[key] ?? (required ? key : '')} placeholder={required ? undefined : key} /></label>
    })}
    <p className="hub-muted crm-field-wide">Để nạp giao dịch, ánh xạ ID, tên và thời điểm có múi giờ. Số tiền và đơn vị tiền đi cùng nhau.</p>
    <label className="crm-check crm-field-wide"><input type="checkbox" name="enabled" defaultChecked={source?.enabled ?? true} /> Bật nguồn</label>
  </RecordEditor>
}

function SyncIssues({ path, request }: { path: string; request: SessionRequest }) {
  const query = useQuery({ queryKey: [path], queryFn: ({ signal }) => request<Issue[]>(path, { signal }) })
  const [confirm, setConfirm] = useState<{ issue: Issue; decision: Decision } | null>(null)
  if (query.isPending) return <Loading text="Đang tải các dòng cần xử lý…" />
  if (query.isError) return <Problem text="Không thể tải các dòng cần xử lý." retry={() => void query.refetch()} />
  return <div className="grid gap-2">
    {query.data.map((issue) => <div key={issue.id} className="integration-issue">
      <strong>Dòng dữ liệu {issue.rowNumber} · {issues[issue.code] ?? issue.code}</strong>
      {issue.incoming && <p>{issue.incoming.customerCode} · ID nguồn {issue.incoming.externalCustomerId}</p>}
      {issue.current && <p><strong>Đang lưu</strong> · {issue.current.label} · {date(issue.current.occurredAt)}
        {issue.current.amount !== null && ` · ${issue.current.amount} ${issue.current.currency}`}</p>}
      {issue.incoming?.transaction && <p><strong>Bản nguồn</strong> · {issue.incoming.transaction.label} · {issue.incoming.transaction.externalTransactionId}
        {' · ' + date(issue.incoming.transaction.occurredAt)}
        {issue.incoming.transaction.amount !== null && ` · ${issue.incoming.transaction.amount} ${issue.incoming.transaction.currency}`}</p>}
      {issue.resolution ? <Badge variant="outline">{issue.resolution === 'KEEP_EXISTING' ? 'Đã giữ bản hiện tại' : 'Đã nhận bản từ nguồn'}</Badge>
        : <div className="crm-inline-actions">
          <Button variant="outline" onClick={() => setConfirm({ issue, decision: 'KEEP_EXISTING' })}>{issue.code === 'TRANSACTION_CHANGED' ? 'Giữ bản hiện tại' : 'Bỏ qua dòng'}</Button>
          {issue.code === 'TRANSACTION_CHANGED' && <Button variant="outline" onClick={() => setConfirm({ issue, decision: 'ACCEPT_INCOMING' })}>Nhận bản từ nguồn</Button>}
        </div>}
    </div>)}
    {confirm && <ArchiveDialog title={confirm.decision === 'KEEP_EXISTING' ? 'Giữ bản hiện tại?' : 'Nhận bản từ nguồn?'}
      description={confirm.decision === 'KEEP_EXISTING' ? 'Đóng dòng này và giữ dữ liệu trong CustomerHub.'
        : 'Cập nhật giao dịch đã lưu bằng bản nguồn được hiển thị. Nếu giao dịch vừa thay đổi, thao tác sẽ dừng.'}
      confirmLabel="Xác nhận" close={() => setConfirm(null)} archive={async () => {
        await request(path + '/' + confirm.issue.id, post({ decision: confirm.decision }))
        await query.refetch()
      }} />}
  </div>
}

function SourceHistory({ source, endpoint, request, refresh }: {
  source: Source; endpoint: string; request: SessionRequest; refresh: (grant?: Grant) => void
}) {
  const path = endpoint + '/' + source.id
  const history = usePage<Run>(request, path + '/runs')
  const [selected, setSelected] = useState<string>()
  const [file, setFile] = useState<File>()
  const [rotate, setRotate] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [notice, setNotice] = useState('')

  async function run() {
    setBusy(true)
    setError(false)
    setNotice('')
    try {
      const data = new FormData()
      if (file) data.set('file', file)
      const run = await request<Run>(path + (source.kind === 'FILE' ? '/file' : '/pull'),
        source.kind === 'FILE' ? { method: 'POST', body: data } : post())
      setNotice(outcomes[run.outcome] ?? run.outcome)
      if (run.conflicts) setSelected(run.id)
      await history.refetch()
      refresh()
    } catch {
      setError(true)
    } finally { setBusy(false) }
  }

  return <section className="crm-panel" aria-label="Nhật ký đồng bộ">
    <div className="crm-panel-heading"><div><h2>{source.name}</h2><p className="hub-muted">{sourceLabels[source.kind]}</p></div>
      <Button variant="outline" size="sm" onClick={() => void history.refetch()}>Làm mới nhật ký</Button>
    </div>
    {source.kind === 'WEBHOOK' ? <>
      <p className="hub-muted">Gửi POST đến đường dẫn bên dưới với header <code>x-customerhub-webhook-token</code>.</p>
      <code className="integration-code">/api/v1/integrations/webhooks/{source.id}</code>
      <Button variant="outline" className="mt-2" onClick={() => setRotate(true)}>Tạo token mới</Button>
    </> : <div className="crm-inline-actions my-3">
      {source.kind === 'FILE' && <label className="crm-field"><span>Tệp nguồn</span><Input type="file" accept=".csv,.xlsx" disabled={busy}
        onChange={(event) => setFile(event.target.files?.[0])} /></label>}
      <Button className="crm-primary" disabled={!source.enabled || busy || (source.kind === 'FILE' && !file)} onClick={() => void run()}>
        <Play aria-hidden="true" /> {busy ? 'Đang đồng bộ…' : 'Chạy đồng bộ'}
      </Button>
    </div>}
    {notice && <p className="hub-muted my-2" role="status">{notice}</p>}
    {error && <Problem text="Không thể chạy đồng bộ. Hãy kiểm tra nguồn và lần chạy đang hoạt động." />}
    {history.isPending && <Loading text="Đang tải nhật ký…" />}
    {history.isError && <Problem text="Không thể tải nhật ký." retry={() => void (history.isFetchNextPageError ? history.fetchNextPage() : history.refetch())} />}
    {history.isSuccess && history.data.pages.every((page) => !page.items.length) && <p className="hub-muted">Nguồn chưa có lần đồng bộ nào.</p>}
    <ul className="grid gap-2">
      {history.data?.pages.flatMap((page) => page.items).map((row) => <li className="integration-run" key={row.id}>
        <div className="crm-inline-actions">
          <strong>{date(row.startedAt)}</strong><Badge variant="outline">{outcomes[row.outcome] ?? row.outcome}</Badge>
          <span>{triggers[row.trigger] ?? row.trigger} · {row.processed} hợp lệ · {row.conflicts} cần xử lý</span>
          {row.conflicts > 0 && <Button variant="outline" size="sm" onClick={() => setSelected(selected === row.id ? undefined : row.id)}>
            {selected === row.id ? 'Ẩn chi tiết' : 'Xem xung đột'}
          </Button>}
        </div>
        {row.errorCode && <p className="hub-muted">{issues[row.errorCode] ?? row.errorCode}</p>}
        {selected === row.id && <SyncIssues key={row.id} path={`${path}/runs/${row.id}/conflicts`} request={request} />}
      </li>)}
    </ul>
    {history.hasNextPage && <MoreButton pending={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()} />}
    {rotate && <ArchiveDialog title="Tạo token webhook mới?" description="Token cũ mất hiệu lực ngay sau khi tạo token mới."
      confirmLabel="Tạo token mới" close={() => setRotate(false)} archive={async () => {
        const result = await request<{ token: string }>(path + '/token', post())
        refresh({ token: result.token, sourceId: source.id })
      }} />}
  </section>
}

function IntegrationCenter({ workspace, request }: { workspace: Workspace; request: SessionRequest }) {
  const endpoint = `/workspaces/${workspace.id}/integrations`
  const cache = useQueryClient()
  const sources = usePage<Source>(request, endpoint)
  const profiles = useQuery({ queryKey: [endpoint, 'profiles'], queryFn: ({ signal }) => request<Profile[]>(endpoint + '/profiles', { signal }) })
  const [editing, setEditing] = useState<Source | 'new'>()
  const [selected, setSelected] = useState<string>()
  const [grant, setGrant] = useState<Grant>()
  const list = sources.data?.pages.flatMap((page) => page.items) ?? []
  const active = list.find(({ id }) => selected === id)
  function refresh(next?: Grant) {
    void cache.invalidateQueries({ queryKey: [endpoint], exact: true })
    if (next) setGrant(next)
  }

  return <div className="integration-center">
    <Link className="hub-back" to={`/workspaces/${workspace.id}`}><ArrowLeft size={17} aria-hidden="true" /> {workspace.name}</Link>
    <div className="crm-page-heading">
      <SectionHeading title="Trung tâm tích hợp" description="Nguồn dữ liệu, lịch đồng bộ và nhật ký của workspace." />
      <Button className="crm-primary" onClick={() => setEditing('new')}><Plus aria-hidden="true" /> Thêm nguồn</Button>
    </div>
    {grant && <section className="crm-panel" aria-label="Token webhook vừa tạo">
      <div className="crm-panel-heading"><h2>Token webhook vừa tạo</h2><Button variant="outline" onClick={() => setGrant(undefined)}>Ẩn token</Button></div>
      <p className="hub-muted">Lưu token này ở hệ thống gửi. Token được hiển thị một lần.</p>
      <code className="integration-code">{grant.token}</code>
      <code className="integration-code">/api/v1/integrations/webhooks/{grant.sourceId}</code>
    </section>}
    {profiles.isError && <Problem text="Không thể tải hồ sơ kết nối từ máy chủ." retry={() => void profiles.refetch()} />}
    <section className="crm-panel" aria-label="Nguồn dữ liệu">
      <div className="crm-panel-heading"><h2><Database className="mr-2 inline" size={18} aria-hidden="true" />Nguồn dữ liệu</h2></div>
      {sources.isPending && <Loading text="Đang tải các nguồn…" />}
      {sources.isError && <Problem text="Không thể tải các nguồn." retry={() => void (sources.isFetchNextPageError ? sources.fetchNextPage() : sources.refetch())} />}
      {sources.isSuccess && !list.length && <p className="hub-muted">Workspace chưa có nguồn tích hợp.</p>}
      <ul className="grid gap-2">
        {list.map((source) => <li className="integration-run" key={source.id}>
          <div className="crm-inline-actions">
            <strong>{source.name}</strong><Badge variant="outline">{sourceLabels[source.kind]}</Badge>
            <Badge variant="outline">{source.enabled ? 'Đã bật' : 'Đã tắt'}</Badge>
          </div>
          <p className="hub-muted">{source.intervalMinutes ? `Mỗi ${source.intervalMinutes} phút` : 'Chạy tay hoặc nhận dữ liệu đến'}
            {source.nextRunAt && ` · Kỳ tiếp theo ${date(source.nextRunAt)}`}</p>
          <div className="crm-inline-actions">
            <Button variant={selected === source.id ? 'default' : 'outline'} onClick={() => setSelected(source.id)}>Xem đồng bộ</Button>
            <Button variant="outline" onClick={() => setEditing(source)}><Settings2 aria-hidden="true" /> Cấu hình</Button>
          </div>
        </li>)}
      </ul>
      {sources.hasNextPage && <MoreButton pending={sources.isFetchingNextPage} onClick={() => void sources.fetchNextPage()} />}
    </section>
    {active && <SourceHistory key={active.id} source={active} endpoint={endpoint} request={request} refresh={refresh} />}
    {editing && <SourceEditor source={editing === 'new' ? null : editing} profiles={profiles.data ?? []} close={() => setEditing(undefined)}
      save={async (body) => {
        if (editing === 'new') {
          const result = await request<{ source: Source; token: string | null }>(endpoint, post(body))
          if (result.token) setGrant({ token: result.token, sourceId: result.source.id })
        } else {
          await request(endpoint + '/' + editing.id, { method: 'PATCH', body: JSON.stringify(body) })
        }
        await sources.refetch()
      }} />}
  </div>
}

export function IntegrationsRoute({ request }: { request: SessionRequest }) {
  const { workspaceId = '' } = useParams()
  const workspace = useQuery({ queryKey: ['workspace', workspaceId],
    queryFn: ({ signal }) => request<Workspace>(`/workspaces/${encodeURIComponent(workspaceId)}`, { signal }) })
  if (workspace.isPending) return <Loading text="Đang mở workspace…" />
  if (workspace.isError) return <Problem text="Không thể mở workspace." retry={() => void workspace.refetch()} />
  if (!['OWNER', 'ADMIN'].includes(workspace.data.role)) return <Problem text="Trung tâm tích hợp dành cho quản trị viên workspace." />
  return <IntegrationCenter key={workspaceId} workspace={workspace.data} request={request} />
}
