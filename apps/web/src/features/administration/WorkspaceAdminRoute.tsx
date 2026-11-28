import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { ArchiveDialog, RecordEditor } from '../customers/CustomerDialogs'
import { Loading, Problem, SectionHeading } from '../workspaces/PortalUi'
import type { Role, Workspace } from '../workspaces/types'
import type { SessionRequest } from '../session/api'
import { AdminList, NamedFields, SecretDialog, SecurityEvents } from './AdminUi'
import '../customers/customers.css'
import './administration.css'

type Named = { id: string; name: string; slug: string }
type Settings = { timeZone: string; apiKeysEnabled: boolean; aiProviderAllowed: boolean; securityRetentionDays: number | null; notificationRetentionDays: number | null }
type Detail = Named & { organization: Named; settings: Settings }
type Organization = Named & { _count: { workspaces: number } }
type Member = { id: string; role: Role; disabledAt: string | null; user: {
  id: string; displayName: string; email: string; status: string; mustChangePassword: boolean
} }
type Policy = { role: Role; allowed: string[]; denied: string[] }
type ApiKey = { id: string; name: string; prefix: string; scopes: string[]; expiresAt: string; revokedAt: string | null;
  lastUsedAt: string | null; expired: boolean; creatorAvailable: boolean }
type Secret = { title: string; value: string }
type ActionProps = { request: SessionRequest; endpoint: string; owner: boolean }

const roles: Record<Role, string> = { OWNER: 'Chủ sở hữu', ADMIN: 'Quản trị viên', MEMBER: 'Thành viên', VIEWER: 'Người xem' }
const scopeLabels = { 'customers.read': 'Đọc danh sách khách hàng', 'workspace.read': 'Đọc thông tin workspace' }
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
const named = (form: FormData) => ({ name: form.get('name'), slug: form.get('slug') })
const send = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body) })

function RoleField({ value = 'MEMBER' }: { value?: Role }) {
  return <label className="crm-field"><span>Vai trò</span><select name="role" defaultValue={value}>
    {Object.entries(roles).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
  </select></label>
}

function Members({ request, endpoint, owner, actorId }: ActionProps & { actorId: string }) {
  const [editor, setEditor] = useState<Member | 'existing' | 'new'>()
  const [secret, setSecret] = useState<Secret>()
  const cache = useQueryClient()
  const path = endpoint + '/members'

  return <section className="admin-panel" aria-label="Thành viên workspace">
    <div className="admin-heading"><h2>Thành viên workspace</h2>
      {owner && <div className="admin-actions">
        <Button variant="outline" onClick={() => setEditor('existing')}>Thêm tài khoản có sẵn</Button>
        <Button onClick={() => setEditor('new')}>Tạo tài khoản</Button>
      </div>}
    </div>
    <AdminList<Member> request={request} path={path} empty="Chưa có thành viên." render={(member) => <>
      <div><strong>{member.user.displayName}</strong><p className="hub-muted">{member.user.email}</p>
        <div className="admin-actions"><Badge variant="outline">{roles[member.role]}</Badge>
          {member.disabledAt ? <Badge variant="outline">Đã tạm ngưng</Badge>
            : member.user.status !== 'ACTIVE' ? <Badge variant="outline">Tài khoản không hoạt động</Badge>
            : member.user.mustChangePassword && <Badge variant="outline">Chờ đổi mật khẩu</Badge>}
        </div>
      </div>
      {owner && member.user.id !== actorId && <Button variant="outline" onClick={() => setEditor(member)}>Chỉnh quyền truy cập</Button>}
    </>} />
    {editor && <RecordEditor title={editor === 'new' ? 'Tạo tài khoản' : editor === 'existing' ? 'Thêm tài khoản có sẵn' : 'Chỉnh quyền truy cập'}
      description={editor === 'new' ? 'Người dùng sẽ đổi mật khẩu tạm trong lần đăng nhập đầu tiên.'
        : editor === 'existing' ? 'Thêm tài khoản CustomerHub đang hoạt động theo email.' : editor.user.displayName}
      close={() => setEditor(undefined)} conflict="Tài khoản hoặc tư cách thành viên đã tồn tại, hoặc thay đổi xung đột."
      save={async (form) => {
        const role = form.get('role')
        if (typeof editor === 'string') {
          const result = await request<{ temporaryPassword?: string }>(path + (editor === 'new' ? '/provision' : ''),
            send('POST', { email: form.get('email'), role, ...(editor === 'new' ? { displayName: form.get('name') } : {}) }))
          if (result.temporaryPassword) setSecret({ title: 'Mật khẩu tạm', value: result.temporaryPassword })
        } else {
          await request(path + '/' + editor.id, send('PATCH', { role, enabled: form.has('enabled') }))
        }
        await cache.invalidateQueries({ queryKey: [path] })
      }}>
      {typeof editor === 'string' ? <>
        {editor === 'new' && <label className="crm-field"><span>Tên hiển thị</span><Input name="name" required maxLength={100} /></label>}
        <label className="crm-field"><span>Email</span><Input name="email" type="email" required maxLength={254} /></label>
      </> : <label className="crm-check"><input name="enabled" type="checkbox" defaultChecked={!editor.disabledAt} /> Cho phép truy cập workspace</label>}
      <RoleField value={typeof editor === 'string' ? 'MEMBER' : editor.role} />
    </RecordEditor>}
    {!editor && secret && <SecretDialog secret={secret} close={() => setSecret(undefined)} />}
  </section>
}

function Permissions({ request, endpoint, owner }: ActionProps) {
  const [edit, setEdit] = useState<Policy>()
  const path = endpoint + '/permissions'
  const policies = useQuery({ queryKey: [path], queryFn: ({ signal }) => request<Policy[]>(path, { signal }) })
  return <section className="admin-panel" aria-label="Vai trò và quyền">
    <div className="admin-heading"><h2>Vai trò và quyền</h2></div>
    <p className="hub-muted">Bật hoặc tắt các quyền có sẵn của mỗi vai trò. Chủ sở hữu luôn giữ quyền quản trị.</p>
    {policies.isPending && <Loading text="Đang tải quyền…" />}
    {policies.isError && <Problem text="Không thể tải quyền." retry={() => void policies.refetch()} />}
    <ul>{policies.data?.map((policy) => <li key={policy.role} className="admin-row">
      <div><strong>{roles[policy.role]}</strong><p className="hub-muted">{policy.allowed.length - policy.denied.length}/{policy.allowed.length} quyền đang bật</p></div>
      {owner && <Button variant="outline" onClick={() => setEdit(policy)}>Sửa quyền {roles[policy.role].toLowerCase()}</Button>}
    </li>)}</ul>
    {edit && <RecordEditor title="Sửa quyền" description={roles[edit.role]} close={() => setEdit(undefined)} save={async (form) => {
      await request(path + '/' + edit.role, send('PUT', { denied: edit.allowed.filter((permission) => !form.has(permission)) }))
      await policies.refetch()
    }}>
      <div className="crm-field-wide admin-policy">
        {edit.allowed.map((permission) => <label className="crm-check" key={permission}>
          <input type="checkbox" name={permission} defaultChecked={!edit.denied.includes(permission)} /><code>{permission}</code>
        </label>)}
      </div>
    </RecordEditor>}
  </section>
}

function Properties({ endpoint, owner, request, detail }: ActionProps & { detail: Detail }) {
  const cache = useQueryClient()
  const [editing, setEditing] = useState<'workspace' | 'settings'>()
  const settings = detail.settings
  return <section className="admin-panel" aria-label="Cấu hình workspace">
    <div className="admin-heading"><h2>Cấu hình workspace</h2>
      {owner && <div className="admin-actions">
        <Button variant="outline" onClick={() => setEditing('workspace')}>Đổi thông tin</Button>
        <Button onClick={() => setEditing('settings')}>Sửa cấu hình</Button>
      </div>}
    </div>
    <dl className="admin-properties">
      <div><dt>Workspace</dt><dd>{detail.name} · {detail.slug}</dd></div>
      <div><dt>Tổ chức</dt><dd>{detail.organization.name}</dd></div>
      <div><dt>Múi giờ nhật ký</dt><dd>{settings.timeZone}</dd></div>
      <div><dt>Truy cập bằng API key</dt><dd>{settings.apiKeysEnabled ? 'Đang bật' : 'Đã tắt'}</dd></div>
      <div><dt>OpenAI trong workspace</dt><dd>{settings.aiProviderAllowed ? 'Được phép' : 'Đã tắt'}</dd></div>
      <div><dt>Lưu nhật ký bảo mật</dt><dd>{settings.securityRetentionDays ? settings.securityRetentionDays + ' ngày' : 'Giữ vô thời hạn'}</dd></div>
      <div><dt>Lưu thông báo đã đọc</dt><dd>{settings.notificationRetentionDays ? settings.notificationRetentionDays + ' ngày' : 'Giữ vô thời hạn'}</dd></div>
    </dl>
    {editing && <RecordEditor title={editing === 'workspace' ? 'Đổi thông tin workspace' : 'Sửa cấu hình'}
      description={editing === 'workspace' ? detail.name : 'Bỏ trống hạn lưu để giữ vô thời hạn. Hệ thống dọn dữ liệu đã hết hạn mỗi giờ.'}
      close={() => setEditing(undefined)} save={async (form) => {
        if (editing === 'workspace') {
          await request(endpoint, send('PATCH', named(form)))
          await cache.invalidateQueries({ queryKey: ['workspace', detail.id] })
          await cache.invalidateQueries({ queryKey: ['/workspaces'] })
        } else {
          const days = (key: string) => form.get(key) ? Number(form.get(key)) : null
          const securityRetentionDays = days('securityDays')
          const notificationRetentionDays = days('noticeDays')
          const reducing = (value: number | null, previous: number | null) => value !== null && (previous === null || value < previous)
          if ((reducing(securityRetentionDays, settings.securityRetentionDays) || reducing(notificationRetentionDays, settings.notificationRetentionDays))
            && !window.confirm('Dữ liệu hết hạn sẽ được tự động xóa. Bạn muốn lưu thời hạn mới?')) return false
          await request(endpoint + '/settings', send('PUT', { timeZone: String(form.get('zone') ?? '').trim(),
            apiKeysEnabled: form.has('apiKeys'), aiProviderAllowed: form.has('openAI'), securityRetentionDays, notificationRetentionDays }))
        }
        await cache.invalidateQueries({ queryKey: [endpoint] })
      }}>
      {editing === 'workspace' ? <NamedFields name={detail.name} slug={detail.slug} /> : <>
        <label className="crm-field"><span>Múi giờ nhật ký</span><Input name="zone" defaultValue={settings.timeZone} required maxLength={64} /></label>
        <label className="crm-check"><input name="apiKeys" type="checkbox" defaultChecked={settings.apiKeysEnabled} /> Cho phép API key</label>
        <label className="crm-check"><input name="openAI" type="checkbox" defaultChecked={settings.aiProviderAllowed} /> Cho phép gửi câu hỏi tới OpenAI khi người dùng chọn</label>
        <label className="crm-field"><span>Ngày lưu nhật ký bảo mật</span><Input name="securityDays" type="number" min={30} max={3650}
          defaultValue={settings.securityRetentionDays ?? ''} /></label>
        <label className="crm-field"><span>Ngày lưu thông báo đã đọc</span><Input name="noticeDays" type="number" min={30} max={3650}
          defaultValue={settings.notificationRetentionDays ?? ''} /></label>
      </>}
    </RecordEditor>}
  </section>
}

function Organizations({ request }: { request: SessionRequest }) {
  const endpoint = '/administration/organizations'
  const cache = useQueryClient()
  const navigate = useNavigate()
  const [editor, setEditor] = useState<{ action: 'create' | 'rename' | 'workspace'; item?: Organization }>()
  return <section className="admin-panel" aria-label="Tổ chức">
    <div className="admin-heading"><h2>Tổ chức</h2><Button onClick={() => setEditor({ action: 'create' })}>Tạo tổ chức</Button></div>
    <AdminList<Organization> request={request} path={endpoint} empty="Bạn cần sở hữu mọi workspace của một tổ chức để quản lý tổ chức đó."
      render={(item) => <>
        <div><strong>{item.name}</strong><p className="hub-muted">{item.slug} · {item._count.workspaces} workspace</p></div>
        <div className="admin-actions">
          <Button variant="outline" onClick={() => setEditor({ action: 'rename', item })}>Sửa tổ chức</Button>
          <Button variant="outline" onClick={() => setEditor({ action: 'workspace', item })}>Thêm workspace</Button>
        </div>
      </>} />
    {editor && <RecordEditor title={editor.action === 'create' ? 'Tạo tổ chức' : editor.action === 'rename' ? 'Sửa tổ chức' : 'Thêm workspace'}
      description={editor.action === 'create' ? 'Tạo tổ chức cùng workspace đầu tiên.' : editor.item?.name ?? ''}
      close={() => setEditor(undefined)} save={async (form) => {
        const body = named(form)
        if (editor.action === 'create') {
          const created = await request<{ workspaceId: string }>(endpoint, send('POST', { ...body,
            workspaceName: form.get('workspaceName'), workspaceSlug: form.get('workspaceSlug') }))
          await cache.invalidateQueries({ queryKey: ['/workspaces'] })
          navigate(`/workspaces/${created.workspaceId}/administration`)
        } else if (editor.action === 'workspace') {
          const created = await request<{ id: string }>(`${endpoint}/${editor.item!.id}/workspaces`, send('POST', body))
          await cache.invalidateQueries({ queryKey: ['/workspaces'] })
          navigate(`/workspaces/${created.id}/administration`)
        } else {
          await request(`${endpoint}/${editor.item!.id}`, send('PATCH', body))
          await cache.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] === endpoint || String(queryKey[0]).endsWith('/administration') })
        }
      }}>
      <NamedFields nameLabel={editor.action === 'workspace' ? 'Tên workspace' : 'Tên tổ chức'}
        name={editor.action === 'rename' ? editor.item?.name : undefined} slug={editor.action === 'rename' ? editor.item?.slug : undefined} />
      {editor.action === 'create' && <>
        <label className="crm-field"><span>Tên workspace</span><Input name="workspaceName" required maxLength={100} /></label>
        <label className="crm-field"><span>Slug workspace</span><Input name="workspaceSlug" required maxLength={60}
          pattern="[a-z0-9][a-z0-9\\-]{1,58}[a-z0-9]" /></label>
      </>}
    </RecordEditor>}
  </section>
}

function Keys({ request, endpoint, enabled }: { request: SessionRequest; endpoint: string; enabled: boolean }) {
  const path = endpoint + '/keys'
  const cache = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [revoking, setRevoking] = useState<ApiKey>()
  const [secret, setSecret] = useState<Secret>()
  const [invalid, setInvalid] = useState(false)
  return <section className="admin-panel" aria-label="API key">
    <div className="admin-heading"><h2>API key</h2><Button disabled={!enabled} onClick={() => { setInvalid(false); setCreating(true) }}>Tạo API key</Button></div>
    {!enabled && <p className="hub-muted">Truy cập bằng API key đang tắt trong cấu hình workspace.</p>}
    <AdminList<ApiKey> request={request} path={path} empty="Chưa tạo API key." render={(item) => {
      const state = item.revokedAt ? 'Đã thu hồi'
        : item.expired ? 'Hết hạn' : enabled && item.creatorAvailable ? 'Đang hoạt động' : 'Tạm ngưng'
      return <>
        <div><strong>{item.name}</strong> <Badge variant="outline">{state}</Badge>
          <p className="hub-muted"><code>{item.prefix}…</code> · Hết hạn {date.format(new Date(item.expiresAt))}</p>
          <p className="hub-muted">{item.scopes.map((scope) => scopeLabels[scope as keyof typeof scopeLabels] ?? scope).join(' · ')}</p>
          {item.lastUsedAt && <p className="hub-muted">Dùng lần cuối {date.format(new Date(item.lastUsedAt))}</p>}
        </div>
        {!item.revokedAt && !item.expired && <Button variant="outline" onClick={() => setRevoking(item)}>Thu hồi</Button>}
      </>
    }} />
    {creating && <RecordEditor title="Tạo API key" description="Chọn dữ liệu được phép đọc và thời hạn khóa."
      close={() => setCreating(false)} save={async (form) => {
        const scopes = form.getAll('scope')
        if (!scopes.length) { setInvalid(true); return false }
        const result = await request<{ token: string }>(path, send('POST', { scopes, name: form.get('name'), days: Number(form.get('days')) }))
        setSecret({ title: 'API key mới', value: result.token })
        await cache.invalidateQueries({ queryKey: [path] })
      }}>
      <label className="crm-field"><span>Tên khóa</span><Input name="name" required maxLength={100} /></label>
      <label className="crm-field"><span>Thời hạn (ngày)</span><Input name="days" type="number" required min={1} max={365} defaultValue={30} /></label>
      {Object.entries(scopeLabels).map(([key, label]) => <label className="crm-check" key={key}><input type="checkbox" name="scope" value={key} /> {label}</label>)}
      {invalid && <Problem text="Chọn ít nhất một phạm vi truy cập." />}
    </RecordEditor>}
    {!creating && secret && <SecretDialog secret={secret} close={() => setSecret(undefined)} />}
    {revoking && <ArchiveDialog title="Thu hồi API key?" description={revoking.name} confirmLabel="Thu hồi" close={() => setRevoking(undefined)} archive={async () => {
      await request(`${path}/${revoking.id}/revoke`, send('POST'))
      await cache.invalidateQueries({ queryKey: [path] })
    }} />}
  </section>
}

export function WorkspaceAdminRoute({ request, userId }: { request: SessionRequest; userId: string }) {
  const { workspaceId = '' } = useParams()
  const endpoint = `/workspaces/${workspaceId}/administration`
  const [params, setParams] = useSearchParams()
  const workspace = useQuery({ queryKey: ['workspace', workspaceId],
    queryFn: ({ signal }) => request<Workspace>(`/workspaces/${workspaceId}`, { signal }) })
  const detail = useQuery({ queryKey: [endpoint], queryFn: ({ signal }) => request<Detail>(endpoint, { signal }) })
  if (workspace.isPending || detail.isPending) return <Loading text="Đang mở khu vực quản trị…" />
  if (workspace.isError || detail.isError) return <Problem text="Khu vực quản trị không khả dụng cho tài khoản này." />
  const owner = workspace.data.role === 'OWNER'
  const tabs = [['members', 'Thành viên'], ['permissions', 'Vai trò và quyền'], ['settings', 'Cấu hình'], ['security', 'Nhật ký bảo mật'],
    ...(owner ? [['organizations', 'Tổ chức'], ['keys', 'API key']] : [])]
  const active = tabs.find(([key]) => key === params.get('view'))?.[0] ?? 'members'
  const props = { endpoint, request, owner }
  return <div className="admin-page" key={workspaceId}>
    <Link className="hub-back" to={`/workspaces/${workspaceId}`}><ArrowLeft aria-hidden="true" size={17} /> {detail.data.name}</Link>
    <SectionHeading title="Quản trị workspace" />
    <nav className="admin-actions" aria-label="Khu vực quản trị">{tabs.map(([key, label]) => <Button key={key} variant={active === key ? 'default' : 'outline'}
      aria-pressed={active === key} onClick={() => setParams({ view: key })}>{label}</Button>)}</nav>
    {active === 'members' && <Members {...props} actorId={userId} />}
    {active === 'permissions' && <Permissions {...props} />}
    {active === 'settings' && <Properties {...props} detail={detail.data} />}
    {active === 'security' && <section className="admin-panel" aria-label="Nhật ký bảo mật workspace">
      <div className="admin-heading"><h2>Nhật ký bảo mật workspace</h2></div>
      <SecurityEvents request={request} path={endpoint + '/security'} zone={detail.data.settings.timeZone} />
    </section>}
    {active === 'organizations' && <Organizations request={request} />}
    {active === 'keys' && <Keys request={request} endpoint={endpoint} enabled={detail.data.settings.apiKeysEnabled} />}
  </div>
}
