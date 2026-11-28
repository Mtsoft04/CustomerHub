import { useState, type FormEvent, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Download, SlidersHorizontal } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { ChartContainer } from '@/components/ui/chart'
import { Input } from '@/components/ui/input'
import { customerStatuses, customerTypes } from '../customers/types'
import { ApiError, type SessionRequest } from '../session/api'
import { Loading, Problem, SectionHeading, usePage } from '../workspaces/PortalUi'
import type { Workspace } from '../workspaces/types'
import '../customers/customers.css'
import './analytics.css'

const panels = {
  growth: 'Khách hàng mới theo thời gian',
  source: 'Nguồn khách hàng',
  province: 'Tỉnh/thành',
  group: 'Nhóm khách hàng',
  status: 'Trạng thái',
  staff: 'Hoạt động nhân viên',
} as const

type Panel = keyof typeof panels
type Distribution = { id: string | null; label: string; count: number }[]
type ClassificationOption = { id: string; name: string; kind: 'SOURCE' | 'GROUP' | 'TAG'; archivedAt: string | null }
type Report = { headers: string[]; rows: (string | number)[][] }
type ReportResult = Report & { range: { from: string; to: string } }
type Dashboard = {
  total: number; active: number; leads: number; added: number; assigned: number
  range: { from: string; to: string; period: 'day' | 'week' | 'month' }
  growth: { date: string; count: number }[]
  province: Distribution; group: Distribution; source: Distribution; status: Distribution
  staff: { id: string; name: string; assigned: number; interactions: number; completed: number }[] | null
}

const orderedPanels = Object.keys(panels) as Panel[]
const filterKeys = ['from', 'to', 'period', 'status', 'type', 'province', 'groupId', 'sourceId']
const countFormat = new Intl.NumberFormat('vi-VN')
const chartDate = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
const fullDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'UTC' })
const dateLabel = (value: string) => fullDate.format(new Date(value + 'T00:00:00Z'))

function validPanel(value: unknown): value is Panel {
  return typeof value === 'string' && Object.hasOwn(panels, value)
}

function loadPanels(key: string) {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (Array.isArray(saved) && saved.every(validPanel)) return [...new Set(saved)]
  } catch {
    // Use the workspace defaults when browser storage is unavailable.
  }
  return orderedPanels
}

function Section({ title, children, className = '', description }: {
  title: string; children: ReactNode; className?: string; description?: string
}) {
  return <section className={`analytics-panel ${className}`} aria-label={title}>
    <h2>{title}</h2>
    {description && <p className="analytics-muted">{description}</p>}
    {children}
  </section>
}

function ReportTable({ report }: { report: Report }) {
  const [page, setPage] = useState(0)
  const size = 15
  const pages = Math.ceil(report.rows.length / size)
  const current = Math.min(page, Math.max(0, pages - 1))
  if (!pages) return <p className="analytics-muted">Chưa có dữ liệu cho bộ lọc này.</p>
  return <>
    <div className="analytics-table-scroll">
      <table className="crm-table">
        <thead><tr>{report.headers.map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{report.rows.slice(current * size, (current + 1) * size).map((row, index) =>
          <tr key={index}>{row.map((value, column) => column === 0
            ? <th scope="row" key={column}>{value}</th>
            : <td key={column}>{typeof value === 'number' ? countFormat.format(value) : value}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
    {pages > 1 && <nav className="crm-inline-actions mt-3" aria-label="Phân trang báo cáo">
      <Button variant="outline" disabled={!current} onClick={() => setPage(current - 1)}>Trang trước</Button>
      <span className="text-sm" aria-live="polite">{current + 1} / {pages}</span>
      <Button variant="outline" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>Trang sau</Button>
    </nav>}
  </>
}

function DistributionPanel({ name, data, onReport }: { name: string; data: Distribution; onReport: () => void }) {
  const maximum = Math.max(1, data[0]?.count ?? 0)
  return <Section title={name}>
    {data.length ? <ul className="analytics-bars">
      {data.slice(0, 6).map(({ id, label, count }) => <li key={id ?? 'unclassified'}>
        <div><span>{label}</span><strong>{countFormat.format(count)}</strong></div>
        <span className="analytics-track" aria-hidden="true"><span style={{ width: `${100 * count / maximum}%` }} /></span>
      </li>)}
    </ul> : <p className="analytics-muted">Chưa có khách hàng mới phù hợp.</p>}
    <Button variant="ghost" className="analytics-report-link" onClick={onReport}>Xem báo cáo</Button>
  </Section>
}

function GrowthPanel({ data, onReport }: { data: Dashboard['growth']; onReport: () => void }) {
  return <Section title={panels.growth} className="analytics-wide">
    <ChartContainer className="aspect-auto h-64 w-full" config={{ count: { label: 'Khách hàng mới', color: 'var(--hub-green)' } }}>
      <LineChart data={data} margin={{ left: 6, right: 14, top: 10, bottom: 4 }}>
        <CartesianGrid vertical={false} stroke="var(--hub-line)" />
        <XAxis dataKey="date" tickFormatter={(date: string) => chartDate.format(new Date(date + 'T00:00:00Z'))} minTickGap={22} tickLine={false} axisLine={false} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={34} />
        <Tooltip labelFormatter={(date) => typeof date === 'string' ? dateLabel(date) : date}
          formatter={(value) => [value, 'Khách hàng mới']} contentStyle={{ background: 'var(--hub-surface)', borderColor: 'var(--hub-line)', color: 'var(--hub-ink)' }} />
        <Line type="linear" dataKey="count" stroke="var(--color-count)" strokeWidth={3}
          dot={data.length <= 31 ? { r: 3, fill: 'var(--color-count)' } : false} isAnimationActive={false} />
      </LineChart>
    </ChartContainer>
    <Button variant="ghost" className="analytics-report-link" onClick={onReport}>Xem dữ liệu tăng trưởng</Button>
  </Section>
}

function AnalyticsPage({ workspace, userId, request }: { workspace: Workspace; userId: string; request: SessionRequest }) {
  const [search, setSearch] = useSearchParams()
  const canManage = workspace.role === 'OWNER' || workspace.role === 'ADMIN'
  const storageKey = `customerhub.analytics.${userId}.${workspace.id}`
  const [shown, setShown] = useState(() => loadPanels(storageKey))
  const [customize, setCustomize] = useState(false)
  const [download, setDownload] = useState('')
  const [downloadError, setDownloadError] = useState(false)
  const base = `/workspaces/${workspace.id}`
  const endpoint = base + '/analytics'
  const isReport = search.get('view') === 'report'
  const selected = search.get('dimension')
  const dimension = validPanel(selected) && (selected !== 'staff' || canManage) ? selected : 'growth'
  const query = new URLSearchParams(filterKeys.flatMap((key) => search.get(key) ? [[key, search.get(key)!]] : []))
  const reportQuery = new URLSearchParams(query)
  reportQuery.set('dimension', dimension)
  const dashboard = useQuery({
    queryKey: [endpoint, query.toString()],
    queryFn: ({ signal }) => request<Dashboard>(endpoint + '?' + query, { signal }),
    enabled: !isReport,
  })
  const report = useQuery({
    queryKey: [endpoint + '/report', reportQuery.toString()],
    queryFn: ({ signal }) => request<ReportResult>(endpoint + '/report?' + reportQuery, { signal }),
    enabled: isReport,
  })
  const { data: classificationPages, isError: classificationError, refetch: refetchClassifications, hasNextPage, fetchNextPage } = usePage<ClassificationOption>(request, base + '/customer-settings/classifications')
  const classifications = classificationPages?.pages.flatMap((page) => page.items) ?? []

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const result = new URLSearchParams(search)
    for (const key of filterKeys) {
      const value = String(form.get(key) ?? '').trim()
      if (value) result.set(key, value)
      else result.delete(key)
    }
    setSearch(result)
  }

  function openReport(next?: Panel) {
    const params = new URLSearchParams(query)
    if (next) {
      params.set('view', 'report')
      params.set('dimension', next)
    }
    setSearch(params)
  }

  function savePanels(value: Panel[]) {
    setShown(value)
    try { localStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* Apply for the current session. */ }
  }

  async function exportReport(format: 'csv' | 'xlsx') {
    setDownload(format)
    setDownloadError(false)
    try {
      const params = new URLSearchParams(reportQuery)
      params.set('format', format)
      if (report.data) {
        params.set('from', report.data.range.from)
        params.set('to', report.data.range.to)
      }
      const data = await request<Blob>(endpoint + '/export?' + params, { responseType: 'blob' })
      const url = URL.createObjectURL(data)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `bao-cao-${dimension}.${format}`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setDownloadError(true)
    } finally {
      setDownload('')
    }
  }

  const data = dashboard.data
  const summary = data ? [
    ['Tổng khách hàng', data.total], ['Mới trong kỳ', data.added], ['Đang hoạt động', data.active],
    ['Tiềm năng', data.leads], ['Có người phụ trách', data.assigned],
  ] as const : []
  const available = orderedPanels.filter((panel) => panel !== 'staff' || canManage)
  const shownPanels = shown.filter((panel) => available.includes(panel))

  return <div className="analytics">
    <Link className="hub-back" to={base}><ArrowLeft aria-hidden="true" size={17} /> {workspace.name}</Link>
    <div className="crm-page-heading">
      <SectionHeading title={isReport ? 'Báo cáo khách hàng' : 'Phân tích khách hàng'}
        description={isReport ? undefined : 'Số liệu từ hồ sơ khách hàng trong workspace.'} />
      <div className="crm-inline-actions">
        {isReport ? <Button variant="outline" onClick={() => openReport()}>Về tổng quan</Button> : <>
          <Button variant="outline" onClick={() => setCustomize(!customize)} aria-expanded={customize}>
            <SlidersHorizontal aria-hidden="true" /> Tùy chỉnh
          </Button>
          <Button className="crm-primary" onClick={() => openReport('growth')}>Mở báo cáo</Button>
        </>}
      </div>
    </div>
    <form className="analytics-panel analytics-filter" key={query.toString()} onSubmit={applyFilters}>
      <div className="analytics-filter-fields">
        <label className="crm-field"><span>Từ ngày</span><Input name="from" type="date" defaultValue={query.get('from') ?? ''} /></label>
        <label className="crm-field"><span>Đến ngày</span><Input name="to" type="date" defaultValue={query.get('to') ?? ''} /></label>
        <label className="crm-field"><span>Gom theo</span><select name="period" defaultValue={query.get('period') ?? 'day'}>
          <option value="day">Ngày</option><option value="week">Tuần</option><option value="month">Tháng</option>
        </select></label>
        <label className="crm-field"><span>Trạng thái</span><select name="status" defaultValue={query.get('status') ?? ''}>
          <option value="">Tất cả</option>{Object.entries(customerStatuses).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label className="crm-field"><span>Loại khách hàng</span><select name="type" defaultValue={query.get('type') ?? ''}>
          <option value="">Tất cả</option>{Object.entries(customerTypes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label className="crm-field"><span>Tỉnh/thành</span><Input name="province" maxLength={100} defaultValue={query.get('province') ?? ''} /></label>
        {(['SOURCE', 'GROUP'] as const).map((kind) => {
          const field = kind === 'SOURCE' ? 'sourceId' : 'groupId'
          const active = query.get(field) ?? ''
          const matching = classifications.filter((item) => item.kind === kind)
          return <label key={kind} className="crm-field"><span>{kind === 'SOURCE' ? 'Nguồn' : 'Nhóm'}</span>
            <select name={field} defaultValue={active}>
              <option value="">Tất cả</option>
              {active && !matching.some(({ id }) => id === active) && <option value={active} key={active}>Lựa chọn từ đường dẫn</option>}
              {matching.map(({ id, name, archivedAt }) => <option value={id} key={id}>
                {name}{archivedAt ? ' (lưu trữ)' : ''}
              </option>)}
            </select></label>
        })}
      </div>
      <div className="crm-inline-actions mt-3">
        <Button className="crm-primary" type="submit">Áp dụng bộ lọc</Button>
        <Button variant="ghost" type="button" onClick={() => setSearch(isReport ? { view: 'report', dimension } : {})}>Đặt lại</Button>
        {hasNextPage && <Button variant="ghost" type="button" onClick={() => void fetchNextPage()}>Tải thêm nguồn và nhóm</Button>}
        <span className="analytics-muted">Mặc định 30 ngày, theo giờ Việt Nam.</span>
      </div>
      {classificationError && <Problem text="Không thể tải danh sách nguồn và nhóm." retry={() => void refetchClassifications()} />}
    </form>

    {!isReport && customize && <Section title="Các mục trên dashboard">
      <div className="analytics-preferences">
        {available.map((panel) => <label key={panel}><input type="checkbox" checked={shown.includes(panel)}
          onChange={(event) => savePanels(event.target.checked ? [...shown, panel] : shown.filter((item) => item !== panel))} /> {panels[panel]}</label>)}
      </div>
      <Button variant="outline" onClick={() => savePanels(orderedPanels)}>Khôi phục mặc định</Button>
    </Section>}

    {!isReport && dashboard.isPending && <Loading text="Đang tổng hợp chỉ số…" />}
    {!isReport && dashboard.isError && <Problem text={dashboard.error instanceof ApiError && dashboard.error.status === 400
      ? 'Hãy kiểm tra ngày bắt đầu, ngày kết thúc và giới hạn 366 ngày.' : 'Không thể tải phân tích khách hàng.'}
      retry={() => void dashboard.refetch()} />}
    {!isReport && data && <>
      <dl className="analytics-metrics">
        {summary.map(([label, value]) => <div className="analytics-panel" key={label}>
          <dt>{label}</dt><dd>{countFormat.format(value)}</dd>
        </div>)}
      </dl>
      <p className="analytics-muted">Khách hàng mới từ {dateLabel(data.range.from)} đến {dateLabel(data.range.to)}. Các số tổng quan còn lại phản ánh hồ sơ hiện có.</p>
      <div className="analytics-grid">
        {shownPanels.map((panel) => panel === 'growth' ? <GrowthPanel key={panel} data={data.growth} onReport={() => openReport(panel)} />
          : panel === 'staff' ? <Section key={panel} title={panels.staff} className="analytics-wide"
            description="Tương tác tính theo người ghi. Việc hoàn tất trong kỳ tính theo người đang được giao.">
            <ReportTable key={query.toString()} report={{
              headers: ['Nhân viên', 'Đang phụ trách', 'Tương tác', 'Việc hoàn tất'],
              rows: (data.staff ?? []).map(({ name, assigned, interactions, completed }) => [name, assigned, interactions, completed]),
            }} />
            <Button variant="ghost" className="analytics-report-link" onClick={() => openReport(panel)}>Xem báo cáo</Button>
          </Section> : <DistributionPanel key={panel} name={panels[panel]} data={data[panel]} onReport={() => openReport(panel)} />)}
      </div>
    </>}

    {isReport && <Section title="Tùy chọn báo cáo">
      <div className="crm-inline-actions">
        <label className="crm-field"><span>Phân tích theo</span><select value={dimension} onChange={(event) => {
          if (validPanel(event.target.value)) openReport(event.target.value)
        }}>
          {available.map((key) => <option value={key} key={key}>{panels[key]}</option>)}
        </select></label>
        {canManage && (['csv', 'xlsx'] as const).map((format) => <Button variant="outline" key={format} disabled={!!download || !report.data}
          onClick={() => void exportReport(format)}><Download aria-hidden="true" /> {download === format ? 'Đang xuất…' : `Xuất ${format.toUpperCase()}`}</Button>)}
      </div>
      {downloadError && <Problem text="Không thể xuất báo cáo. Hãy thử lại." />}
      {report.isPending && <Loading text="Đang tạo báo cáo…" />}
      {report.isError && <Problem text={report.error instanceof ApiError && report.error.status === 400
        ? 'Hãy kiểm tra khoảng ngày và giới hạn 366 ngày.' : 'Không thể tạo báo cáo.'}
        retry={() => void report.refetch()} />}
      {report.data && <>
        <p className="analytics-muted mt-3">Từ {dateLabel(report.data.range.from)} đến {dateLabel(report.data.range.to)}.</p>
        <ReportTable key={reportQuery.toString()} report={report.data} />
      </>}
    </Section>}
  </div>
}

export function AnalyticsRoute({ request, userId }: { request: SessionRequest; userId: string }) {
  const { workspaceId = '' } = useParams()
  const workspace = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: ({ signal }) => request<Workspace>(`/workspaces/${encodeURIComponent(workspaceId)}`, { signal }),
  })
  if (workspace.isPending) return <Loading text="Đang mở không gian làm việc…" />
  if (workspace.isError) return <Problem text="Không thể mở phân tích của không gian làm việc." retry={() => void workspace.refetch()} />
  return <AnalyticsPage key={workspace.data.id} workspace={workspace.data} userId={userId} request={request} />
}
