import { ThemeToggle } from '@/components/ThemeToggle'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, BarChart3, Building2, ContactRound, Database, LayoutGrid, LogOut, PanelsTopLeft, Shield, Sparkles, UserRound, UsersRound, Workflow } from 'lucide-react'
import { Link, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Brand } from '../session/Brand'
import { ApiError, apiRequest } from '../session/api'
import type { ApiRequestOptions, Profile, Session, SessionRequest } from '../session/api'
import { NotificationLink } from '../notifications/notification-feed'

import { Loading, MoreButton, Problem, SectionHeading, usePage } from './PortalUi'
import type { Role, Workspace } from './types'

interface Member {
  id: string
  displayName: string
  role: Role
}

const roleLabels: Record<Role, string> = {
  OWNER: 'Chủ sở hữu',
  ADMIN: 'Quản trị viên',
  MEMBER: 'Thành viên',
  VIEWER: 'Người xem',
}

const AssistantRoute = lazy(() => import('../assistant/AssistantRoute').then(({ AssistantRoute }) => ({ default: AssistantRoute })))
const WorkspaceAdminRoute = lazy(() => import('../administration/WorkspaceAdminRoute').then(({ WorkspaceAdminRoute }) => ({ default: WorkspaceAdminRoute })))
const AccountRoute = lazy(() => import('../administration/AccountRoute').then(({ AccountRoute }) => ({ default: AccountRoute })))
const WorkflowsRoute = lazy(() => import('../workflows/WorkflowsRoute').then(({ WorkflowsRoute }) => ({ default: WorkflowsRoute })))
const NotificationsRoute = lazy(() => import('../notifications/NotificationsRoute').then(({ NotificationsRoute }) => ({ default: NotificationsRoute })))
const SalesRoute = lazy(() => import('../sales/SalesRoute').then(({ SalesRoute }) => ({ default: SalesRoute })))
const IntegrationsRoute = lazy(() => import('../integrations/IntegrationsRoute').then(({ IntegrationsRoute }) => ({ default: IntegrationsRoute })))
const AnalyticsRoute = lazy(() => import('../dashboard/AnalyticsRoute').then(({ AnalyticsRoute }) => ({ default: AnalyticsRoute })))
const CustomersRoute = lazy(() => import('../customers/CustomersRoute').then(({ CustomersRoute }) => ({ default: CustomersRoute })))

function RoleBadge({ role }: { role: Role }) {
  return <Badge variant="outline" className="hub-role">{roleLabels[role]}</Badge>
}

function WorkspaceList({ request }: { request: SessionRequest }) {
  const list = usePage<Workspace>(request, '/workspaces')
  const workspaces = list.data?.pages.flatMap((page) => page.items) ?? []

  return (
    <>
      <SectionHeading title="Không gian làm việc" description="Chọn không gian bạn muốn truy cập." />
      {list.isPending && <Loading text="Đang tải không gian làm việc…" />}
      {list.isError && <Problem text="Không thể tải không gian làm việc." retry={() => {
        void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())
      }} />}
      {list.isSuccess && workspaces.length === 0 && (
        <div className="hub-empty">
          <Building2 aria-hidden="true" size={26} />
          <h2>Bạn chưa có không gian làm việc</h2>
          <p>Hãy liên hệ quản trị viên để được cấp quyền truy cập.</p>
        </div>
      )}
      <ul className="hub-workspace-grid">
        {workspaces.map((workspace) => (
          <li key={workspace.id}>
            <Link className="hub-workspace-card" to={`/workspaces/${workspace.id}`}>
              <span className="hub-workspace-card-top">
                <span className="hub-workspace-icon"><Building2 aria-hidden="true" size={22} /></span>
                <ArrowRight aria-hidden="true" size={19} className="hub-card-arrow" />
              </span>
              <h2>{workspace.name}</h2>
              <span className="hub-card-meta"><span>{workspace.slug}</span><RoleBadge role={workspace.role} /></span>
            </Link>
          </li>
        ))}
      </ul>
      {list.hasNextPage && !list.isFetchNextPageError && (
        <MoreButton pending={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
      )}
    </>
  )
}

function MemberList({ request, workspaceId }: { request: SessionRequest; workspaceId: string }) {
  const members = usePage<Member>(request, `/workspaces/${workspaceId}/members`)
  const rows = members.data?.pages.flatMap((page) => page.items) ?? []
  const unavailable = members.error instanceof ApiError && members.error.status === 404

  return (
    <section className="hub-members" aria-labelledby="members-heading">
      <h2 id="members-heading"><UsersRound aria-hidden="true" size={21} /> Thành viên</h2>
      {members.isPending && <Loading text="Đang tải thành viên…" />}
      {unavailable ? (
        <Problem text="Bạn không có quyền xem danh sách thành viên." />
      ) : (
        <>
          {members.isError && <Problem text="Không thể tải danh sách thành viên." retry={() => {
            void (members.isFetchNextPageError ? members.fetchNextPage() : members.refetch())
          }} />}
          {members.isSuccess && rows.length === 0 && <p className="hub-muted">Chưa có thành viên.</p>}
          {rows.length > 0 && (
            <ul className="hub-member-list">
              {rows.map((member) => (
                <li key={member.id}>
                  <span className="hub-avatar" aria-hidden="true">{initials(member.displayName)}</span>
                  <span className="hub-member-name">{member.displayName}</span>
                  <RoleBadge role={member.role} />
                </li>
              ))}
            </ul>
          )}
          {members.hasNextPage && !members.isFetchNextPageError && (
            <MoreButton pending={members.isFetchingNextPage} onClick={() => void members.fetchNextPage()} />
          )}
        </>
      )}
    </section>
  )
}

function WorkspaceDetail({ request }: { request: SessionRequest }) {
  const { workspaceId = '' } = useParams()
  const detail = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: ({ signal }) => request<Workspace>(`/workspaces/${encodeURIComponent(workspaceId)}`, { signal }),
  })
  const unavailable = detail.error instanceof ApiError && [400, 404].includes(detail.error.status)

  return (
    <>
      <Link className="hub-back" to="/"><ArrowLeft aria-hidden="true" size={17} /> Tất cả không gian làm việc</Link>
      {detail.isPending && <Loading text="Đang mở không gian làm việc…" />}
      {detail.isError && <Problem text={unavailable ? 'Không gian làm việc này không khả dụng.' : 'Không thể mở không gian làm việc.'}
        retry={unavailable ? undefined : () => void detail.refetch()} />}
      {!detail.isError && detail.data && (
        <>
          <div className="crm-page-heading">
            <SectionHeading title={detail.data.name} />
            <div className="crm-inline-actions">
              <Link className="crm-link-button" to={`/workspaces/${workspaceId}/assistant`}>
                <Sparkles aria-hidden="true" size={18} /> Trợ lý AI
              </Link>
              {['OWNER', 'ADMIN'].includes(detail.data.role) && <Link className="crm-link-button" to={`/workspaces/${workspaceId}/administration`}>
                <Shield aria-hidden="true" size={18} /> Quản trị
              </Link>}
              {['OWNER', 'ADMIN'].includes(detail.data.role) && <Link className="crm-link-button" to={`/workspaces/${workspaceId}/integrations`}>
                <Database aria-hidden="true" size={18} /> Tích hợp dữ liệu
              </Link>}
              <Link className="crm-link-button" to={`/workspaces/${workspaceId}/workflows`}>
                <Workflow aria-hidden="true" size={18} /> Tự động hóa
              </Link>
              <Link className="crm-link-button" to={`/workspaces/${workspaceId}/sales`}>
                <PanelsTopLeft aria-hidden="true" size={18} /> Bán hàng
              </Link>
              <Link className="crm-link-button" to={`/workspaces/${workspaceId}/analytics`}>
                <BarChart3 aria-hidden="true" size={18} /> Phân tích
              </Link>
              <Link className="crm-link-button" to={`/workspaces/${workspaceId}/customers`}>
                <ContactRound aria-hidden="true" size={18} /> Khách hàng
              </Link>
            </div>
          </div>
          <dl className="hub-details">
            <div><dt>Mã không gian</dt><dd>{detail.data.slug}</dd></div>
            <div><dt>Vai trò của bạn</dt><dd><RoleBadge role={detail.data.role} /></dd></div>
          </dl>
          {['OWNER', 'ADMIN'].includes(detail.data.role) && <MemberList request={request} workspaceId={workspaceId} />}
        </>
      )}
    </>
  )
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join('').toLocaleUpperCase('vi')
}

function PortalLayout({ profile, children, pending, onLogout, request }: {
  profile?: Profile | undefined
  children: ReactNode
  pending: boolean
  onLogout: () => void
  request: SessionRequest
}) {
  const main = useRef<HTMLElement>(null)
  const { pathname } = useLocation()

  useEffect(() => {
    main.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className="hub-portal">
      <a className="hub-skip" href="#portal-content">Đến nội dung chính</a>
      <aside className="hub-sidebar">
        <div className="hub-sidebar-header"><Link className="hub-sidebar-brand" to="/"><Brand /></Link><ThemeToggle /></div>
        <nav aria-label="Điều hướng chính">
          <Link className="hub-nav-link" to="/" aria-current={pathname === '/' ? 'page' : undefined}
            data-active={pathname === '/' || pathname.startsWith('/workspaces/') ? '' : undefined}>
            <LayoutGrid aria-hidden="true" size={19} /> Không gian làm việc
          </Link>
          {profile && <><NotificationLink request={request} />
            <Link className="hub-nav-link account-link" to="/account" aria-current={pathname === '/account' ? 'page' : undefined}
              data-active={pathname === '/account' ? '' : undefined}><UserRound aria-hidden="true" size={19} /> Tài khoản</Link>
          </>}
        </nav>
        <div className="hub-account">
          {profile && (
            <div className="hub-profile">
              <span className="hub-avatar" aria-hidden="true">{initials(profile.displayName)}</span>
              <div><strong>{profile.displayName}</strong><span>{profile.email}</span></div>
            </div>
          )}
          <Button variant="ghost" className="hub-logout" disabled={pending} onClick={onLogout}>
            <LogOut aria-hidden="true" />
            {pending ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </Button>
        </div>
      </aside>
      <main id="portal-content" ref={main} tabIndex={-1} className="hub-portal-content">
        {children}
      </main>
    </div>
  )
}

const expiredMessage = 'Phiên đăng nhập đã hết hạn hoặc đã bị thu hồi. Vui lòng đăng nhập lại.'

function PortalContent({ session, onSessionEnd }: { session: Session; onSessionEnd: (message: string) => void }) {
  const [loggingOut, setLoggingOut] = useState(false)

  const request = useCallback(async <T,>(path: string, options?: ApiRequestOptions): Promise<T> => {
    try {
      return await apiRequest<T>(path, options, session.accessToken)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && !options?.signal?.aborted) onSessionEnd(expiredMessage)
      throw error
    }
  }, [onSessionEnd, session.accessToken])

  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: ({ signal }) => request<Profile>('/auth/me', { signal }),
  })

  async function logout() {
    setLoggingOut(true)
    let notice = ''
    try {
      await apiRequest<void>('/auth/logout', { method: 'POST', signal: AbortSignal.timeout(6_000) }, session.accessToken)
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        notice = 'Đã thoát trên thiết bị này. Máy chủ chưa xác nhận thu hồi phiên.'
      }
    }
    onSessionEnd(notice)
  }

  return (
    <PortalLayout profile={profile.data} pending={loggingOut} onLogout={() => void logout()} request={request}>
      {profile.isPending && <Loading text="Đang xác minh phiên đăng nhập…" />}
      {profile.isError && <Problem text="Không thể tải hồ sơ của bạn." retry={() => void profile.refetch()} />}
      {profile.isSuccess && (
        <Suspense fallback={<Loading text="Đang tải màn hình…" />}><Routes>
          <Route path="/" element={<WorkspaceList request={request} />} />
          <Route path="/account" element={<AccountRoute request={request} onSessionEnd={onSessionEnd}
            changePassword={async (currentPassword, newPassword) => {
              await apiRequest<void>('/auth/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) }, session.accessToken)
              onSessionEnd('Đã đổi mật khẩu. Vui lòng đăng nhập lại.')
            }} />} />
          <Route path="/workspaces/:workspaceId/assistant" element={<AssistantRoute request={request} />} />
          <Route path="/workspaces/:workspaceId/administration" element={<WorkspaceAdminRoute request={request} userId={profile.data.id} />} />
          <Route path="/notifications" element={<NotificationsRoute request={request} />} />
          <Route path="/workspaces/:workspaceId" element={<WorkspaceDetail request={request} />} />
          <Route path="/workspaces/:workspaceId/workflows" element={<WorkflowsRoute request={request} />} />
          <Route path="/workspaces/:workspaceId/sales" element={<SalesRoute request={request} />} />
          <Route path="/workspaces/:workspaceId/integrations" element={<IntegrationsRoute request={request} />} />
          <Route path="/workspaces/:workspaceId/analytics" element={<AnalyticsRoute request={request} userId={profile.data.id} />} />
          <Route path="/workspaces/:workspaceId/customers" element={<CustomersRoute request={request} userId={profile.data.id} />} />
          <Route path="/workspaces/:workspaceId/customers/:customerId" element={<CustomersRoute request={request} userId={profile.data.id} />} />
          <Route path="*" element={
            <><SectionHeading title="Không tìm thấy trang" /><Link className="hub-back" to="/">Về không gian làm việc</Link></>
          } />
        </Routes></Suspense>
      )}
    </PortalLayout>
  )
}

export function WorkspacePortal(props: { session: Session; onSessionEnd: (message: string) => void }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }))
  return <QueryClientProvider client={client}><PortalContent {...props} /></QueryClientProvider>
}
