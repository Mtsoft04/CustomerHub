import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Loading, MoreButton, Problem, usePage } from '../workspaces/PortalUi'
import type { SessionRequest } from '../session/api'

export function AdminList<T extends { id: string }>({ request, path, empty, render }: {
  request: SessionRequest; path: string; empty: string; render: (item: T) => ReactNode
}) {
  const query = usePage<T>(request, path)
  const rows = query.data?.pages.flatMap(({ items }) => items) ?? []
  return <div className="admin-list">
    {query.isPending && <Loading text="Đang tải dữ liệu…" />}
    {query.isError && <Problem text="Không thể tải dữ liệu." retry={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())} />}
    {query.isSuccess && rows.length === 0 && <p className="hub-muted">{empty}</p>}
    {rows.length > 0 && <ul>{rows.map((row) => <li key={row.id} className="admin-row">{render(row)}</li>)}</ul>}
    {query.hasNextPage && !query.isFetchNextPageError && <MoreButton pending={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()} />}
  </div>
}

export function NamedFields({ name, slug, nameLabel = 'Tên hiển thị' }: { name?: string; slug?: string; nameLabel?: string }) {
  return <>
    <label className="crm-field"><span>{nameLabel}</span><Input name="name" required defaultValue={name} maxLength={100} /></label>
    <label className="crm-field"><span>Slug</span><Input name="slug" defaultValue={slug} required maxLength={60}
      pattern="[a-z0-9][a-z0-9\\-]{1,58}[a-z0-9]" autoCapitalize="none" /></label>
  </>
}

export function SecretDialog({ secret, close }: { secret: { title: string; value: string }; close: () => void }) {
  const [copied, setCopied] = useState(false)
  return <Dialog open onOpenChange={(open) => { if (!open) close() }}>
    <DialogContent className="crm-dialog" showCloseButton={false}>
      <DialogHeader><DialogTitle>{secret.title}</DialogTitle>
        <DialogDescription>Sao chép giá trị này trước khi đóng. Hệ thống chỉ hiển thị một lần.</DialogDescription>
      </DialogHeader>
      <Input aria-label={secret.title} readOnly value={secret.value} onFocus={(event) => event.currentTarget.select()} />
      <div className="admin-actions">
        <Button variant="outline" onClick={() => void navigator.clipboard?.writeText(secret.value).then(() => setCopied(true)).catch(() => undefined)}>
          {copied ? 'Đã sao chép' : 'Sao chép'}
        </Button>
        <Button onClick={close}>Đóng</Button>
      </div>
    </DialogContent>
  </Dialog>
}

const auditLabels: Record<string, string> = {
  SIGN_IN: 'Đăng nhập', SIGN_OUT: 'Đăng xuất', SESSION_REVOKED: 'Thu hồi phiên', PASSWORD_CHANGED: 'Đổi mật khẩu',
  ORGANIZATION_CREATED: 'Tạo tổ chức', ORGANIZATION_UPDATED: 'Cập nhật tổ chức', WORKSPACE_CREATED: 'Tạo workspace',
  WORKSPACE_UPDATED: 'Cập nhật workspace', SETTINGS_UPDATED: 'Lưu cấu hình', MEMBER_ADDED: 'Thêm thành viên',
  ACCOUNT_REGISTERED: 'Đăng ký tài khoản', ACCOUNT_PROVISIONED: 'Tạo tài khoản', MEMBER_UPDATED: 'Cập nhật thành viên',
  ROLE_POLICY_UPDATED: 'Cập nhật quyền',
  AI_ASSISTANT: 'Dùng trợ lý AI', API_KEY_CREATED: 'Tạo API key', API_KEY_REVOKED: 'Thu hồi API key',
}

type SecurityEvent = { id: string; action: string; createdAt: string; targetId: string | null; detail: Record<string, unknown> | null;
  actor: { displayName: string } }

export function SecurityEvents({ request, path, zone }: { request: SessionRequest; path: string; zone?: string }) {
  const format = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: zone })
  return <AdminList<SecurityEvent> request={request} path={path} empty="Chưa có sự kiện bảo mật." render={(row) => <div>
    <strong>{auditLabels[row.action] ?? row.action}</strong>
    <p className="hub-muted">{row.actor.displayName} · {format.format(new Date(row.createdAt))}</p>
    {(row.targetId || row.detail) && <details className="admin-event-detail">
      <summary>Chi tiết</summary>
      {row.targetId && <code className="hub-muted">{row.targetId}</code>}
      {row.detail && <pre>{JSON.stringify(row.detail, null, 2)}</pre>}
    </details>}
  </div>} />
}
