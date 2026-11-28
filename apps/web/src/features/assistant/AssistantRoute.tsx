import { useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowUp, Download, MessageSquare, RotateCcw } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { ApiError, type SessionRequest } from '../session/api'
import { Loading, Problem, SectionHeading } from '../workspaces/PortalUi'
import type { Workspace } from '../workspaces/types'
import './assistant.css'

type Source = 'LOCAL' | 'OPENAI' | 'LOCAL_FALLBACK'
type Customer = { id: string; name: string; code: string; status: string; province: string | null; note?: string }
type Report = { title: string; from: string; to: string; headers: string[]; rows: (string | number)[][]; totalRows: number; exportQuery?: string }
type Answer = { source: Source; tool: string | null; text: string; customers?: Customer[]; selectCustomer?: boolean; selectionQuestion?: string;
  facts?: { label: string; value: string | number }[]; followUp?: string[]; timeline?: { at: string; subject: string; kind: string }[]; report?: Report }
type Turn = { id: number; question: string; answer?: Answer; error?: string }
type Capabilities = { providerAvailable: boolean; tools: string[] }

const examples = [
  ['search_customers', 'Tìm khách hàng tiềm năng'],
  ['summarize_customer', 'Tóm tắt hồ sơ'],
  ['analyze_interactions', 'Phân tích tương tác'],
  ['suggest_followup', 'Gợi ý chăm sóc'],
  ['check_duplicates', 'Kiểm tra trùng'],
  ['create_report', 'Báo cáo tăng trưởng 30 ngày qua theo tuần'],
]
const sourceLabels: Record<Source, string> = {
  LOCAL: 'Xử lý cục bộ',
  OPENAI: 'OpenAI chọn công cụ',
  LOCAL_FALLBACK: 'Đã chuyển sang xử lý cục bộ',
}
const vnDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })

function ReportView({ report, base, request }: { report: Report; base: string; request: SessionRequest }) {
  const [status, setStatus] = useState<'idle' | 'pending' | 'failed'>('idle')
  async function download() {
    if (!report.exportQuery || status === 'pending') return
    setStatus('pending')
    try {
      const file = await request<Blob>(`${base}/analytics/export?${report.exportQuery}`, { responseType: 'blob' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(file)
      link.download = 'customerhub-bao-cao.csv'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 15_000)
      setStatus('idle')
    } catch {
      setStatus('failed')
    }
  }

  return <section className="assistant-report" aria-label="Báo cáo">
    <div className="assistant-report-heading">
      <div><h3>{report.title}</h3><p>{report.from} đến {report.to}</p></div>
      {report.exportQuery && <Button type="button" variant="outline" size="sm" onClick={() => void download()} disabled={status === 'pending'}>
        <Download aria-hidden="true" /> {status === 'pending' ? 'Đang tải…' : 'Tải CSV'}
      </Button>}
    </div>
    {status === 'failed' && <Problem text="Không thể tải báo cáo. Hãy thử lại hoặc kiểm tra quyền xuất." />}
    {report.rows.length > 0 && <div className="assistant-table" tabIndex={0} aria-label="Bảng số liệu" role="region">
      <table><thead><tr>{report.headers.map((title) => <th key={title} scope="col">{title}</th>)}</tr></thead>
        <tbody>{report.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>}
    {report.rows.length < report.totalRows && <p className="assistant-caption">Hiển thị {report.rows.length}/{report.totalRows} dòng.</p>}
  </section>
}

function AssistantAnswer({ answer, base, request, select, pending }: {
  answer: Answer; base: string; request: SessionRequest; select: (customer: Customer, command?: string) => void; pending: boolean
}) {
  return <div className="assistant-answer">
    <p className="assistant-caption">{sourceLabels[answer.source]}</p>
    <p className="assistant-reply">{answer.text}</p>
    {!!answer.facts?.length && <dl className="assistant-facts">{answer.facts.map(({ label, value }) => <div key={label}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>)}</dl>}
    {!!answer.followUp?.length && <ul className="assistant-followup">{answer.followUp.map((item) => <li key={item}>{item}</li>)}</ul>}
    {!!answer.timeline?.length && <ul className="assistant-time">{answer.timeline.map((entry, index) => <li key={index}>
      <time dateTime={entry.at}>{vnDate.format(new Date(entry.at))} · {entry.kind}</time><strong>{entry.subject}</strong>
    </li>)}</ul>}
    {!!answer.customers?.length && <ul className="assistant-customers">{answer.customers.map((customer) => <li key={customer.id}>
      <div>
        <Link to={`${base}/customers/${customer.id}`}>{customer.name}</Link>
        <p>{[customer.code, customer.status, customer.province].filter(Boolean).join(' · ')}</p>
        {customer.note && <p>{customer.note}</p>}
      </div>
      {(answer.selectCustomer || answer.tool === 'search_customers') && <Button type="button" variant="outline" size="sm" disabled={pending}
        onClick={() => select(customer, answer.selectionQuestion)}>Chọn hồ sơ</Button>}
    </li>)}</ul>}
    {answer.report && <ReportView report={answer.report} base={base} request={request} />}
  </div>
}

function askError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 400) return 'Kiểm tra nội dung câu hỏi và ngày trong báo cáo. Khoảng báo cáo tối đa là 366 ngày.'
    if (error.status === 404) return 'Công cụ hoặc hồ sơ không khả dụng với quyền của bạn trong workspace này.'
    if (error.status === 429) return 'Đã đạt giới hạn câu hỏi. Hãy đợi một lúc hoặc thử chế độ cục bộ nếu chạm giới hạn OpenAI.'
  }
  return 'Không thể hoàn thành câu hỏi. Vui lòng thử lại.'
}

function Conversation({ workspace, capabilities, request, linkedId }: {
  workspace: Workspace; capabilities: Capabilities; request: SessionRequest; linkedId?: string
}) {
  const base = `/workspaces/${workspace.id}`
  const [question, setQuestion] = useState('')
  const [useProvider, setUseProvider] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([])
  const [pending, setPending] = useState(false)
  const [selected, setSelected] = useState<{ id: string; name: string } | undefined>(
    linkedId ? { id: linkedId, name: 'Hồ sơ đang mở' } : undefined)
  const nextId = useRef(0)
  const composer = useRef<HTMLTextAreaElement>(null)
  const promptExamples = examples.filter(([tool]) => capabilities.tools.includes(tool))

  async function ask(value: string, customerId?: string, external = false) {
    const trimmed = value.trim()
    if (pending || !trimmed) return
    const id = ++nextId.current
    setQuestion('')
    setUseProvider(false)
    setPending(true)
    setTurns((previous) => [...previous.slice(-9), { id, question: trimmed }])
    try {
      const answer = await request<Answer>(base + '/assistant/ask', {
        method: 'POST', signal: AbortSignal.timeout(22_000),
        body: JSON.stringify({ question: trimmed, customerId, useProvider: external }),
      })
      setTurns((previous) => previous.map((item) => item.id === id ? { ...item, answer } : item))
    } catch (error) {
      setTurns((previous) => previous.map((item) => item.id === id ? { ...item, error: askError(error) } : item))
    } finally {
      setPending(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void ask(question, selected?.id, useProvider && capabilities.providerAvailable)
  }

  return <div className="assistant-page">
    <Link className="hub-back" to={base}><ArrowLeft aria-hidden="true" size={17} /> {workspace.name}</Link>
    <div className="assistant-heading">
      <SectionHeading title="Trợ lý AI" description="Tìm hồ sơ, phân tích tương tác và lập báo cáo từ dữ liệu workspace." />
      {turns.length > 0 && <Button variant="outline" type="button" disabled={pending} onClick={() => { setTurns([]); composer.current?.focus() }}>
        <RotateCcw aria-hidden="true" /> Cuộc trò chuyện mới
      </Button>}
    </div>
    {promptExamples.length > 0 && <section className="assistant-examples" aria-label="Câu hỏi mẫu">
      <h2>Câu hỏi mẫu</h2>
      <div>{promptExamples.map(([tool, prompt]) => <Button key={tool} type="button" variant="outline" size="sm" disabled={pending}
        onClick={() => { setQuestion(prompt); composer.current?.focus() }}>{prompt}</Button>)}</div>
    </section>}
    <section aria-label="Cuộc trò chuyện" className="assistant-chat">
      {turns.length === 0 && <p className="assistant-empty"><MessageSquare aria-hidden="true" size={18} /> Đặt câu hỏi hoặc chọn một mẫu để bắt đầu.</p>}
      {turns.map((item) => <article className="assistant-turn" key={item.id}>
        <p className="assistant-question">{item.question}</p>
        {item.answer && <AssistantAnswer answer={item.answer} base={base} request={request} pending={pending} select={(customer, command) => {
          setSelected({ id: customer.id, name: customer.name })
          if (command) void ask(command, customer.id)
          else composer.current?.focus()
        }} />}
        {!item.answer && !item.error && <Loading text="Đang kiểm tra dữ liệu…" />}
        {item.error && <Problem text={item.error} />}
      </article>)}
    </section>
    <form className="assistant-composer" onSubmit={submit}>
      {selected && <div className="assistant-context">
        <Badge variant="outline">{selected.name}</Badge>
        <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(undefined)} disabled={pending}>Bỏ chọn hồ sơ</Button>
      </div>}
      <label htmlFor="assistant-question">Câu hỏi</label>
      <Textarea id="assistant-question" ref={composer} value={question} rows={3} maxLength={600}
        placeholder="Ví dụ: Tìm khách hàng tiềm năng ở Đà Nẵng" onChange={(event) => setQuestion(event.target.value)} disabled={pending} required />
      <div className="assistant-controls">
        {capabilities.providerAvailable ? <label className="assistant-option">
          <input type="checkbox" checked={useProvider} onChange={(event) => setUseProvider(event.target.checked)} disabled={pending} />
          <span>Gửi câu hỏi này tới OpenAI để chọn công cụ</span>
        </label> : <span className="assistant-caption">Xử lý cục bộ</span>}
        <Button type="submit" disabled={pending || !question.trim()}><ArrowUp aria-hidden="true" /> Gửi câu hỏi</Button>
      </div>
      {useProvider && <p className="assistant-caption">Chỉ văn bản bạn nhập được gửi. CustomerHub truy vấn và hiển thị kết quả tại máy chủ.</p>}
    </form>
  </div>
}

export function AssistantRoute({ request }: { request: SessionRequest }) {
  const { workspaceId = '' } = useParams()
  const [params] = useSearchParams()
  const linkedId = params.get('customer') ?? undefined
  const base = `/workspaces/${workspaceId}`
  const workspace = useQuery({ queryKey: ['workspace', workspaceId], queryFn: ({ signal }) => request<Workspace>(base, { signal }) })
  const capabilities = useQuery({ queryKey: [base + '/assistant'],
    queryFn: ({ signal }) => request<Capabilities>(base + '/assistant', { signal }) })
  if (workspace.isPending || capabilities.isPending) return <Loading text="Đang mở trợ lý…" />
  if (workspace.isError || capabilities.isError) return <Problem text="Trợ lý không khả dụng trong workspace này." />
  return <Conversation key={workspaceId + (linkedId ?? '')} workspace={workspace.data} capabilities={capabilities.data} request={request} linkedId={linkedId} />
}
