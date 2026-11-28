import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Link2, Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { SessionRequest } from '../session/api'
import { Loading, MoreButton, Problem, usePage } from '../workspaces/PortalUi'
import { ArchiveDialog, RecordEditor } from './CustomerDialogs'
import { segmentLabels } from './types'

type CustomerLink = { id: string; name: string; code: string }
type Relationship = {
  id: string; kind: 'RELATED' | 'PARTNER' | 'REFERS'; direction: 'OUTGOING' | 'INCOMING' | 'BOTH'; customer: CustomerLink
}
type TimelineKind = 'ACTIVITY' | 'NOTE' | 'TASK_CREATED' | 'TASK_COMPLETED' | 'MERGE' | 'TRANSACTION'
type Event = { key: string; kind: TimelineKind; at: string; title: string; detail: string | null; source: string | null;
  externalReference: string | null; currency: string | null; amount: string | null }
type Profile = {
  segments: (keyof typeof segmentLabels)[]
  lastInteraction: string | null
  evaluatedAt: string
  counts: { contacts: number; openTasks: number; overdue: number; relationships: number }
  contacts: { id: string; fullName: string; email: string | null; phone: string | null; isPrimary: boolean }[]
  score: { score: number | null; level: 'HEALTHY' | 'WATCH' | 'AT_RISK' | 'INSUFFICIENT_DATA'
    factors: { key: keyof typeof factorLabels; points: number; maximum: number }[] }
  transactionsStatus: 'RESTRICTED' | 'NOT_CONNECTED' | 'LINKED'
  sources: { key: string; label: string; syncedAt: string }[]
}

const relationshipLabels = { RELATED: 'Có liên hệ', PARTNER: 'Đối tác', REFERS: 'Giới thiệu khách hàng khác' }
const eventLabels: Record<TimelineKind, string> = {
  ACTIVITY: 'Tương tác', NOTE: 'Ghi chú', TASK_CREATED: 'Tạo công việc', TASK_COMPLETED: 'Hoàn tất công việc',
  MERGE: 'Gộp hồ sơ', TRANSACTION: 'Giao dịch',
}
const scoreLabels: Record<Profile['score']['level'], string> = {
  HEALTHY: 'Chăm sóc tốt', WATCH: 'Cần theo dõi', AT_RISK: 'Cần ưu tiên', INSUFFICIENT_DATA: 'Chưa đủ dữ liệu',
}
const factorLabels = {
  recency: 'Tương tác gần đây', overdue: 'Công việc quá hạn', owner: 'Người phụ trách', contact: 'Kênh liên hệ',
} as const

const timeFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' })

function date(value: string) { return timeFormat.format(new Date(value)) }

function RelationshipEditor({ base, customerId, request, close, save }: {
  base: string; customerId: string; request: SessionRequest; close: () => void
  save: (body: { targetId: string; kind: string }) => Promise<void>
}) {
  const [input, setInput] = useState('')
  const [term, setTerm] = useState('')
  const matches = useQuery({
    queryKey: [base, '360-lookup', term],
    queryFn: ({ signal }) => request<{ items: CustomerLink[] }>(
      base + '?' + new URLSearchParams({ q: term, page: '1', pageSize: '25' }), { signal }),
    enabled: Boolean(term),
  })
  const options = matches.data?.items.filter(({ id }) => id !== customerId) ?? []
  return <RecordEditor title="Thêm quan hệ khách hàng" description="Tìm theo tên hoặc mã rồi chọn một hồ sơ trong workspace."
    close={close} conflict="Quan hệ đã tồn tại hoặc hồ sơ vừa thay đổi. Hãy kiểm tra lại danh sách."
    save={async (data) => {
      const targetId = String(data.get('targetId') ?? '')
      if (!options.some(({ id }) => id === targetId)) throw new Error('Select a customer')
      await save({ targetId, kind: String(data.get('kind')) })
    }}>
    <label className="crm-field"><span>Tên hoặc mã khách hàng</span><Input value={input} maxLength={120}
      onChange={(event) => setInput(event.target.value)} /></label>
    <Button type="button" className="self-end" variant="outline" disabled={!input.trim()} onClick={() => {
      if (term === input.trim()) void matches.refetch()
      else setTerm(input.trim())
    }}>Tìm hồ sơ</Button>
    {term && matches.isPending && <Loading text="Đang tìm khách hàng…" />}
    {matches.isError && <Problem text="Không thể tìm khách hàng." retry={() => void matches.refetch()} />}
    {matches.isSuccess && !options.length && <p className="hub-muted">Không tìm thấy hồ sơ khác phù hợp.</p>}
    <label className="crm-field"><span>Khách hàng liên quan</span><select key={term} name="targetId" required defaultValue="">
      <option value="">Chọn hồ sơ</option>
      {options.map(({ id, name, code }) => <option key={id} value={id}>{name} · {code}</option>)}
    </select></label>
    <label className="crm-field"><span>Loại quan hệ</span><select name="kind">
      {Object.entries(relationshipLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
    </select></label>
  </RecordEditor>
}

export function Customer360({ endpoint, base, customerId, request, canWrite }: {
  endpoint: string; base: string; customerId: string; request: SessionRequest; canWrite: boolean
}) {
  const path = endpoint + '/360'
  const client = useQueryClient()
  const profile = useQuery({ queryKey: [path], queryFn: ({ signal }) => request<Profile>(path, { signal }) })
  const links = usePage<Relationship>(request, path + '/relationships')
  const [kind, setKind] = useState<TimelineKind | ''>('')
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Relationship | null>(null)
  const events = usePage<Event>(request, path + '/timeline' + (kind ? '?' + new URLSearchParams({ kind }) : ''))
  const rows = events.data?.pages.flatMap((page) => page.items) ?? []
  const relationships = links.data?.pages.flatMap((page) => page.items) ?? []

  function refreshRelationships() {
    void client.invalidateQueries({ queryKey: [path] })
    void client.invalidateQueries({ queryKey: [path + '/relationships'] })
  }

  const snapshot = profile.data
  return <div className="grid gap-4">
    {profile.isPending && <Loading text="Đang tổng hợp hồ sơ Customer 360°…" />}
    {profile.isError && <Problem text="Không thể tải số liệu hồ sơ." retry={() => void profile.refetch()} />}
    {snapshot && <>
      <div className="grid gap-3 md:grid-cols-2">
        <section className="crm-panel" aria-label="Điểm sức khỏe khách hàng">
          <div className="crm-panel-heading"><h2>Điểm sức khỏe</h2><Badge variant="outline">{scoreLabels[snapshot.score.level]}</Badge></div>
          {snapshot.score.score === null ? <p className="hub-muted">Cần ít nhất một tương tác đã diễn ra hoặc một công việc đang mở để tính điểm.</p>
            : <>
              <p className="mb-3 text-3xl font-semibold">{snapshot.score.score}<span className="text-base text-muted-foreground"> / 100</span></p>
              <dl className="grid gap-2 text-sm">{snapshot.score.factors.map(({ key, points, maximum }) => <div className="flex justify-between gap-4" key={key}>
                <dt>{factorLabels[key]}</dt><dd className="tabular-nums">{points} / {maximum}</dd>
              </div>)}</dl>
            </>}
          <p className="hub-muted mt-3">Tính lúc {date(snapshot.evaluatedAt)} từ hoạt động trong CustomerHub.</p>
        </section>
        <section className="crm-panel" aria-label="Phân khúc khách hàng">
          <div className="crm-panel-heading"><h2>Phân khúc khách hàng</h2></div>
          <div className="crm-inline-actions">
            {snapshot.segments.length ? snapshot.segments.map((segment) =>
              <Link to={base + '?' + new URLSearchParams({ segment })} key={segment} className="hub-back mb-0!">{segmentLabels[segment]}</Link>)
              : <p className="hub-muted">Hồ sơ hiện chưa thuộc phân khúc tự động nào.</p>}
          </div>
          <dl className="crm-information mt-3">
            <div><dt>Tương tác gần nhất</dt><dd>{snapshot.lastInteraction ? date(snapshot.lastInteraction) : 'Chưa ghi nhận'}</dd></div>
            <div><dt>Việc đang mở</dt><dd>{snapshot.counts.openTasks}</dd></div>
            <div><dt>Việc quá hạn</dt><dd>{snapshot.counts.overdue}</dd></div>
            <div><dt>Quan hệ đang có</dt><dd>{snapshot.counts.relationships}</dd></div>
          </dl>
        </section>
      </div>
      <section className="crm-panel" aria-label="Đầu mối liên hệ">
        <div className="crm-panel-heading"><h2>Đầu mối liên hệ</h2>
          <div className="crm-inline-actions">
            <Link to={base.replace(/customers$/, 'sales') + '?' + new URLSearchParams({ customerId })} className="hub-back mb-0!">Cơ hội bán hàng</Link>
            <Link to="?tab=contacts" className="hub-back mb-0!">Xem {snapshot.counts.contacts} liên hệ</Link>
          </div>
        </div>
        {snapshot.contacts.length ? <ul className="crm-contact-list">{snapshot.contacts.map((contact) =>
          <li key={contact.id}><div className="crm-contact-info"><strong>{contact.fullName}</strong>
            {contact.isPrimary && <Badge variant="outline" className="ml-2">Liên hệ chính</Badge>}
            <p>{[contact.email, contact.phone].filter(Boolean).join(' · ') || 'Chưa có email hay điện thoại'}</p>
          </div></li>)}</ul> : <p className="hub-muted">Chưa có liên hệ trong hồ sơ.</p>}
      </section>
      <section className="crm-panel" aria-label="Nguồn dữ liệu và giao dịch">
        <div className="crm-panel-heading"><h2>Nguồn dữ liệu và giao dịch</h2></div>
        <p className="mb-2 text-sm"><strong>CustomerHub</strong> · Hồ sơ, tương tác, ghi chú và công việc</p>
        {snapshot.transactionsStatus === 'NOT_CONNECTED' && <p className="hub-muted">Hồ sơ chưa có nguồn giao dịch bên ngoài đã đồng bộ.</p>}
        {snapshot.transactionsStatus === 'RESTRICTED' && <p className="hub-muted">Chi tiết giao dịch dành cho quản trị viên workspace.</p>}
        {snapshot.transactionsStatus === 'LINKED' && <>
          <ul className="list-inside list-disc text-sm">{snapshot.sources.map(({ key, label, syncedAt }) =>
            <li key={key + ':' + label}>{label} · Lần đồng bộ gần nhất {date(syncedAt)}</li>)}</ul>
          <Button variant="outline" className="mt-2" onClick={() => setKind('TRANSACTION')}>Lọc giao dịch</Button>
        </>}
      </section>
    </>}

    <section className="crm-panel" aria-label="Quan hệ khách hàng">
      <div className="crm-panel-heading"><h2><Link2 size={17} className="mr-2 inline" aria-hidden="true" />Quan hệ khách hàng</h2>
        {canWrite && <Button variant="outline" onClick={() => setAdding(true)}><Plus aria-hidden="true" /> Thêm quan hệ</Button>}
      </div>
      {links.isPending && <Loading text="Đang tải quan hệ…" />}
      {links.isError && <Problem text="Không thể tải quan hệ." retry={() => void (links.isFetchNextPageError ? links.fetchNextPage() : links.refetch())} />}
      {links.isSuccess && !relationships.length && <p className="hub-muted">Hồ sơ chưa có quan hệ với khách hàng khác.</p>}
      <ul className="crm-contact-list">{relationships.map((relationship) => (
        <li key={relationship.id}>
          <div className="crm-contact-info">
            <Link className="hub-back mb-0!" to={`${base}/${relationship.customer.id}?tab=360`}>{relationship.customer.name}</Link>
            <p>{relationship.customer.code} · {relationship.direction === 'INCOMING' ? 'Được giới thiệu bởi' : relationshipLabels[relationship.kind]}</p>
          </div>
          {canWrite && <Button variant="ghost" size="icon" aria-label={`Gỡ quan hệ với ${relationship.customer.name}`}
            onClick={() => setRemoving(relationship)}><Trash2 aria-hidden="true" /></Button>}
        </li>
      ))}</ul>
      {links.hasNextPage && <MoreButton pending={links.isFetchingNextPage} onClick={() => void links.fetchNextPage()} />}
    </section>

    <section className="crm-panel" aria-label="Dòng thời gian hợp nhất">
      <div className="crm-panel-heading"><h2><CalendarClock size={17} className="mr-2 inline" aria-hidden="true" />Dòng thời gian hợp nhất</h2>
        <label className="crm-field"><span>Loại sự kiện</span><select value={kind} onChange={(event) => setKind(event.target.value as TimelineKind | '')}>
          <option value="">Tất cả sự kiện</option>
          {Object.entries(eventLabels).filter(([value]) => value !== 'TRANSACTION' || snapshot?.transactionsStatus === 'LINKED')
            .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </div>
      {events.isPending && <Loading text="Đang tải dòng thời gian…" />}
      {events.isError && <Problem text="Không thể tải dòng thời gian." retry={() => void (events.isFetchNextPageError ? events.fetchNextPage() : events.refetch())} />}
      {events.isSuccess && !rows.length && <p className="hub-muted">{kind === 'TRANSACTION' ? 'Nguồn đã liên kết. Chưa có bản ghi giao dịch cho hồ sơ này.' : 'Chưa có sự kiện phù hợp.'}</p>}
      <ol className="grid gap-2">{rows.map((row) => (
        <li key={row.key} className="grid gap-1 border-b border-border py-2 last:border-b-0">
          <div className="crm-inline-actions"><Badge variant="outline">{eventLabels[row.kind]}</Badge>
            <time className="text-sm text-muted-foreground" dateTime={row.at}>{date(row.at)}</time>
          </div>
          <p className="whitespace-pre-wrap break-words text-sm">{row.title}</p>
          {row.kind === 'MERGE' && row.detail && <p className="hub-muted">Mã hồ sơ đã gộp {row.detail}</p>}
          {row.source && <p className="hub-muted">{[row.source, row.externalReference, row.amount !== null && `${row.amount} ${row.currency}`].filter(Boolean).join(' · ')}</p>}
        </li>
      ))}</ol>
      {events.hasNextPage && <MoreButton pending={events.isFetchingNextPage} onClick={() => void events.fetchNextPage()} />}
    </section>

    {adding && <RelationshipEditor base={base} customerId={customerId} request={request} close={() => setAdding(false)}
      save={async (body) => {
        await request(path + '/relationships', { method: 'POST', body: JSON.stringify(body) })
        refreshRelationships()
      }} />}
    {removing && <ArchiveDialog title="Gỡ quan hệ khách hàng?" description={`Quan hệ với ${removing.customer.name} sẽ được ẩn khỏi cả hai hồ sơ.`}
      confirmLabel="Gỡ quan hệ" close={() => setRemoving(null)} archive={async () => {
        await request(path + '/relationships/' + removing.id, { method: 'DELETE' })
        refreshRelationships()
      }} />}
  </div>
}
