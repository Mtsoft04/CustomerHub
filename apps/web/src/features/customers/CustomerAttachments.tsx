import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Download, FileUp, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError } from '../session/api'
import type { SessionRequest } from '../session/api'
import { Loading, MoreButton, Problem, usePage } from '../workspaces/PortalUi'
import type { Role } from '../workspaces/types'
import { ArchiveDialog } from './CustomerDialogs'

interface Attachment {
  id: string
  originalName: string
  mimeType: string
  sizeBytes: number
  createdAt: string
  uploader: { displayName: string }
}
interface AttachmentPage { items: Attachment[]; nextCursor: string | null; maxBytes: number }

export function CustomerAttachments({ request, endpoint, role }: { request: SessionRequest; endpoint: string; role: Role }) {
  const [progress, setProgress] = useState<number | null>(null)
  const [downloading, setDownloading] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [archive, setArchive] = useState<Attachment | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const cache = useQueryClient()
  const list = usePage<Attachment, AttachmentPage>(request, endpoint)
  const records = list.data?.pages.flatMap((page) => page.items) ?? []
  const maxBytes = list.data?.pages[0]?.maxBytes
  const maxMb = maxBytes !== undefined ? (maxBytes / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) : null
  const refresh = () => void cache.invalidateQueries({ queryKey: [endpoint] })

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (progress !== null) return
    const file = input.current?.files?.[0]
    if (!file) return
    setError('')
    setNotice('')
    if (maxBytes !== undefined && file.size > maxBytes) {
      setError('Tệp vượt giới hạn dung lượng.')
      return
    }
    setProgress(0)
    try {
      const body = new FormData()
      body.set('file', file)
      await request(endpoint, { method: 'POST', body, onUploadProgress: setProgress })
      if (input.current) input.current.value = ''
      refresh()
      setNotice('Đã tải tệp lên.')
    } catch (error) {
      setError(error instanceof ApiError && [400, 413].includes(error.status)
        ? 'Tệp vượt giới hạn hoặc nội dung tệp không khớp định dạng cho phép.'
        : 'Không thể tải tệp lên. Vui lòng thử lại.')
    } finally {
      setProgress(null)
    }
  }

  async function download(file: Attachment) {
    setDownloading(file.id)
    setError('')
    try {
      const blob = await request<Blob>(`${endpoint}/${file.id}/download`, { responseType: 'blob' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.originalName
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setError('Không thể tải xuống tệp này.')
    } finally {
      setDownloading('')
    }
  }

  return <section className="crm-panel" aria-labelledby="customer-attachments">
    <div className="crm-panel-heading"><h2 id="customer-attachments">Tệp đính kèm</h2></div>
    {role !== 'VIEWER' && <form className="crm-filters" onSubmit={(event) => void submit(event)}>
      <label className="crm-field"><span>Chọn tệp</span>
        <Input ref={input} name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" disabled={progress !== null} required />
        <span className="text-muted-foreground">PDF, PNG, JPEG hoặc WebP{maxMb !== null && ` · tối đa ${maxMb} MB`}</span>
      </label>
      <Button className="crm-primary" type="submit" disabled={progress !== null}><FileUp aria-hidden="true" /> Tải tệp lên</Button>
      {progress !== null && <label className="crm-field">Đang tải {progress}% <progress max={100} value={progress} /></label>}
    </form>}
    {notice && <p role="status" className="hub-notice">{notice}</p>}
    {error && <Problem text={error} />}
    {list.isPending && <Loading text="Đang tải danh sách tệp…" />}
    {list.isError && <Problem text="Không thể tải danh sách tệp." retry={() => void list.refetch()} />}
    {list.isSuccess && records.length === 0 && <p className="hub-muted">Chưa có tệp đính kèm.</p>}
    <ul>{records.map((file) => <li key={file.id} className="grid gap-2 border-b border-border py-3 last:border-0">
      <strong className="[overflow-wrap:anywhere]">{file.originalName}</strong>
      <p className="text-muted-foreground">
        {new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(file.sizeBytes / 1024)} KB · {file.uploader.displayName}
      </p>
      <div className="crm-inline-actions">
        <Button variant="outline" disabled={downloading === file.id} onClick={() => void download(file)}><Download aria-hidden="true" /> Tải xuống</Button>
        {['ADMIN', 'OWNER'].includes(role) && <Button variant="destructive" onClick={() => setArchive(file)}>
          <Trash2 aria-hidden="true" /> Xóa tệp
        </Button>}
      </div>
    </li>)}</ul>
    {list.hasNextPage && !list.isFetchNextPageError &&
      <MoreButton pending={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />}
    {archive && <ArchiveDialog title="Xóa tệp đính kèm?" description="Tệp sẽ được ẩn khỏi hồ sơ khách hàng."
      close={() => setArchive(null)} archive={async () => {
        await request<void>(`${endpoint}/${archive.id}`, { method: 'DELETE' })
        refresh()
      }} />}
  </section>
}
