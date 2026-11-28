import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CalendarDays, History, Mail, MapPin, MessageSquare, Pencil, Phone, Plus, StickyNote, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { Contact } from '../customers/types'
import { ArchiveDialog, RecordEditor } from '../customers/CustomerDialogs'
import { ApiError } from '../session/api'
import type { SessionRequest } from '../session/api'
import { Loading, MoreButton, Problem, usePage } from '../workspaces/PortalUi'
import type { Role } from '../workspaces/types'
import './activity-timeline.css'

const activityTypes = {
  NOTE: { label: 'Ghi chú', icon: StickyNote },
  CALL: { label: 'Cuộc gọi', icon: Phone },
  EMAIL: { label: 'Email', icon: Mail },
  MEETING: { label: 'Cuộc họp', icon: CalendarDays },
  MESSAGE: { label: 'Tin nhắn', icon: MessageSquare },
  VISIT: { label: 'Thăm khách hàng', icon: MapPin },
  FOLLOW_UP: { label: 'Theo dõi', icon: History },
  OTHER: { label: 'Khác', icon: StickyNote },
} as const

type ActivityType = keyof typeof activityTypes

interface ActivityInput {
  type: ActivityType
  subject: string
  notes: string | null
  occurredAt: string
  contactId?: string | null
  responsibleId?: string | null
}

interface Activity extends ActivityInput {
  id: string
  author: { id: string; displayName: string }
  contact: Pick<Contact, 'id' | 'fullName'> | null
  responsible: { id: string; user: { displayName: string } } | null
}

const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' })

function localDateTime(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function ActivityEditor({ activity, endpoint, request, close, save }: {
  activity?: Activity
  endpoint: string
  request: SessionRequest
  close: () => void
  save: (data: ActivityInput) => Promise<void>
}) {
  const customer = endpoint.replace(/\/activities$/, '')
  const contacts = usePage<Contact>(request, customer + '/contacts')
  const people = usePage<NonNullable<Activity['responsible']>>(request, customer + '/tasks/assignees')
  const contactItems = contacts.data?.pages.flatMap((page) => page.items) ?? []
  const members = people.data?.pages.flatMap((page) => page.items) ?? []
  const [initialTime] = useState(() => localDateTime(activity ? new Date(activity.occurredAt) : new Date()))

  return (
    <RecordEditor title={activity ? 'Chỉnh sửa tương tác' : 'Ghi tương tác'}
      description="Thời điểm hiển thị theo múi giờ trên thiết bị của bạn."
      close={close} save={(values) => {
        const time = String(values.get('occurredAt'))
        return save({
          type: values.get('type') as ActivityType,
          subject: String(values.get('subject') ?? '').trim(),
          notes: String(values.get('notes') ?? '').trim() || null,
          occurredAt: activity && time === initialTime ? activity.occurredAt : new Date(time).toISOString(),
          contactId: (values.get('contactId') || null) === activity?.contactId ? undefined : String(values.get('contactId') ?? '') || null,
          responsibleId: (values.get('responsibleId') || null) === activity?.responsibleId ? undefined : String(values.get('responsibleId') ?? '') || null,
        })
      }}>
      <label className="crm-field"><span>Loại tương tác</span>
        <select name="type" defaultValue={activity?.type ?? 'NOTE'}>
          {Object.entries(activityTypes).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="crm-field"><span>Thời điểm</span>
        <Input type="datetime-local" name="occurredAt" defaultValue={initialTime} required />
      </label>
      <div><label className="crm-field"><span>Liên hệ</span>
        <select name="contactId" defaultValue={activity?.contactId ?? ''}>
          <option value="">Không liên kết</option>
          {activity?.contact && !contactItems.some(({ id }) => id === activity.contact?.id)
            && <option value={activity.contact.id}>{activity.contact.fullName}</option>}
          {contactItems.map(({ id, fullName }) => <option key={id} value={id}>{fullName}</option>)}
        </select>
      </label>{contacts.hasNextPage && <Button type="button" variant="ghost" onClick={() => void contacts.fetchNextPage()}>Tải thêm liên hệ</Button>}</div>
      <div><label className="crm-field"><span>Người phụ trách</span>
        <select name="responsibleId" defaultValue={activity?.responsibleId ?? ''}>
          <option value="">Chưa phân công</option>
          {activity?.responsible && !members.some(({ id }) => id === activity.responsible?.id)
            && <option value={activity.responsible.id}>{activity.responsible.user.displayName}</option>}
          {members.map(({ id, user }) => <option key={id} value={id}>{user.displayName}</option>)}
        </select>
      </label>{people.hasNextPage && <Button type="button" variant="ghost" onClick={() => void people.fetchNextPage()}>Tải thêm thành viên</Button>}</div>
      <label className="crm-field crm-field-wide"><span>Tiêu đề</span>
        <Input name="subject" defaultValue={activity?.subject ?? ''} placeholder="VD: Xác nhận yêu cầu báo giá" maxLength={160} required />
      </label>
      <label className="crm-field crm-field-wide"><span>Nội dung</span>
        <Textarea name="notes" defaultValue={activity?.notes ?? ''} maxLength={4000} rows={4} />
      </label>
    </RecordEditor>
  )
}

export function ActivityTimeline({ endpoint, request, role, userId }: {
  endpoint: string
  request: SessionRequest
  role: Role
  userId: string
}) {
  const client = useQueryClient()
  const [filter, setFilter] = useState<ActivityType | ''>('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [editor, setEditor] = useState<Activity | 'new' | null>(null)
  const [archive, setArchive] = useState<Activity | null>(null)
  const canManage = role === 'OWNER' || role === 'ADMIN'
  const params = new URLSearchParams()
  if (filter) params.set('type', filter)
  if (from) params.set('from', new Date(from + 'T00:00:00').toISOString())
  if (to) {
    const end = new Date(to + 'T00:00:00')
    end.setDate(end.getDate() + 1)
    params.set('to', end.toISOString())
  }
  const invalidRange = Boolean(from && to && from > to)
  const list = usePage<Activity>(request, params.size ? `${endpoint}?${params}` : endpoint, !invalidRange)
  const rows = list.data?.pages.flatMap((page) => page.items) ?? []
  const inaccessible = list.error instanceof ApiError && list.error.status === 404

  function refresh() {
    void client.invalidateQueries({
      predicate: ({ queryKey: [key] }) => typeof key === 'string' && (key === endpoint || key.startsWith(endpoint + '?')),
    })
  }

  return (
    <section className="crm-panel" aria-labelledby="activity-heading">
      <div className="crm-panel-heading">
        <h2 id="activity-heading">Lịch sử tương tác</h2>
        {role !== 'VIEWER' && <Button className="crm-primary" onClick={() => setEditor('new')}>
          <Plus aria-hidden="true" /> Ghi tương tác
        </Button>}
      </div>
      <div className="crm-filters"><label className="crm-field activity-filter"><span>Lọc theo loại</span>
        <select value={filter} onChange={(event) => setFilter(event.target.value as ActivityType | '')}>
          <option value="">Tất cả tương tác</option>
          {Object.entries(activityTypes).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
        <label className="crm-field"><span>Từ ngày</span><Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="crm-field"><span>Đến ngày</span><Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      </div>
      {invalidRange && <Problem text="Ngày kết thúc phải bằng hoặc sau ngày bắt đầu." />}

      {!invalidRange && list.isPending && <Loading text="Đang tải lịch sử…" />}
      {list.isError && <Problem text={inaccessible ? 'Lịch sử tương tác không khả dụng.' : 'Không thể tải lịch sử tương tác.'}
        retry={inaccessible ? undefined : () => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())} />}
      {list.isSuccess && rows.length === 0 && (
        <div className="activity-empty"><History size={22} aria-hidden="true" />
          <p>{params.size ? 'Chưa có tương tác phù hợp.' : 'Khách hàng này chưa có tương tác.'}</p>
        </div>
      )}
      {!inaccessible && rows.length > 0 && (
        <ol className="activity-timeline">
          {rows.map((activity) => {
            const { icon: Icon, label } = activityTypes[activity.type]
            const canEdit = canManage || (role === 'MEMBER' && activity.author.id === userId)
            return (
              <li key={activity.id} className="activity-entry">
                <span className="activity-icon" data-type={activity.type}><Icon size={17} aria-hidden="true" /></span>
                <div className="activity-entry-content">
                  <div className="activity-entry-heading">
                    <div>
                      <Badge className="activity-type" data-type={activity.type} variant="outline">{label}</Badge>
                      <h3>{activity.subject}</h3>
                    </div>
                    {(canEdit || canManage) && <div className="crm-inline-actions">
                      {canEdit && <Button className="crm-icon-action" variant="ghost" size="icon"
                        aria-label={`Chỉnh sửa tương tác ${activity.subject}`} onClick={() => setEditor(activity)}>
                        <Pencil aria-hidden="true" />
                      </Button>}
                      {canManage && <Button className="crm-icon-action" variant="ghost" size="icon"
                        aria-label={`Xóa tương tác ${activity.subject}`} onClick={() => setArchive(activity)}>
                        <Trash2 aria-hidden="true" />
                      </Button>}
                    </div>}
                  </div>
                  <p className="activity-meta">
                    <time dateTime={activity.occurredAt}>{dateFormat.format(new Date(activity.occurredAt))}</time>
                    <span aria-hidden="true"> · </span>{activity.author.displayName}
                    {activity.contact && <> · Liên hệ {activity.contact.fullName}</>}
                    {activity.responsible && <> · Phụ trách {activity.responsible.user.displayName}</>}
                  </p>
                  {activity.notes && <p className="activity-notes">{activity.notes}</p>}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      {list.hasNextPage && !list.isFetchNextPageError && (
        <MoreButton pending={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
      )}

      {editor && <ActivityEditor endpoint={endpoint} request={request} activity={editor === 'new' ? undefined : editor} close={() => setEditor(null)} save={async (data) => {
        await request(editor === 'new' ? endpoint : `${endpoint}/${editor.id}`, {
          method: editor === 'new' ? 'POST' : 'PATCH', body: JSON.stringify(data),
        })
        refresh()
      }} />}
      {archive && <ArchiveDialog title="Xóa tương tác?"
        description={`“${archive.subject}” sẽ được ẩn khỏi lịch sử của khách hàng. Dữ liệu vẫn được giữ trong hệ thống.`}
        close={() => setArchive(null)} archive={async () => {
          await request<void>(`${endpoint}/${archive.id}`, { method: 'DELETE' })
          refresh()
        }} />}
    </section>
  )
}
