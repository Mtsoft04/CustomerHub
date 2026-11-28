import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import type { SessionRequest } from '../session/api'
import { Loading, Problem } from '../workspaces/PortalUi'

type Summary = {
  activities: { id: string; subject: string; occurredAt: string }[]
  notes: { id: string; body: string }[]
  tasks: { id: string; title: string; dueAt: string | null }[]
  fields: { id: string; name: string; value: string | number | boolean | string[] | null }[]
}

const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' })

export function CustomerOverview({ path, request }: { path: string; request: SessionRequest }) {
  const summary = useQuery({ queryKey: [path], queryFn: ({ signal }) => request<Summary>(path, { signal }) })
  if (summary.isPending) return <Loading text="Đang tải tổng quan…" />
  if (summary.isError) return <Problem text="Không thể tải tổng quan khách hàng." retry={() => void summary.refetch()} />
  const { notes, tasks, activities, fields } = summary.data
  const recent = [
    { title: 'Tương tác gần đây', tab: 'activity', items: activities.map(({ id, subject, occurredAt }) => ({
      id, text: subject, dateTime: occurredAt,
    })) },
    { title: 'Công việc đang mở', tab: 'tasks', items: tasks.map(({ id, title, dueAt }) => ({
      id, text: title, dateTime: dueAt,
    })) },
    { title: 'Ghi chú gần đây', tab: 'notes', items: notes.map(({ id, body }) => ({
      id, text: body, dateTime: null,
    })) },
  ]
  return <div className="grid gap-3">
    {recent.map(({ title, tab, items }) => <section className="crm-panel" key={tab} aria-label={title}>
      <div className="crm-panel-heading"><h2>{title}</h2><Link className="hub-back mb-0!" to={`?tab=${tab}`}>Xem {title.toLowerCase()}</Link></div>
      {items.length ? <ul className="grid gap-1">{items.map(({ id, text, dateTime }) => <li key={id} className="min-w-0 py-1">
        <p className="line-clamp-2 [overflow-wrap:anywhere]">{text}</p>
        {dateTime && <time className="text-sm text-muted-foreground" dateTime={dateTime}>{date.format(new Date(dateTime))}</time>}
      </li>)}</ul> : <p className="hub-muted">Chưa có bản ghi.</p>}
    </section>)}
    {!!fields.length && <section className="crm-panel" aria-labelledby="customer-custom-summary">
      <div className="crm-panel-heading"><h2 id="customer-custom-summary">Trường tùy chỉnh</h2></div>
      <dl className="crm-information">{fields.map(({ id, name, value }) => <div key={id}>
        <dt>{name}</dt><dd>{Array.isArray(value) ? value.join(', ') : typeof value === 'boolean' ? value ? 'Có' : 'Không' : value ?? '—'}</dd>
      </div>)}</dl>
    </section>}
  </div>
}
