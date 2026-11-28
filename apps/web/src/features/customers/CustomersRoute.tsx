import { Customer360 } from './Customer360'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ActivityTimeline } from '../activities/ActivityTimeline'
import { ApiError } from '../session/api'
import type { SessionRequest } from '../session/api'
import { Loading, MoreButton, Problem, SectionHeading, usePage } from '../workspaces/PortalUi'
import type { Workspace } from '../workspaces/types'
import { CustomerClassificationPanel } from './CustomerSettings'
import { CustomerAttachments } from './CustomerAttachments'
import { CustomerNotes, CustomerTasks } from './CustomerRecords'
import { CustomerAudit } from './CustomerAudit'
import { ArchiveDialog, ContactEditor, CustomerEditor } from './CustomerDialogs'
import { CustomerList, CustomerStatusBadge, useInvalidateCustomers } from './CustomerList'
import { companyFieldLabels, customerTypes, type CompanyField } from './types'
import type { Contact, Customer } from './types'
import { CustomerOverview } from './CustomerOverview'
import { CustomerDuplicates, type Match } from './CustomerDataTools'
import './customers.css'

function unavailable(error: unknown) {
  return error instanceof ApiError && [400, 404].includes(error.status)
}

function Contacts({ endpoint, request, canWrite, canArchive }: {
  endpoint: string
  request: SessionRequest
  canWrite: boolean
  canArchive: boolean
}) {
  const client = useQueryClient()
  const [editor, setEditor] = useState<Contact | 'new' | null>(null)
  const [archive, setArchive] = useState<Contact | null>(null)
  const [restore, setRestore] = useState<Contact | null>(null)
  const [trash, setTrash] = useState(false)
  const contacts = usePage<Contact>(request, trash ? endpoint + '/trash' : endpoint)
  const rows = contacts.data?.pages.flatMap((page) => page.items) ?? []
  const refresh = () => void client.invalidateQueries({
    predicate: ({ queryKey: [key] }) => key === endpoint || key === endpoint + '/trash' || key === endpoint.replace(/\/contacts$/, ''),
  })

  return (
    <section className="crm-panel" aria-labelledby="contacts-heading">
      <div className="crm-panel-heading">
        <h2 id="contacts-heading">Liên hệ</h2>
        <div className="crm-inline-actions">
        {canArchive && <Button variant="outline" onClick={() => setTrash(!trash)}>{trash ? 'Liên hệ đang dùng' : 'Liên hệ đã xóa'}</Button>}
        {!trash && canWrite && <Button className="crm-action" variant="outline" onClick={() => setEditor('new')}>
          <Plus aria-hidden="true" /> Thêm liên hệ
        </Button>}
        </div>
      </div>
      {contacts.isPending && <Loading text="Đang tải liên hệ…" />}
      {contacts.isError && (
        <Problem text={unavailable(contacts.error) ? 'Danh sách liên hệ không khả dụng.' : 'Không thể tải liên hệ.'}
          retry={unavailable(contacts.error) ? undefined : () => void (contacts.isFetchNextPageError ? contacts.fetchNextPage() : contacts.refetch())} />
      )}
      {contacts.isSuccess && !rows.length && <p className="hub-muted">{trash ? 'Chưa có liên hệ đã xóa.' : 'Khách hàng này chưa có liên hệ.'}</p>}
      {!unavailable(contacts.error) && rows.length > 0 && (
        <ul className="crm-contact-list">
          {rows.map((contact) => (
            <li key={contact.id}>
              <div className="crm-contact-info">
                <div><strong>{contact.fullName}</strong>{contact.isPrimary && <Badge variant="outline" className="hub-role">Liên hệ chính</Badge>}</div>
                <p>{[contact.position, contact.department, contact.email, contact.phone, contact.secondaryPhone].filter(Boolean).join(' · ')}</p>
                {contact.notes && <p className="whitespace-pre-wrap">{contact.notes}</p>}
              </div>
              {trash && <Button variant="outline" onClick={() => setRestore(contact)}>Khôi phục</Button>}
              {!trash && (canWrite || canArchive) && <div className="crm-inline-actions">
                {canWrite && <Button className="crm-icon-action" type="button" variant="ghost" size="icon"
                  aria-label={`Chỉnh sửa liên hệ ${contact.fullName}`} onClick={() => setEditor(contact)}><Pencil aria-hidden="true" /></Button>}
                {canArchive && <Button className="crm-icon-action" type="button" variant="ghost" size="icon"
                  aria-label={`Xóa liên hệ ${contact.fullName}`} onClick={() => setArchive(contact)}><Trash2 aria-hidden="true" /></Button>}
              </div>}
            </li>
          ))}
        </ul>
      )}
      {contacts.hasNextPage && !contacts.isFetchNextPageError && (
        <MoreButton pending={contacts.isFetchingNextPage} onClick={() => void contacts.fetchNextPage()} />
      )}
      {editor && <ContactEditor contact={editor === 'new' ? undefined : editor} close={() => setEditor(null)}
        check={async ({ fullName, email, phone }) => (await request<Pick<Contact, 'fullName'>[]>(endpoint + '/duplicates', {
          method: 'POST', body: JSON.stringify({ fullName, email, phone, excludeId: editor === 'new' ? undefined : editor.id }),
        })).map(({ fullName }) => fullName)} save={async (data) => {
        await request(editor === 'new' ? endpoint : `${endpoint}/${editor.id}`, {
          method: editor === 'new' ? 'POST' : 'PATCH', body: JSON.stringify(data),
        })
        refresh()
      }} />}
      {restore && <ArchiveDialog title="Khôi phục liên hệ?" description={`${restore.fullName} sẽ xuất hiện lại trong hồ sơ khách hàng.`}
        confirmLabel="Khôi phục" close={() => setRestore(null)} archive={async () => {
          await request<void>(`${endpoint}/${restore.id}/restore`, { method: 'POST' })
          refresh()
        }} />}
      {archive && <ArchiveDialog title="Xóa liên hệ?" description={`${archive.fullName} sẽ được ẩn khỏi hồ sơ khách hàng. Dữ liệu vẫn được giữ trong hệ thống.`}
        close={() => setArchive(null)} archive={async () => {
          await request<void>(`${endpoint}/${archive.id}`, { method: 'DELETE' })
          refresh()
        }} />}
    </section>
  )
}

interface CustomerProfile extends Customer {
  owner: { user: { displayName: string } } | null
  classifications: { id: string; name: string; kind: 'GROUP' | 'TAG' | 'SOURCE' }[]
  primaryContact: Pick<Contact, 'fullName' | 'email' | 'phone'> | null
}

function CustomerDetail({ workspace, customerId, request, userId }: {
  workspace: Workspace
  customerId: string
  request: SessionRequest
  userId: string
}) {
  const base = `/workspaces/${workspace.id}/customers`
  const endpoint = `${base}/${encodeURIComponent(customerId)}`
  const client = useQueryClient()
  const navigate = useNavigate()
  const invalidate = useInvalidateCustomers(base)
  const [tabs, setTabs] = useSearchParams()
  const [editing, setEditing] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)
  const [duplicates, setDuplicates] = useState(false)
  const [mergeNotice, setMergeNotice] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const detail = useQuery({
    queryKey: [endpoint],
    queryFn: ({ signal }) => request<CustomerProfile>(endpoint, { signal }),
  })
  const canWrite = workspace.role !== 'VIEWER'
  const canArchive = ['OWNER', 'ADMIN'].includes(workspace.role)
  const customer = detail.data
  const permitted = ['overview', '360', 'contacts', 'activity', 'notes', 'classification', 'tasks', 'attachments',
    ...(canArchive ? ['audit'] : []), ...(customer?.type === 'COMPANY' ? ['company'] : [])]
  const requestedTab = tabs.get('tab') ?? 'overview'
  const activeTab = permitted.includes(requestedTab) ? requestedTab : 'overview'
  const classificationNames = (kind: CustomerProfile['classifications'][number]['kind']) => customer?.classifications
    ?.filter((item) => item.kind === kind).map(({ name }) => name).join(', ')
  const primary = customer?.primaryContact
  const information = customer ? [
    ['Người phụ trách', customer.owner?.user.displayName ?? 'Chưa phân công'],
    ['Nhóm', classificationNames('GROUP')], ['Nguồn', classificationNames('SOURCE')], ['Thẻ', classificationNames('TAG')],
    ['Liên hệ chính', primary ? [primary.fullName, primary.email, primary.phone].filter(Boolean).join(' · ') : 'Chưa có'],
    ['Loại khách hàng', customerTypes[customer.type]], ['Email', customer.email],
    ['Điện thoại', customer.phone], ['Mã số thuế', customer.taxCode],
    ['Website', customer.website], ['Địa chỉ', customer.address], ['Ghi chú', customer.description],
    ['Ngày tạo', new Date(customer.createdAt).toLocaleDateString('vi-VN')],
    ['Cập nhật', new Date(customer.updatedAt).toLocaleDateString('vi-VN')],
  ] : []

  return (
    <>
      <Link className="hub-back" to={base}><ArrowLeft aria-hidden="true" size={17} /> Danh sách khách hàng</Link>
      {detail.isPending && <Loading text="Đang tải hồ sơ khách hàng…" />}
      {detail.isError && <Problem text={unavailable(detail.error) ? 'Hồ sơ khách hàng không khả dụng.' : 'Không thể tải hồ sơ khách hàng.'}
        retry={unavailable(detail.error) ? undefined : () => void detail.refetch()} />}
      {!detail.isError && customer && (
        <>
          <div className="crm-page-heading">
            <SectionHeading title={customer.name} description={customer.code} />
            <div className="crm-inline-actions">
              <Link className="crm-link-button" to={`/workspaces/${workspace.id}/assistant?customer=${customer.id}`}>Hỏi trợ lý</Link>
              <Button variant="outline" onClick={() => setDuplicates(true)}>Kiểm tra trùng</Button>
              {canWrite && <Button className="crm-action" variant="outline" onClick={() => setEditing(true)}>
                <Pencil aria-hidden="true" /> Chỉnh sửa
              </Button>}
              {canArchive && <Button className="crm-action" variant="destructive" onClick={() => setArchiving(true)}>
                <Trash2 aria-hidden="true" /> Xóa
              </Button>}
            </div>
          </div>
          {savedNotice && <p className="hub-notice" role="status">Đã lưu hồ sơ khách hàng.</p>}
          {mergeNotice && <p className="hub-notice" role="status">Đã gộp hồ sơ khách hàng.</p>}
          <section className="crm-panel" aria-labelledby="customer-information">
            <div className="crm-panel-heading"><h2 id="customer-information">Thông tin khách hàng</h2><CustomerStatusBadge status={customer.status} /></div>
            <dl className="crm-information">
              {information.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}
            </dl>
          </section>
          <Tabs className="min-w-0" value={activeTab} onValueChange={(tab) => {
            if (typeof tab === 'string') {
              setTabs({ tab }, { replace: true })
              if (tab === 'overview') void client.invalidateQueries({ queryKey: [endpoint + '/overview'] })
            }
          }}>
            <TabsList className="crm-detail-tabs w-full max-w-full shrink-0 justify-start overflow-x-auto" variant="line" aria-label="Hồ sơ khách hàng">
              <TabsTrigger value="overview">Tổng quan</TabsTrigger>
              <TabsTrigger value="360">Customer 360°</TabsTrigger>
              <TabsTrigger value="contacts">Liên hệ</TabsTrigger>
              {customer.type === 'COMPANY' && <TabsTrigger value="company">Doanh nghiệp</TabsTrigger>}
              <TabsTrigger value="activity">Lịch sử tương tác</TabsTrigger>
              <TabsTrigger value="notes">Ghi chú</TabsTrigger>
              <TabsTrigger value="classification">Phân loại</TabsTrigger>
              <TabsTrigger value="tasks">Công việc</TabsTrigger>
              <TabsTrigger value="attachments">Tệp đính kèm</TabsTrigger>
              {canArchive && <TabsTrigger value="audit">Nhật ký</TabsTrigger>}
            </TabsList>
            <TabsContent value="overview">
              <CustomerOverview path={endpoint + '/overview'} request={request} />
            </TabsContent>
            <TabsContent value="360">
              <Customer360 endpoint={endpoint} base={base} customerId={customerId} request={request} canWrite={canWrite} />
            </TabsContent>
            <TabsContent value="contacts">
              <Contacts endpoint={`${endpoint}/contacts`} request={request} canWrite={canWrite} canArchive={canArchive} />
            </TabsContent>
            {customer.type === 'COMPANY' && <TabsContent value="company">
              <section className="crm-panel" aria-labelledby="company-information">
                <header className="crm-panel-heading"><h2 id="company-information">Thông tin doanh nghiệp</h2></header>
                <dl className="crm-information">
                  {(Object.keys(companyFieldLabels) as CompanyField[]).map((field) =>
                    <div key={field}><dt>{companyFieldLabels[field]}</dt><dd>{customer[field] || '—'}</dd></div>)}
                </dl>
              </section>
            </TabsContent>}
            <TabsContent value="activity">
              <ActivityTimeline endpoint={`${endpoint}/activities`} request={request} role={workspace.role} userId={userId} />
            </TabsContent>
            <TabsContent value="classification">
              <CustomerClassificationPanel endpoint={endpoint} workspaceId={workspace.id} request={request}
                canAssign={canArchive} canWrite={canWrite} />
            </TabsContent>
            <TabsContent value="notes">
              <CustomerNotes endpoint={`${endpoint}/notes`} request={request} role={workspace.role} userId={userId} />
            </TabsContent>
            <TabsContent value="tasks">
              <CustomerTasks endpoint={`${endpoint}/tasks`} request={request} role={workspace.role} userId={userId} />
            </TabsContent>
            <TabsContent value="attachments">
              <CustomerAttachments endpoint={`${endpoint}/attachments`} request={request} role={workspace.role} />
            </TabsContent>
            {canArchive && <TabsContent value="audit">
              <CustomerAudit endpoint={`${endpoint}/audit`} request={request} />
            </TabsContent>}
          </Tabs>
          {duplicates && <CustomerDuplicates endpoint={`/workspaces/${workspace.id}/customer-data`} customer={customer}
            request={request} canMerge={canArchive} close={() => setDuplicates(false)} merged={() => {
              setMergeNotice(true)
              invalidate()
              void client.invalidateQueries({ predicate: ({ queryKey: [key] }) => typeof key === 'string' && (key === endpoint || key.startsWith(endpoint + '/')) })
            }} />}
          {editing && <CustomerEditor customer={customer} close={() => setEditing(false)}
            check={async ({ name, legalName, email, phone, taxCode }) => (await request<Match[]>(`/workspaces/${workspace.id}/customer-data/duplicates`, {
              method: 'POST', body: JSON.stringify({ name, legalName, email, phone, taxCode, excludeId: customer.id }),
            })).map(({ name, code }) => `${name} (${code})`)}
            save={async (data) => {
              const updated = await request<Customer>(endpoint, { method: 'PATCH', body: JSON.stringify({ ...data, version: customer.version }) })
              client.setQueryData([endpoint], { ...customer, ...updated })
              setSavedNotice(true)
              invalidate()
            }} />}
          {archiving && <ArchiveDialog title="Xóa khách hàng?"
            description={`${customer.name} và các liên hệ của khách hàng này sẽ được ẩn khỏi giao diện. Dữ liệu vẫn được giữ trong hệ thống.`}
            close={() => setArchiving(false)} archive={async () => {
              await request<void>(endpoint, { method: 'DELETE' })
              client.removeQueries({ queryKey: [endpoint], exact: true })
              client.removeQueries({ queryKey: [`${endpoint}/contacts`], exact: true })
              client.removeQueries({ predicate: ({ queryKey: [key] }) =>
                typeof key === 'string' && key.startsWith(endpoint + '/') })
              invalidate()
              void navigate(base, { replace: true })
            }} />}
        </>
      )}
    </>
  )
}

export function CustomersRoute({ request, userId }: { request: SessionRequest; userId: string }) {
  const { workspaceId = '', customerId } = useParams()
  const workspace = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: ({ signal }) => request<Workspace>(`/workspaces/${encodeURIComponent(workspaceId)}`, { signal }),
  })
  if (workspace.isPending) return <Loading text="Đang mở không gian làm việc…" />
  if (workspace.isError) {
    return <>
      <Link className="hub-back" to="/"><ArrowLeft aria-hidden="true" size={17} /> Tất cả không gian làm việc</Link>
      <Problem text={unavailable(workspace.error) ? 'Không gian làm việc này không khả dụng.' : 'Không thể mở không gian làm việc.'}
        retry={unavailable(workspace.error) ? undefined : () => void workspace.refetch()} />
    </>
  }
  return customerId
    ? <CustomerDetail key={customerId} workspace={workspace.data} customerId={customerId} request={request} userId={userId} />
    : <CustomerList key={workspaceId} workspace={workspace.data} request={request} userId={userId} />
}
