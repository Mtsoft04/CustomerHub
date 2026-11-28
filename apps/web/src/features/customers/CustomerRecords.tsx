import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Pencil, Pin, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { SessionRequest } from '../session/api'
import { Loading, MoreButton, Problem, usePage } from '../workspaces/PortalUi'
import type { Role } from '../workspaces/types'
import { ArchiveDialog, RecordEditor } from './CustomerDialogs'
import type { Contact } from './types'

interface Person { id: string; displayName: string }
interface Note { id: string; body: string; isPinned: boolean; author: Person; createdAt: string; updatedAt: string }
interface Task {
  id: string
  title: string
  description: string | null
  status: keyof typeof statuses
  priority: keyof typeof priorities
  dueAt: string | null
  completedAt: string | null
  creator: Person
  assignee: { id: string; user: Person } | null
  contact: { id: string; fullName: string } | null
}
const statuses = { TODO: 'Cần làm', IN_PROGRESS: 'Đang làm', COMPLETED: 'Hoàn thành', CANCELLED: 'Đã hủy' } as const
const priorities = { LOW: 'Thấp', MEDIUM: 'Trung bình', HIGH: 'Cao', URGENT: 'Khẩn cấp' } as const
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' })

interface PanelProps {
  endpoint: string
  request: SessionRequest
  role: Role
  userId: string
}
function useRefresh(base: string) {
  const cache = useQueryClient()
  return () => void cache.invalidateQueries({
    predicate: ({ queryKey: [key] }) => typeof key === 'string' && (key === base || key.startsWith(base + '?') || key.includes('/audit')),
  })
}
function localTime(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
function admin(role: Role) { return role === 'ADMIN' || role === 'OWNER' }

export function CustomerNotes({ endpoint, request, role, userId }: PanelProps) {
  const [editor, setEditor] = useState<Note | 'new' | null>(null)
  const [archive, setArchive] = useState<Note | null>(null)
  const list = usePage<Note>(request, endpoint)
  const items = list.data?.pages.flatMap((page) => page.items) ?? []
  const refresh = useRefresh(endpoint)
  const current = editor && editor !== 'new' ? editor : undefined

  return <section className="crm-panel" aria-labelledby="customer-notes">
    <div className="crm-panel-heading">
      <h2 id="customer-notes">Ghi chú</h2>
      {role !== 'VIEWER' && <Button className="crm-primary" onClick={() => setEditor('new')}><Plus aria-hidden="true" /> Thêm ghi chú</Button>}
    </div>
    {list.isPending && <Loading text="Đang tải ghi chú…" />}
    {list.isError && <Problem text="Không thể tải ghi chú." retry={() => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())} />}
    {list.isSuccess && items.length === 0 && <p className="hub-muted">Chưa có ghi chú.</p>}
    <ul className="grid gap-2">
      {items.map((note) => <li className="grid gap-2 border-b border-border py-2 last:border-0" key={note.id}>
        <div className="crm-inline-actions">
          <strong>{note.author.displayName}</strong>
          <time className="text-muted-foreground" dateTime={note.createdAt}>{dateFormat.format(new Date(note.createdAt))}</time>
          {note.isPinned && <Badge variant="outline"><Pin aria-hidden="true" /> Đã ghim</Badge>}
        </div>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{note.body}</p>
        <div className="crm-inline-actions">
          {(admin(role) || (role === 'MEMBER' && note.author.id === userId)) &&
            <Button variant="outline" onClick={() => setEditor(note)}><Pencil aria-hidden="true" /> Sửa ghi chú</Button>}
          {admin(role) && <Button variant="destructive" onClick={() => setArchive(note)}><Trash2 aria-hidden="true" /> Xóa ghi chú</Button>}
        </div>
      </li>)}
    </ul>
    {list.hasNextPage && !list.isFetchNextPageError &&
      <MoreButton pending={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />}
    {editor && <RecordEditor title={current ? 'Sửa ghi chú' : 'Thêm ghi chú'} description="Nội dung ở dạng văn bản."
      close={() => setEditor(null)} save={async (values) => {
        await request(current ? `${endpoint}/${current.id}` : endpoint, {
          method: current ? 'PATCH' : 'POST',
          body: JSON.stringify({ body: String(values.get('body') ?? '').trim(), isPinned: values.has('isPinned') }),
        })
        refresh()
      }}>
      <label className="crm-field crm-field-wide"><span>Nội dung ghi chú</span>
        <Textarea name="body" defaultValue={current?.body} rows={5} maxLength={4000} required /></label>
      <label className="crm-check crm-field-wide"><input name="isPinned" type="checkbox" defaultChecked={current?.isPinned} /> Ghim ghi chú</label>
    </RecordEditor>}
    {archive && <ArchiveDialog title="Xóa ghi chú?" description="Ghi chú sẽ được ẩn khỏi hồ sơ khách hàng."
      close={() => setArchive(null)} archive={async () => {
        await request<void>(`${endpoint}/${archive.id}`, { method: 'DELETE' })
        refresh()
      }} />}
  </section>
}

function TaskEditor({ request, endpoint, task, close, saved }: {
  request: SessionRequest
  endpoint: string
  task?: Task
  close: () => void
  saved: () => void
}) {
  const assignees = usePage<{ id: string; user: Person }>(request, endpoint + '/assignees')
  const contacts = usePage<Contact>(request, endpoint.replace(/\/tasks$/, '/contacts'))
  const people = assignees.data?.pages.flatMap((page) => page.items) ?? []
  const links = contacts.data?.pages.flatMap((page) => page.items) ?? []
  const dueTime = localTime(task?.dueAt)
  return <RecordEditor title={task ? 'Sửa công việc' : 'Tạo công việc'} description="Theo dõi một việc cần làm cho khách hàng này."
    close={close} save={async (values) => {
      const due = String(values.get('dueAt') ?? '')
      const assignee = String(values.get('assignee') ?? '')
      const contact = String(values.get('contact') ?? '')
      const data = {
        title: String(values.get('title') ?? '').trim(),
        description: String(values.get('description') ?? '').trim() || null,
        priority: values.get('priority'), status: values.get('status'),
        dueAt: due === dueTime ? task?.dueAt ?? null : due ? new Date(due).toISOString() : null,
        ...(assignee !== (task?.assignee?.id ?? '') ? { assigneeId: assignee || null } : {}),
        ...(contact !== (task?.contact?.id ?? '') ? { contactId: contact || null } : {}),
      }
      await request(task ? `${endpoint}/${task.id}` : endpoint, { method: task ? 'PATCH' : 'POST', body: JSON.stringify(data) })
      saved()
    }}>
    <label className="crm-field crm-field-wide"><span>Tiêu đề công việc</span><Input name="title" defaultValue={task?.title} maxLength={160} required /></label>
    <label className="crm-field"><span>Ưu tiên</span><select name="priority" defaultValue={task?.priority ?? 'MEDIUM'}>
      {Object.entries(priorities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    <label className="crm-field"><span>Trạng thái</span><select name="status" defaultValue={task?.status ?? 'TODO'}>
      {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    <label className="crm-field"><span>Hạn xử lý</span><Input type="datetime-local" name="dueAt" defaultValue={dueTime} /></label>
    <div className="grid gap-1"><label className="crm-field"><span>Người phụ trách</span>
      <select name="assignee" defaultValue={task?.assignee?.id ?? ''}><option value="">Chưa phân công</option>
        {task?.assignee && !people.some((item) => item.id === task.assignee?.id) && <option value={task.assignee.id}>{task.assignee.user.displayName}</option>}
        {people.map((item) => <option key={item.id} value={item.id}>{item.user.displayName}</option>)}
      </select>
    </label>{assignees.hasNextPage && <Button type="button" variant="outline" onClick={() => void assignees.fetchNextPage()}>Tải thêm thành viên</Button>}</div>
    <div className="grid gap-1"><label className="crm-field"><span>Liên hệ liên quan</span>
      <select name="contact" defaultValue={task?.contact?.id ?? ''}><option value="">Không chọn</option>
        {task?.contact && !links.some((item) => item.id === task.contact?.id) && <option value={task.contact.id}>{task.contact.fullName}</option>}
        {links.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}
      </select>
    </label>{contacts.hasNextPage && <Button type="button" variant="outline" onClick={() => void contacts.fetchNextPage()}>Tải thêm liên hệ</Button>}</div>
    <label className="crm-field crm-field-wide"><span>Mô tả</span>
      <Textarea name="description" defaultValue={task?.description ?? ''} maxLength={4000} rows={4} />
    </label>
  </RecordEditor>
}

export function CustomerTasks({ endpoint, request, role, userId }: PanelProps) {
  const [displayTime, setDisplayTime] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setDisplayTime(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const [editor, setEditor] = useState<Task | 'new' | null>(null)
  const [archive, setArchive] = useState<Task | null>(null)
  const [filter, setFilter] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const list = usePage<Task>(request, filter ? `${endpoint}?status=${filter}` : endpoint)
  const rows = list.data?.pages.flatMap((page) => page.items) ?? []
  const refresh = useRefresh(endpoint)

  async function status(task: Task) {
    setBusy(task.id)
    setError('')
    try {
      await request(`${endpoint}/${task.id}`, {
        method: 'PATCH', body: JSON.stringify({ status: task.status === 'COMPLETED' ? 'TODO' : 'COMPLETED' }),
      })
      refresh()
    } catch {
      setError('Không thể đổi trạng thái công việc.')
    } finally {
      setBusy('')
    }
  }

  return <section className="crm-panel" aria-labelledby="customer-tasks">
    <div className="crm-panel-heading">
      <h2 id="customer-tasks">Công việc</h2>
      {role !== 'VIEWER' && <Button className="crm-primary" onClick={() => setEditor('new')}><Plus aria-hidden="true" /> Tạo công việc</Button>}
    </div>
    <label className="crm-field mb-3 max-w-64"><span>Lọc trạng thái công việc</span>
      <select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">Tất cả</option>
        {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
    </label>
    {list.isPending && <Loading text="Đang tải công việc…" />}
    {list.isError && <Problem text="Không thể tải công việc." retry={() => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())} />}
    {error && <Problem text={error} />}
    {list.isSuccess && rows.length === 0 && <p className="hub-muted">Chưa có công việc phù hợp.</p>}
    <ul className="grid gap-2">
      {rows.map((task) => {
        const edit = admin(role) || (role === 'MEMBER' && [task.creator.id, task.assignee?.user.id].includes(userId))
        const late = task.dueAt && Date.parse(task.dueAt) < displayTime && ['TODO', 'IN_PROGRESS'].includes(task.status)
        return <li className="grid gap-2 border-b border-border py-3 last:border-0" key={task.id}>
          <div className="crm-inline-actions"><strong className="[overflow-wrap:anywhere]">{task.title}</strong>
            <Badge variant="outline">{statuses[task.status]}</Badge><Badge variant="outline">{priorities[task.priority]}</Badge>
            {late && <Badge variant="destructive">Quá hạn</Badge>}</div>
          <p className="text-muted-foreground">
            {task.assignee?.user.displayName ?? 'Chưa phân công'}{task.contact && ` · ${task.contact.fullName}`}
            {task.dueAt && <> · Hạn <time dateTime={task.dueAt}>{dateFormat.format(new Date(task.dueAt))}</time></>}
          </p>
          {task.description && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{task.description}</p>}
          <div className="crm-inline-actions">
            {edit && task.status !== 'CANCELLED' &&
              <Button variant="outline" disabled={busy === task.id} onClick={() => void status(task)}>
                {task.status === 'COMPLETED' ? <><RotateCcw aria-hidden="true" /> Mở lại</> : <><Check aria-hidden="true" /> Hoàn thành</>}
              </Button>}
            {edit && <Button variant="ghost" onClick={() => setEditor(task)}><Pencil aria-hidden="true" /> Sửa công việc</Button>}
            {admin(role) && <Button variant="destructive" onClick={() => setArchive(task)}><Trash2 aria-hidden="true" /> Xóa công việc</Button>}
          </div>
        </li>
      })}
    </ul>
    {list.hasNextPage && !list.isFetchNextPageError &&
      <MoreButton pending={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />}
    {editor && <TaskEditor request={request} endpoint={endpoint} task={editor === 'new' ? undefined : editor}
      close={() => setEditor(null)} saved={refresh} />}
    {archive && <ArchiveDialog title="Xóa công việc?" description="Công việc sẽ được ẩn khỏi hồ sơ khách hàng."
      close={() => setArchive(null)} archive={async () => {
        await request<void>(`${endpoint}/${archive.id}`, { method: 'DELETE' })
        refresh()
      }} />}
  </section>
}
