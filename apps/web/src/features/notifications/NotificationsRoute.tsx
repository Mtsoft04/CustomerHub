import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Settings2 } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ApiError, type SessionRequest } from '../session/api'
import { Loading, MoreButton, Problem, SectionHeading, usePage } from '../workspaces/PortalUi'
import { summaryKey, type Summary, useRefreshInbox } from './notification-cache'

const labels = {
  CUSTOMER_ASSIGNED: 'Khách hàng được phân công',
  TASK_DUE: 'Công việc đến hạn',
  WORKFLOW_REMINDER_DUE: 'Lời nhắc chăm sóc đến hạn',
}

type Kind = keyof typeof labels
type Notice = { id: string; kind: Kind; title: string; workspaceId: string; workspaceName: string; customerId: string | null;
  createdAt: string; readAt: string | null }
type Preference = { kind: Kind; email: boolean; inApp: boolean }
type Settings = { emailAvailable: boolean; items: Preference[] }

const time = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

function NoticeRow({ notice, mark, pending }: { notice: Notice; mark: (id: string) => void; pending: boolean }) {
  const base = `/workspaces/${notice.workspaceId}`
  const to = notice.kind === 'WORKFLOW_REMINDER_DUE' ? base + '/workflows?view=reminders'
    : notice.customerId ? base + '/customers/' + notice.customerId + (notice.kind === 'TASK_DUE' ? '?tab=tasks' : '') : undefined

  return <article className="notification-row" data-unread={notice.readAt ? undefined : ''}>
    <div>
      <p className="notification-meta">{labels[notice.kind]} · {notice.workspaceName}</p>
      <h2>{to ? <Link to={to} onClick={() => { if (!notice.readAt) mark(notice.id) }}>{notice.title}</Link> : notice.title}</h2>
      <time className="notification-meta" dateTime={notice.createdAt}>{time.format(new Date(notice.createdAt))}</time>
    </div>
    {!notice.readAt && <Button variant="ghost" size="sm" disabled={pending} onClick={() => mark(notice.id)}>
      <Check aria-hidden="true" /> Đánh dấu đã đọc
    </Button>}
  </article>
}

function Preferences({ request }: { request: SessionRequest }) {
  const cache = useQueryClient()
  const key = ['/notifications/preferences']
  const settings = useQuery({ queryKey: key, queryFn: ({ signal }) => request<Settings>(key[0], { signal }) })
  const save = useMutation({
    mutationFn: ({ kind, ...values }: Preference) => request<void>(key[0] + '/' + kind, { method: 'PUT', body: JSON.stringify(values) }),
    onSuccess: (_data, value) => cache.setQueryData<Settings>(key, (current) => current && ({
      ...current, items: current.items.map((item) => item.kind === value.kind ? value : item),
    })),
  })

  if (settings.isPending) return <Loading text="Đang tải tùy chọn…" />
  if (settings.isError) return <Problem text="Không thể tải tùy chọn thông báo." retry={() => void settings.refetch()} />

  return <section className="notification-panel" aria-label="Tùy chọn thông báo">
    {!settings.data.emailAvailable && <p className="notification-meta notification-settings-note">Máy chủ chưa kết nối gửi email. Bạn vẫn có thể lưu tùy chọn nhận.</p>}
    {settings.data.items.map((item) => <fieldset className="notification-preference" key={item.kind} disabled={save.isPending}>
      <legend>{labels[item.kind]}</legend>
      <label><Switch checked={item.inApp} onCheckedChange={(inApp) => save.mutate({ ...item, inApp })} /> Trong ứng dụng</label>
      <label><Switch checked={item.email} onCheckedChange={(email) => save.mutate({ ...item, email })} /> Email</label>
    </fieldset>)}
    {save.isError && <Problem text="Không thể lưu tùy chọn thông báo." retry={() => { if (save.variables) save.mutate(save.variables) }} />}
  </section>
}

function Inbox({ request, noticeId }: { request: SessionRequest; noticeId: string | null }) {
  const [filter, setFilter] = useState<'ALL' | 'UNREAD'>('ALL')
  const list = usePage<Notice>(request, '/notifications?filter=' + filter)
  const refresh = useRefreshInbox()
  const { data: summary } = useQuery({
    queryKey: summaryKey, queryFn: ({ signal }) => request<Summary>('/notifications/summary', { signal }),
  })
  const unread = summary?.unread ?? 0
  const detail = useQuery({
    queryKey: ['/notifications/detail', noticeId], enabled: Boolean(noticeId),
    queryFn: ({ signal }) => request<Notice>('/notifications/' + encodeURIComponent(noticeId!), { signal }),
  })
  const mark = useMutation({
    mutationFn: (id?: string) => request<void>(id ? `/notifications/${id}/read` : '/notifications/read-all', { method: 'PATCH' }),
    onSuccess: async () => { await refresh() },
  })
  const rows = list.data?.pages.flatMap((page) => page.items) ?? []
  return <>
    {noticeId && <section className="notification-panel" aria-label="Thông báo từ email">
      {detail.isPending && <Loading text="Đang tìm thông báo…" />}
      {detail.isError && <Problem text={detail.error instanceof ApiError && [400, 404].includes(detail.error.status)
        ? 'Thông báo này không khả dụng cho tài khoản của bạn.' : 'Không thể tải thông báo này.'}
        retry={() => void detail.refetch()} />}
      {detail.data && <NoticeRow notice={detail.data} mark={mark.mutate} pending={mark.isPending} />}
    </section>}
    <section className="notification-panel" aria-label="Hộp thư thông báo">
      <div className="notification-toolbar">
        <div className="notification-actions">
          <Button variant={filter === 'ALL' ? 'default' : 'outline'} aria-pressed={filter === 'ALL'} onClick={() => setFilter('ALL')}>Tất cả</Button>
          <Button variant={filter === 'UNREAD' ? 'default' : 'outline'} aria-pressed={filter === 'UNREAD'} onClick={() => setFilter('UNREAD')}>Chưa đọc</Button>
        </div>
        <Button variant="ghost" disabled={mark.isPending || (!unread && !rows.some((row) => !row.readAt))}
          onClick={() => mark.mutate(undefined)}><Check aria-hidden="true" /> Đọc tất cả</Button>
      </div>
      {mark.isError && <Problem text="Không thể cập nhật trạng thái đã đọc." />}
      {list.isPending && <Loading text="Đang tải thông báo…" />}
      {list.isError && <Problem text="Không thể tải thông báo." retry={() => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())} />}
      {list.isSuccess && !rows.length && <p className="notification-empty">{filter === 'UNREAD' ? 'Bạn đã đọc hết thông báo.' : 'Bạn chưa có thông báo.'}</p>}
      <ul>{rows.filter((row) => row.id !== noticeId || !detail.data).map((row) => <li key={row.id}>
        <NoticeRow notice={row} mark={mark.mutate} pending={mark.isPending} />
      </li>)}</ul>
      {list.hasNextPage && !list.isFetchNextPageError && <MoreButton pending={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />}
    </section>
  </>
}

export function NotificationsRoute({ request }: { request: SessionRequest }) {
  const [params, setParams] = useSearchParams()
  const preferences = params.get('view') === 'preferences'
  return <div className="notification-page">
    <div className="notification-heading">
      <SectionHeading title="Trung tâm thông báo" />
      <Button variant="outline" aria-pressed={preferences} onClick={() => setParams(preferences ? {} : { view: 'preferences' })}>
        <Settings2 aria-hidden="true" /> {preferences ? 'Về hộp thư' : 'Tùy chọn nhận'}
      </Button>
    </div>
    {preferences ? <Preferences request={request} /> : <Inbox request={request} noticeId={params.get('notice')} />}
  </div>
}
