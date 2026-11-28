import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ApiError, type SessionRequest } from '../session/api'
import { Loading, Problem, usePage } from '../workspaces/PortalUi'
import type { Definition } from './CustomerSettings'
import { companyFieldLabels, customerStatuses, customerTypes, type Customer } from './types'

const fields = {
  code: 'Mã khách hàng', name: 'Tên khách hàng', type: 'Loại khách hàng', status: 'Trạng thái',
  email: 'Email', phone: 'Điện thoại', taxCode: 'Mã số thuế', website: 'Website', address: 'Địa chỉ',
  description: 'Mô tả', ...companyFieldLabels,
}
const required = ['code', 'name', 'type']
type Format = 'csv' | 'xlsx'
type Strategy = 'CREATE_ONLY' | 'SKIP_DUPLICATES' | 'UPDATE_MATCHED'
type JobSummary = { id: string; fileName: string; rowCount: number; status: 'UPLOADED' | 'VALIDATED' | 'COMPLETED' }
type Report = { valid: number; invalid: number; matching: number; errors: { row: number; issues: string[] }[]; created?: number; updated?: number; skipped?: number }
type Job = JobSummary & { headers: string[]; previewRows: string[][]; mapping?: Record<string, string>; report?: Report }

function send(body: unknown) {
  return { method: 'POST', body: JSON.stringify(body) }
}

function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function useOperation() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(operation: () => Promise<void>, message: string) {
    setBusy(true)
    setError('')
    try {
      await operation()
    } catch (error) {
      setError(error instanceof ApiError && error.status === 409
        ? 'Dữ liệu đã thay đổi hoặc có bản ghi trùng. Hãy kiểm tra lại trước khi tiếp tục.'
        : message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

function DataDialog({ title, description, close, busy, error, children }: {
  title: string; description: string; close: () => void; busy: boolean; error: string; children: ReactNode
}) {
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) close() }}>
    <DialogContent className="crm-dialog sm:max-w-3xl" showCloseButton={false}>
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
      <div className="grid gap-3 overflow-y-auto" aria-busy={busy}>{children}{error && <Problem text={error} />}</div>
      <DialogFooter><Button variant="outline" onClick={close} disabled={busy}>Đóng</Button></DialogFooter>
    </DialogContent>
  </Dialog>
}

const jobStatus = { UPLOADED: 'Chờ kiểm tra', VALIDATED: 'Đã kiểm tra', COMPLETED: 'Hoàn tất' }

function issueLabel(issue: string) {
  if (issue.startsWith('invalid:')) {
    const field = issue.slice('invalid:'.length) as keyof typeof fields
    return `${fields[field] ?? field} không hợp lệ`
  }
  if (issue === 'ambiguous_existing_match') return 'Khớp nhiều khách hàng'
  if (issue === 'duplicate_code_in_file') return 'Trùng mã trong tệp'
  if (issue === 'duplicate_identity_in_file') return 'Trùng thông tin định danh trong tệp'
  return issue
}

export function CustomerImport({ endpoint, request, close, refresh }: {
  endpoint: string; request: SessionRequest; close: () => void; refresh: () => void
}) {
  const history = usePage<JobSummary>(request, endpoint + '/imports')
  const definitions = usePage<Definition>(request, endpoint.replace(/customer-data$/, 'customer-settings/fields'))
  const customFields = definitions.data?.pages.flatMap((page) => page.items).filter((field) => !field.archivedAt) ?? []
  const mappingFields = { ...fields, ...Object.fromEntries(customFields.map((field) => ['custom.' + field.key, field.name])) }
  const [file, setFile] = useState<File>()
  const [progress, setProgress] = useState<number>()
  const [job, setJob] = useState<Job>()
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [report, setReport] = useState<Report>()
  const [strategy, setStrategy] = useState<Strategy>('CREATE_ONLY')
  const [confirmed, setConfirmed] = useState(false)
  const { busy, error, run } = useOperation()

  function select(next: Job) {
    setJob(next)
    setReport(next.report)
    setMapping(next.mapping ?? Object.fromEntries(Object.keys(mappingFields).filter((field) => next.headers.includes(field)).map((field) => [field, field])))
    setConfirmed(false)
  }

  function upload() {
    if (!file) return
    const body = new FormData()
    body.set('file', file)
    void run(async () => {
      setProgress(0)
      try {
        select(await request<Job>(endpoint + '/imports', { method: 'POST', body, onUploadProgress: setProgress }))
        void history.refetch()
      } finally {
        setProgress(undefined)
      }
    }, 'Không thể đọc tệp. Kiểm tra định dạng CSV UTF-8 hoặc XLSX một trang tính, tối đa 10 MB.')
  }

  function validate() {
    if (!job) return
    void run(async () => {
      setReport(await request<Report>(`${endpoint}/imports/${job.id}/validate`, send({ mapping })))
      setJob({ ...job, status: 'VALIDATED' })
      void history.refetch()
    }, 'Không thể kiểm tra. Hãy kiểm tra cột mã, tên và loại khách hàng.')
  }

  function execute() {
    if (!job) return
    void run(async () => {
      setReport(await request<Report>(`${endpoint}/imports/${job.id}/execute`, send({ strategy, confirmUpdates: confirmed })))
      setJob({ ...job, status: 'COMPLETED' })
      void history.refetch()
      refresh()
    }, 'Không thể nhập dữ liệu. Hãy kiểm tra báo cáo và chọn cách xử lý phù hợp.')
  }

  return <DataDialog title="Nhập khách hàng" description="Tải tệp CSV hoặc XLSX, ghép cột rồi kiểm tra trước khi ghi dữ liệu."
    close={close} busy={busy} error={error}>
    <div className="crm-inline-actions">
      {(['csv', 'xlsx'] as const).map((format) => <Button key={format} variant="outline" disabled={busy} onClick={() => void run(async () => {
        saveFile(await request<Blob>(`${endpoint}/template?format=${format}`, { responseType: 'blob' }), `mau-khach-hang.${format}`)
      }, 'Không thể tải mẫu.')}>Tải mẫu {format.toUpperCase()}</Button>)}
    </div>
    <label className="crm-field"><span>Tệp khách hàng</span>
      <Input type="file" accept=".csv,.xlsx" disabled={busy} onChange={(event) => setFile(event.target.files?.[0])} />
    </label>
    <Button className="w-fit" disabled={!file || busy} onClick={upload}>Tạo bản xem trước</Button>
    {progress !== undefined && <label className="grid gap-1 text-sm">Tải tệp {progress}% <progress value={progress} max={100} /></label>}
    {job && <>
      <p className="text-sm" role="status">{job.fileName} · {job.rowCount} dòng · {jobStatus[job.status]}</p>
      <div className="crm-table-scroll">
        <table className="crm-table"><caption className="sr-only">Tối đa 10 dòng xem trước</caption>
          <thead><tr>{job.headers.map((header) => <th scope="col" key={header}>{header}</th>)}</tr></thead>
          <tbody>{job.previewRows.map((row, index) => <tr key={index}>{job.headers.map((header, column) => <td key={header}>{row[column]}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {job.status !== 'COMPLETED' && <details open><summary className="cursor-pointer font-medium">Ghép cột</summary>
        <fieldset className="crm-fields mt-2" disabled={busy}>{Object.entries(mappingFields).map(([field, label]) => (
          <label className="crm-field" key={field}><span>{label}{required.includes(field) ? ' *' : ''}</span>
            <select value={mapping[field] ?? ''} onChange={(event) => {
              const next = { ...mapping }
              if (event.target.value) next[field] = event.target.value
              else delete next[field]
              if (Object.keys(next).filter((key) => key.startsWith('custom.')).length > 30) return
              setMapping(next)
              setReport(undefined)
            }}>
              <option value="">Bỏ qua</option>{job.headers.map((header) => <option key={header} value={header}>{header}</option>)}
            </select>
          </label>
        ))}</fieldset>
        {definitions.hasNextPage && <Button variant="ghost" onClick={() => void definitions.fetchNextPage()}>Tải thêm trường</Button>}
        <Button variant="outline" className="mt-2" disabled={busy || !required.every((field) => mapping[field])} onClick={validate}>Kiểm tra dữ liệu</Button>
      </details>}
      {report && <section className="crm-panel" aria-label="Kết quả kiểm tra">
        <p className="text-sm" role="status">{report.valid} hợp lệ · {report.invalid} lỗi · {report.matching} có khả năng trùng</p>
        {report.created !== undefined && <p className="text-sm">{report.created} đã tạo · {report.updated} đã cập nhật · {report.skipped} đã bỏ qua</p>}
        {report.errors.length > 0 && <>
          <ul className="my-2 list-inside list-disc text-sm">{report.errors.slice(0, 10).map(({ row, issues }) => <li key={row}>Dòng {row} · {issues.map(issueLabel).join(', ')}</li>)}</ul>
          <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
            saveFile(await request<Blob>(`${endpoint}/imports/${job.id}/errors`, { responseType: 'blob' }), 'loi-nhap-khach-hang.csv')
          }, 'Không thể tải báo cáo lỗi.')}>Tải báo cáo lỗi</Button>
        </>}
      </section>}
      {report && job.status === 'VALIDATED' && <>
        <label className="crm-field"><span>Cách xử lý</span><select value={strategy} disabled={busy}
          onChange={(event) => { setStrategy(event.target.value as Strategy); setConfirmed(false) }}>
          <option value="CREATE_ONLY">Chỉ tạo khi toàn bộ tệp hợp lệ và không trùng</option>
          <option value="SKIP_DUPLICATES">Chỉ tạo dòng mới hợp lệ</option>
          <option value="UPDATE_MATCHED">Tạo mới và cập nhật bản ghi khớp duy nhất</option>
        </select></label>
        {strategy === 'UPDATE_MATCHED' && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />
          Xác nhận cập nhật thông tin trên các hồ sơ khớp
        </label>}
        <Button className="w-fit" disabled={busy || (strategy === 'UPDATE_MATCHED' && !confirmed)
          || (strategy === 'CREATE_ONLY' && (report.invalid > 0 || report.matching > 0))} onClick={execute}>Xác nhận nhập</Button>
      </>}
    </>}
    <details><summary className="cursor-pointer font-medium">Lịch sử nhập</summary>
      {history.isPending && <Loading text="Đang tải lịch sử…" />}
      {history.isError && <Problem text="Không thể tải lịch sử." retry={() => void history.refetch()} />}
      {history.isSuccess && <ul className="mt-2 grid gap-2 text-sm">
        {history.data.pages.every((page) => !page.items.length) && <li>Chưa có lần nhập nào</li>}
        {history.data.pages.flatMap((page) => page.items).map((item) => <li key={item.id}>
          <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
            select(await request<Job>(`${endpoint}/imports/${item.id}`))
          }, 'Không thể mở lần nhập này.')}>{item.fileName} · {jobStatus[item.status]}</Button>
        </li>)}
      </ul>}
      {history.hasNextPage && <Button variant="ghost" onClick={() => void history.fetchNextPage()}>Xem thêm</Button>}
    </details>
  </DataDialog>
}

export function CustomerExport({ endpoint, request, close, filters, selected, definitions }: {
  endpoint: string; request: SessionRequest; close: () => void; filters: Record<string, string>; selected: string[]; definitions: Definition[]
}) {
  const [format, setFormat] = useState<Format>('xlsx')
  const [scope, setScope] = useState(selected.length ? 'selected' : 'filtered')
  const [columns, setColumns] = useState<string[]>(Object.keys(fields))
  const [fieldIds, setFields] = useState<string[]>([])
  const { busy, error, run } = useOperation()
  function toggle(values: string[], value: string) {
    return values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value]
  }
  return <DataDialog title="Xuất khách hàng" description="Chọn phạm vi và các cột cần tải xuống." close={close} busy={busy} error={error}>
    <fieldset className="crm-fields" disabled={busy}>
      <label className="crm-field"><span>Định dạng</span><select value={format} onChange={(event) => setFormat(event.target.value as Format)}>
        <option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV (.csv)</option>
      </select></label>
      <label className="crm-field"><span>Phạm vi</span><select value={scope} onChange={(event) => setScope(event.target.value)}>
        {selected.length > 0 && <option value="selected">Đã chọn ({selected.length})</option>}
        <option value="filtered">Theo bộ lọc hiện tại</option><option value="all">Tất cả khách hàng đang dùng</option>
      </select></label>
    </fieldset>
    <details><summary className="cursor-pointer font-medium">Cột xuất</summary>
      <fieldset className="crm-fields mt-2" disabled={busy}>
        {Object.entries(fields).map(([field, label]) => <label className="flex items-center gap-2 text-sm" key={field}>
          <input type="checkbox" checked={columns.includes(field)} onChange={() => setColumns(toggle(columns, field))} />{label}
        </label>)}
        {definitions.filter(({ archivedAt }) => !archivedAt).map(({ id, name }) => <label className="flex items-center gap-2 text-sm" key={id}>
          <input type="checkbox" checked={fieldIds.includes(id)} disabled={!fieldIds.includes(id) && fieldIds.length >= 30}
            onChange={() => setFields(toggle(fieldIds, id))} />{name}
        </label>)}
      </fieldset>
    </details>
    <Button className="w-fit" disabled={busy || !columns.length} onClick={() => void run(async () => {
      const body = { format, columns, fieldIds, ids: scope === 'selected' ? selected : undefined, filter: scope === 'filtered' ? filters : undefined }
      saveFile(await request<Blob>(endpoint + '/export', { ...send(body), responseType: 'blob' }), `khach-hang.${format}`)
    }, 'Không thể xuất dữ liệu. Hãy kiểm tra cột đã chọn hoặc thu hẹp bộ lọc nếu vượt 10.000 hồ sơ.')}>Tải xuống</Button>
  </DataDialog>
}

type View = { id: string; name: string; query: string }
export function CustomerSavedViews({ endpoint, request, query, apply }: {
  endpoint: string; request: SessionRequest; query: URLSearchParams; apply: (query: URLSearchParams) => void
}) {
  const path = endpoint + '/views'
  const cache = useQueryClient()
  const views = useQuery({ queryKey: [path], queryFn: ({ signal }) => request<View[]>(path, { signal }) })
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const { busy, error, run } = useOperation()
  const view = views.data?.find(({ id }) => id === selected)
  return <details className="crm-panel">
    <summary className="cursor-pointer font-medium">Bộ lọc đã lưu</summary>
    <fieldset className="crm-inline-actions mt-3" disabled={busy}>
      <label className="crm-field"><span>Bộ lọc</span><select value={view?.id ?? ''} onChange={(event) => setSelected(event.target.value)}>
        <option value="">Chọn bộ lọc</option>{views.data?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <Button variant="outline" disabled={!view} onClick={() => { if (view) apply(new URLSearchParams(view.query)) }}>Áp dụng</Button>
      <Button variant="ghost" disabled={!view} onClick={() => { if (view) void run(async () => {
        await request(path + '/' + view.id, { method: 'DELETE' })
        setSelected('')
        await cache.invalidateQueries({ queryKey: [path] })
      }, 'Không thể xóa bộ lọc.') }}>Xóa bộ lọc đã chọn</Button>
      <label className="crm-field"><span>Tên bộ lọc mới</span><Input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /></label>
      <Button variant="outline" disabled={!name.trim()} onClick={() => void run(async () => {
        const editable = new URLSearchParams(query)
        editable.delete('page')
        editable.delete('trash')
        const created = await request<View>(path, send({ name, query: editable.toString() }))
        setName('')
        setSelected(created.id)
        await cache.invalidateQueries({ queryKey: [path] })
      }, 'Không thể lưu bộ lọc.')}>Lưu bộ lọc hiện tại</Button>
    </fieldset>
    {views.isError && <Problem text="Không thể tải bộ lọc đã lưu." retry={() => void views.refetch()} />}
    {error && <Problem text={error} />}
  </details>
}

export type Match = { id: string; name: string; code: string; confidence: 'HIGH' | 'REVIEW'; reasons: string[] }
type Merge = { primary: Customer; source: Customer; differences: { field: keyof typeof fields; primary: string | null; source: string; useSource: boolean }[]; counts: Record<string, number>; copiesOwnerWhenUnassigned: boolean }
const countLabels: Record<string, string> = { contacts: 'liên hệ', activities: 'tương tác', notes: 'ghi chú', tasks: 'công việc', attachments: 'tệp đính kèm', classifications: 'phân loại', customFields: 'giá trị tùy chỉnh', reminders: 'lời nhắc', opportunities: 'cơ hội bán hàng', relationships: 'quan hệ khách hàng', externalIdentities: 'nguồn giao dịch liên kết' }
function mergeValue(field: keyof typeof fields, value: string | null) {
  if (field === 'type' && value) return customerTypes[value as keyof typeof customerTypes]
  if (field === 'status' && value) return customerStatuses[value as keyof typeof customerStatuses]
  return value ?? '—'
}

export function CustomerDuplicates({ endpoint, customer, request, close, canMerge, merged }: {
  endpoint: string; customer: Customer; request: SessionRequest; close: () => void; canMerge: boolean; merged: () => void
}) {
  const matches = useQuery({
    queryKey: [endpoint, 'duplicates', customer.id, customer.version],
    queryFn: ({ signal }) => request<Match[]>(endpoint + '/duplicates', { ...send({
      excludeId: customer.id, name: customer.name, legalName: customer.legalName ?? undefined, email: customer.email ?? undefined,
      phone: customer.phone ?? undefined, taxCode: customer.taxCode ?? undefined,
    }), signal }),
  })
  const [code, setCode] = useState('')
  const [preview, setPreview] = useState<Merge>()
  const [choices, setChoices] = useState<string[]>([])
  const [confirmed, setConfirmed] = useState(false)
  const { busy, error, run } = useOperation()
  function compare(sourceId: string) {
    void run(async () => {
      const result = await request<Merge>(endpoint + '/merge/preview', send({ primaryId: customer.id, sourceId }))
      setChoices(result.differences.filter((item) => item.useSource).map(({ field }) => field))
      setConfirmed(false)
      setPreview(result)
    }, 'Không thể so sánh hai khách hàng. Hãy kiểm tra hồ sơ nguồn.')
  }
  const customers = endpoint.replace(/customer-data$/, 'customers')

  return <DataDialog title="Kiểm tra hồ sơ trùng" description={`Hồ sơ đang mở là bản chính · ${customer.name} (${customer.code})`}
    close={close} busy={busy} error={error}>
    {matches.isPending && <Loading text="Đang tìm hồ sơ tương tự…" />}
    {matches.isError && <Problem text="Không thể kiểm tra hồ sơ trùng." retry={() => void matches.refetch()} />}
    {matches.isSuccess && !matches.data.length && <p className="text-sm">Chưa tìm thấy hồ sơ có thông tin khớp.</p>}
    {!!matches.data?.length && <ul className="grid gap-2">{matches.data.map((match) => <li className="crm-inline-actions text-sm" key={match.id}>
      <Link className="underline" to={`${customers}/${match.id}`}>{match.name} · {match.code}</Link>
      <span>{match.confidence === 'HIGH' ? 'Khả năng trùng cao' : 'Cần xem lại'} · {match.reasons.map((field) => fields[field as keyof typeof fields] ?? field).join(', ')}</span>
      {canMerge && <Button variant="outline" disabled={busy} onClick={() => compare(match.id)}>So sánh</Button>}
    </li>)}</ul>}
    {canMerge && <form className="crm-inline-actions" onSubmit={(event) => {
      event.preventDefault()
      void run(async () => {
        const result = await request<{ items: Customer[] }>(customers + '?page=1&pageSize=100&q=' + encodeURIComponent(code.trim()))
        const exact = result.items.find((item) => item.code.toLowerCase() === code.trim().toLowerCase() && item.id !== customer.id)
        if (!exact) throw new Error('Missing source')
        const data = await request<Merge>(endpoint + '/merge/preview', send({ primaryId: customer.id, sourceId: exact.id }))
        setPreview(data)
        setChoices(data.differences.filter((item) => item.useSource).map(({ field }) => field))
        setConfirmed(false)
      }, 'Không tìm thấy mã hồ sơ nguồn trong workspace này.')
    }}>
      <label className="crm-field"><span>Mã hồ sơ nguồn</span><Input value={code} disabled={busy} onChange={(event) => setCode(event.target.value)} maxLength={80} /></label>
      <Button variant="outline" type="submit" disabled={busy || !code.trim()}>So sánh theo mã</Button>
    </form>}
    {preview && <section className="crm-panel grid gap-3" aria-label="Xem trước gộp khách hàng">
      <p className="text-sm">Chuyển dữ liệu từ <strong>{preview.source.name} ({preview.source.code})</strong> sang <strong>{preview.primary.name} ({preview.primary.code})</strong>.</p>
      <p className="text-sm">{Object.entries(preview.counts).map(([key, count]) => `${count} ${countLabels[key]}`).join(' · ')}</p>
      {preview.copiesOwnerWhenUnassigned && <p className="text-sm">Người phụ trách còn hoạt động của hồ sơ nguồn sẽ được chuyển sang bản chính.</p>}
      {preview.differences.length > 0 && <div className="crm-table-scroll">
        <table className="crm-table"><caption className="sr-only">Khác biệt giữa hai hồ sơ</caption>
          <thead><tr><th>Trường</th><th>Bản chính</th><th>Bản nguồn</th><th>Dùng giá trị nguồn</th></tr></thead>
          <tbody>{preview.differences.map(({ field, primary, source }) => <tr key={field}>
            <th scope="row">{fields[field]}</th><td>{mergeValue(field, primary)}</td><td>{mergeValue(field, source)}</td>
            <td><input type="checkbox" aria-label={`Dùng giá trị nguồn cho ${fields[field]}`} disabled={busy}
              checked={choices.includes(field)} onChange={() => setChoices(choices.includes(field) ? choices.filter((item) => item !== field) : [...choices, field])} /></td>
          </tr>)}</tbody>
        </table>
      </div>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy}
        onChange={(event) => setConfirmed(event.target.checked)} />Tôi xác nhận lưu bản chính và lưu trữ hồ sơ nguồn</label>
      <Button className="w-fit" variant="destructive" disabled={busy || !confirmed} onClick={() => void run(async () => {
        await request(endpoint + '/merge/execute', send({
          primaryId: preview.primary.id, sourceId: preview.source.id,
          primaryVersion: preview.primary.version, sourceVersion: preview.source.version, useSourceFields: choices,
        }))
        merged()
        close()
      }, 'Không thể gộp khách hàng.')}>Xác nhận gộp</Button>
    </section>}
  </DataDialog>
}
