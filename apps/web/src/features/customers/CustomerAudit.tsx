import { useState } from 'react'
import { History } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { SessionRequest } from '../session/api'
import { Loading, MoreButton, Problem, usePage } from '../workspaces/PortalUi'

const actionLabels: Record<string, string> = {
  CREATE: 'Tạo mới', UPDATE: 'Cập nhật', SOFT_DELETE: 'Xóa mềm', RESTORE: 'Khôi phục',
  ASSIGN: 'Phân công', STATUS_CHANGE: 'Đổi trạng thái', BULK_UPDATE: 'Cập nhật hàng loạt',
  IMPORT: 'Nhập dữ liệu', EXPORT: 'Xuất dữ liệu', MERGE: 'Hợp nhất',
}
const entities: Record<string, string> = { customer: 'Khách hàng', contact: 'Liên hệ', activity: 'Tương tác', note: 'Ghi chú', task: 'Công việc', attachment: 'Tệp đính kèm' }
const fieldLabels: Record<string, string> = {
  name: 'Tên', fullName: 'Họ tên', code: 'Mã', status: 'Trạng thái', email: 'Email', phone: 'Điện thoại',
  subject: 'Tiêu đề', notes: 'Nội dung', deletedAt: 'Thời điểm xóa', type: 'Loại', isPrimary: 'Liên hệ chính',
}
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' })

export interface AuditEvent {
  id: string
  action: string
  entityType: string
  actor: { displayName: string }
  createdAt: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  changedFields: string[]
}

function format(value: unknown) {
  if (value === '[REDACTED]') return 'Đã ẩn'
  if (typeof value === 'boolean') return value ? 'Có' : 'Không'
  return value == null ? '—' : String(value)
}

export function AuditEntry({ event }: { event: AuditEvent }) {
  return (
    <article className="grid gap-2 border-b border-border py-3 last:border-0">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{actionLabels[event.action] ?? event.action}</Badge>
        <strong>{entities[event.entityType] ?? 'Bản ghi'}</strong>
      </div>
      <p className="text-sm text-muted-foreground">
        {event.actor.displayName} · <time dateTime={event.createdAt}>{date.format(new Date(event.createdAt))}</time>
      </p>
      {event.changedFields.length > 0 && (
        <dl className="grid gap-1 break-words text-sm">
          {event.changedFields.map((field) => (
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2" key={field}>
              <dt className="text-muted-foreground">{fieldLabels[field] ?? field}</dt>
              <dd>{format(event.before?.[field])} <span aria-label="thành">→</span> {format(event.after?.[field])}</dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  )
}

export function CustomerAudit({ request, endpoint }: { request: SessionRequest; endpoint: string }) {
  const [action, setAction] = useState('')
  const history = usePage<AuditEvent>(request, action ? `${endpoint}?action=${encodeURIComponent(action)}` : endpoint)
  const events = history.data?.pages.flatMap((page) => page.items) ?? []

  return (
    <section className="crm-panel" aria-labelledby="audit-heading">
      <div className="crm-panel-heading"><h2 id="audit-heading">Nhật ký thay đổi</h2></div>
      <label className="crm-field mb-2 max-w-64"><span>Lọc theo thao tác</span>
        <select value={action} onChange={(event) => setAction(event.target.value)}>
          <option value="">Tất cả thao tác</option>
          {Object.entries(actionLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </label>
      {history.isPending && <Loading text="Đang tải nhật ký…" />}
      {history.isError && <Problem text="Không thể tải nhật ký thay đổi." retry={() => {
        void (history.isFetchNextPageError ? history.fetchNextPage() : history.refetch())
      }} />}
      {history.isSuccess && !events.length && (
        <p className="flex items-center gap-2 py-4 text-muted-foreground"><History size={18} aria-hidden="true" />
          Chưa có thay đổi được ghi nhận.</p>
      )}
      {events.map((event) => <AuditEntry key={event.id} event={event} />)}
      {history.hasNextPage && !history.isFetchNextPageError &&
        <MoreButton pending={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()} />}
    </section>
  )
}
