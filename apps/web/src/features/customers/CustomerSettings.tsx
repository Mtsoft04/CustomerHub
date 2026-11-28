import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, Pencil, Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { SessionRequest } from '../session/api'
import { Loading, MoreButton, Problem, usePage } from '../workspaces/PortalUi'
import { RecordEditor } from './CustomerDialogs'

export const classificationLabels = { GROUP: 'Nhóm', SOURCE: 'Nguồn', TAG: 'Thẻ' } as const
const fieldLabels = {
  TEXT: 'Văn bản ngắn', LONG_TEXT: 'Văn bản dài', NUMBER: 'Số', DATE: 'Ngày', BOOLEAN: 'Có hoặc không',
  SINGLE_SELECT: 'Chọn một', MULTI_SELECT: 'Chọn nhiều', EMAIL: 'Email', PHONE: 'Điện thoại', URL: 'Website',
} as const

export interface Classification {
  id: string
  kind: keyof typeof classificationLabels
  key: string
  name: string
  description: string | null
  color: string | null
  archivedAt: string | null
}
export interface Owner { id: string; user: { displayName: string } }
export interface Definition {
  id: string
  key: string
  name: string
  description: string | null
  type: keyof typeof fieldLabels
  required: boolean
  options: string[]
  defaultValue: FieldValue
  validation?: { min?: number; max?: number; maxLength?: number } | null
  displayOrder: number
  archivedAt: string | null
}
type FieldValue = string | number | boolean | string[] | null
interface CustomerClassification { owner: Owner | null; items: Classification[] }

const optional = (data: FormData, name: string) => String(data.get(name) ?? '').trim() || null
function numeric(data: FormData, field: string) {
  const value = optional(data, field)
  return value === null ? undefined : Number(value)
}

function choicesLabel(record: Classification) {
  return record.archivedAt ? record.name + ' (đã lưu trữ)' : record.name
}

export function AssignmentEditor({ request, workspaceId, current, close, save }: {
  request: SessionRequest
  workspaceId: string
  current?: CustomerClassification
  close: () => void
  save: (data: { ownerMembershipId: string | null; classificationIds: string[] }) => Promise<void>
}) {
  const prefix = `/workspaces/${workspaceId}/customer-settings`
  const classification = usePage<Classification>(request, prefix + '/classifications')
  const members = usePage<Owner>(request, prefix + '/owners')
  const selected = current?.items.map(({ id }) => id) ?? []
  const records = classification.data?.pages.flatMap((page) => page.items) ?? []
  const owners = members.data?.pages.flatMap((page) => page.items) ?? []
  const available = records.filter((record) => !record.archivedAt || selected.includes(record.id))
  const options = [...available, ...(current?.items.filter((entry) => !available.some(({ id }) => id === entry.id)) ?? [])]

  return <RecordEditor title="Phân loại và phân công"
    description={current ? 'Chọn nhóm, nguồn, thẻ và người phụ trách.' : 'Áp dụng cùng phân loại và người phụ trách cho toàn bộ hồ sơ đã chọn.'}
    close={close} save={async (data) => {
      if (!classification.isSuccess || !members.isSuccess) throw new Error('Settings unavailable')
      await save({
        classificationIds: [...data.getAll('GROUP'), ...data.getAll('TAG'), ...data.getAll('SOURCE')].map(String).filter(Boolean),
        ownerMembershipId: optional(data, 'owner'),
      })
    }}>
    {classification.isPending || members.isPending ? <Loading text="Đang tải lựa chọn…" /> : null}
    {(classification.isError || members.isError) && <Problem text="Không thể tải lựa chọn."
      retry={() => { void classification.refetch(); void members.refetch() }} />}
    <label className="crm-field"><span>Người phụ trách</span>
      <select name="owner" defaultValue={current?.owner?.id ?? ''}><option value="">Chưa phân công</option>
        {current?.owner && !owners.some(({ id }) => id === current.owner?.id) &&
          <option value={current.owner.id}>{current.owner.user.displayName}</option>}
        {owners.map((owner) => <option value={owner.id} key={owner.id}>{owner.user.displayName}</option>)}
      </select>
    </label>
    <label className="crm-field"><span>Nguồn</span>
      <select name="SOURCE" defaultValue={current?.items.find(({ kind }) => kind === 'SOURCE')?.id ?? ''}>
        <option value="">Không có nguồn</option>
        {options.filter(({ kind }) => kind === 'SOURCE').map((item) => <option value={item.id} key={item.id}>{choicesLabel(item)}</option>)}
      </select>
    </label>
    {(['GROUP', 'TAG'] as const).map((kind) => <fieldset key={kind} className="grid gap-1">
      <legend>{classificationLabels[kind]}</legend>
      {options.filter((item) => item.kind === kind).map((item) => <label className="flex items-center gap-2 py-1" key={item.id}>
        <input type="checkbox" name={kind} value={item.id} defaultChecked={selected.includes(item.id)} /> {choicesLabel(item)}
      </label>)}
    </fieldset>)}
    {classification.hasNextPage && <Button type="button" variant="outline" onClick={() => void classification.fetchNextPage()}>Tải thêm phân loại</Button>}
    {members.hasNextPage && <Button type="button" variant="outline" onClick={() => void members.fetchNextPage()}>Tải thêm thành viên</Button>}
  </RecordEditor>
}

function valueText(value: FieldValue) {
  if (value === null) return ''
  if (Array.isArray(value)) return value.join('\n')
  return String(value)
}

function typedValue(type: Definition['type'], raw: string | null): FieldValue {
  if (raw === null) return null
  if (type === 'NUMBER') return Number(raw)
  if (type === 'BOOLEAN') {
    if (raw !== 'true' && raw !== 'false') throw new Error('Invalid boolean value')
    return raw === 'true'
  }
  if (type === 'MULTI_SELECT') return raw.split('\n').map((item) => item.trim()).filter(Boolean)
  return raw
}

function FieldControl({ field, value }: { field: Definition; value: FieldValue }) {
  const selected = valueText(value)
  return <label className="crm-field"><span>{field.name}</span>
    {field.type === 'BOOLEAN' ? <select name={field.id} defaultValue={selected}>
      <option value="">Dùng mặc định</option><option value="true">Có</option><option value="false">Không</option>
    </select> : field.type === 'SINGLE_SELECT' ? <select name={field.id} defaultValue={selected}>
      <option value="">Dùng mặc định</option>{field.options.map((item) => <option key={item}>{item}</option>)}
    </select> : field.type === 'MULTI_SELECT' ? <select name={field.id} defaultValue={Array.isArray(value) ? value : []} multiple>
      {field.options.map((item) => <option key={item}>{item}</option>)}
    </select> : field.type === 'LONG_TEXT' ? <Textarea name={field.id} defaultValue={selected} maxLength={4000} /> :
      <Input name={field.id} type={({ NUMBER: 'number', DATE: 'date', EMAIL: 'email', PHONE: 'tel', URL: 'url' } as Record<string, string>)[field.type] ?? 'text'}
        defaultValue={selected} step={field.type === 'NUMBER' ? 'any' : undefined}
        min={field.validation?.min} max={field.validation?.max} maxLength={field.validation?.maxLength} />}
    {field.description && <span className="text-muted-foreground">{field.description}</span>}
  </label>
}

export function CustomerClassificationPanel({ endpoint, request, workspaceId, canAssign, canWrite }: {
  endpoint: string
  request: SessionRequest
  workspaceId: string
  canAssign: boolean
  canWrite: boolean
}) {
  const cache = useQueryClient()
  const [assigning, setAssigning] = useState(false)
  const [editingFields, setEditingFields] = useState(false)
  const classificationKey = endpoint + '/classification'
  const fieldKey = endpoint + '/custom-fields'
  const classification = useQuery({
    queryKey: [classificationKey],
    queryFn: ({ signal }) => request<CustomerClassification>(classificationKey, { signal }),
  })
  const fields = usePage<Definition>(request, `/workspaces/${workspaceId}/customer-settings/fields`)
  const values = useQuery({
    queryKey: [fieldKey], queryFn: ({ signal }) => request<{ definitionId: string; value: FieldValue }[]>(fieldKey, { signal }),
  })
  const definitions = (fields.data?.pages.flatMap((page) => page.items) ?? []).sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name))
  const active = definitions.filter((entry) => !entry.archivedAt)
  const lookup = new Map(values.data?.map((item) => [item.definitionId, item.value]))
  const customFields = active.length > 0
  const refresh = (path: string) => void cache.invalidateQueries({ queryKey: [path] })

  return <>
    <section className="crm-panel" aria-labelledby="customer-classification"><div className="crm-panel-heading">
      <h2 id="customer-classification">Phân loại</h2>
      {canAssign && classification.isSuccess && <Button variant="outline" onClick={() => setAssigning(true)}>Phân loại và phân công</Button>}
    </div>
      {classification.isPending && <Loading text="Đang tải phân loại…" />}
      {classification.isError && <Problem text="Không thể tải phân loại." retry={() => void classification.refetch()} />}
      {classification.data && <dl className="crm-information">
        <div><dt>Người phụ trách</dt><dd>{classification.data.owner?.user.displayName ?? 'Chưa phân công'}</dd></div>
        {(Object.keys(classificationLabels) as Classification['kind'][]).map((kind) => <div key={kind}>
          <dt>{classificationLabels[kind]}</dt><dd className="flex flex-wrap gap-1">
            {classification.data.items.some((item) => item.kind === kind)
              ? classification.data.items.filter((item) => item.kind === kind).map((item) =>
                <Badge variant="outline" key={item.id}><span aria-hidden="true" className="size-2 rounded-full" style={{ background: item.color ?? 'currentColor' }} />{choicesLabel(item)}</Badge>)
              : '—'}
          </dd>
        </div>)}
      </dl>}
    </section>
    <section className="crm-panel" aria-labelledby="customer-fields"><div className="crm-panel-heading">
      <h2 id="customer-fields">Trường tùy chỉnh</h2>
      {canWrite && customFields && values.isSuccess && <Button variant="outline" onClick={() => setEditingFields(true)}>Sửa giá trị</Button>}
    </div>
      {(fields.isPending || values.isPending) && <Loading text="Đang tải trường tùy chỉnh…" />}
      {(fields.isError || values.isError) && <Problem text="Không thể tải trường tùy chỉnh." retry={() => {
        void fields.refetch(); void values.refetch()
      }} />}
      {fields.isSuccess && definitions.length === 0 && <p className="hub-muted">Chưa cấu hình trường tùy chỉnh.</p>}
      <dl className="crm-information">{definitions.filter((field) => !field.archivedAt || lookup.has(field.id)).map((field) => (
        <div key={field.id}><dt>{field.name}{field.archivedAt && ' (đã lưu trữ)'}</dt>
          <dd>{valueText(lookup.get(field.id) ?? field.defaultValue).replaceAll('\n', ', ') || '—'}</dd></div>
      ))}</dl>
      {fields.hasNextPage && <MoreButton pending={fields.isFetchingNextPage} onClick={() => void fields.fetchNextPage()} />}
    </section>

    {assigning && classification.data && <AssignmentEditor request={request} workspaceId={workspaceId}
      current={classification.data} close={() => setAssigning(false)} save={async (data) => {
        await request(classificationKey, { method: 'PATCH', body: JSON.stringify(data) })
        refresh(classificationKey)
        void cache.invalidateQueries({ queryKey: [endpoint], exact: true })
        const customers = `/workspaces/${workspaceId}/customers`
        void cache.invalidateQueries({ predicate: ({ queryKey: [key] }) => typeof key === 'string'
          && (key === customers || key.startsWith(customers + '?') || key.startsWith(customers + '/trash')) })
      }} />}
    {editingFields && <RecordEditor title="Sửa trường tùy chỉnh" description="Để trống để dùng giá trị mặc định."
      close={() => setEditingFields(false)} save={async (data) => {
        const fields = active.map((field) => ({
          definitionId: field.id,
          value: field.type === 'MULTI_SELECT' ? (data.has(field.id) ? data.getAll(field.id).map(String) : null) : typedValue(field.type, optional(data, field.id)),
        }))
        await request(fieldKey, { method: 'PATCH', body: JSON.stringify({ fields }) })
        refresh(fieldKey)
      }}>
      {active.map((field) => <FieldControl key={field.id} field={field} value={lookup.get(field.id) ?? null} />)}
    </RecordEditor>}
  </>
}

export function CustomerSettings({ workspaceId, request, close }: { workspaceId: string; request: SessionRequest; close: () => void }) {
  const prefix = `/workspaces/${workspaceId}/customer-settings`
  const classification = usePage<Classification>(request, prefix + '/classifications')
  const fields = usePage<Definition>(request, prefix + '/fields')
  const [item, setItem] = useState<Classification | 'new' | null>(null)
  const [definition, setDefinition] = useState<Definition | 'new' | null>(null)
  const [fieldType, setFieldType] = useState<Definition['type']>('TEXT')
  const current = item && item !== 'new' ? item : null
  const field = definition && definition !== 'new' ? definition : null

  return <>
    <div className="crm-page-heading"><h1 className="text-2xl font-semibold">Cấu hình khách hàng</h1>
      <Button variant="outline" onClick={close}>Về danh sách</Button></div>
    <section className="crm-panel"><div className="crm-panel-heading"><h2>Nhóm, nguồn và thẻ</h2>
      <Button className="crm-primary" onClick={() => setItem('new')}><Plus aria-hidden="true" /> Thêm phân loại</Button></div>
      {classification.isPending && <Loading text="Đang tải phân loại…" />}
      {classification.isError && <Problem text="Không thể tải phân loại." retry={() => void classification.refetch()} />}
      {(classification.data?.pages.flatMap((page) => page.items) ?? []).map((record) => (
        <div key={record.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2">
          <span><Badge variant="outline">{classificationLabels[record.kind]}</Badge> {choicesLabel(record)}</span>
          <Button variant="outline" onClick={() => setItem(record)}><Pencil aria-hidden="true" /> Sửa phân loại</Button>
        </div>
      ))}
      {classification.hasNextPage && <MoreButton pending={classification.isFetchingNextPage} onClick={() => void classification.fetchNextPage()} />}
    </section>
    <section className="crm-panel"><div className="crm-panel-heading"><h2>Trường tùy chỉnh</h2>
      <Button className="crm-primary" onClick={() => { setFieldType('TEXT'); setDefinition('new') }}>
        <Plus aria-hidden="true" /> Thêm trường
      </Button></div>
      {fields.isPending && <Loading text="Đang tải trường…" />}
      {fields.isError && <Problem text="Không thể tải trường." retry={() => void fields.refetch()} />}
      {(fields.data?.pages.flatMap((page) => page.items) ?? []).map((entry) => (
        <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2">
          <span><Badge variant="outline">{fieldLabels[entry.type]}</Badge> {entry.name} {entry.archivedAt && '(đã lưu trữ)'}</span>
          <Button variant="outline" onClick={() => { setFieldType(entry.type); setDefinition(entry) }}><Pencil aria-hidden="true" /> Sửa trường</Button>
        </div>
      ))}
      {fields.hasNextPage && <MoreButton pending={fields.isFetchingNextPage} onClick={() => void fields.fetchNextPage()} />}
    </section>
    {item && <RecordEditor title={current ? 'Sửa phân loại' : 'Thêm phân loại'} description="Nhóm và thẻ có thể gán nhiều mục. Mỗi khách hàng có một nguồn."
      close={() => setItem(null)} conflict="Mã phân loại đã được sử dụng." save={async (data) => {
        await request(prefix + '/classifications' + (current ? '/' + current.id : ''), {
          method: current ? 'PATCH' : 'POST',
          body: JSON.stringify({
            ...(!current ? { kind: data.get('kind'), key: optional(data, 'key') } : {}),
            name: optional(data, 'name'), description: optional(data, 'description'), color: optional(data, 'color'),
            archived: data.has('archived'),
          }),
        })
        void classification.refetch()
      }}>
      {!current && <>
        <label className="crm-field"><span>Loại phân loại</span><select name="kind">
          {Object.entries(classificationLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="crm-field"><span>Mã phân loại</span><Input name="key" pattern="[a-z][a-z0-9_-]{0,59}" required /></label>
      </>}
      <label className="crm-field"><span>Tên</span><Input name="name" defaultValue={current?.name} maxLength={100} required /></label>
      <label className="crm-field"><span>Màu HEX</span><Input name="color" defaultValue={current?.color ?? ''} pattern="#[0-9a-fA-F]{6}" placeholder="#204a36" /></label>
      <label className="crm-field crm-field-wide"><span>Mô tả</span><Textarea name="description" defaultValue={current?.description ?? ''} maxLength={400} /></label>
      <label className="crm-check crm-field-wide"><input name="archived" type="checkbox" defaultChecked={!!current?.archivedAt} /><Archive size={16} aria-hidden="true" /> Lưu trữ</label>
    </RecordEditor>}
    {definition && <RecordEditor title={field ? 'Sửa trường tùy chỉnh' : 'Thêm trường tùy chỉnh'}
      description="Mỗi lựa chọn một dòng. Trường bắt buộc phải có giá trị mặc định."
      close={() => setDefinition(null)} conflict="Mã bị trùng hoặc giá trị hiện có không phù hợp với cấu hình mới."
      save={async (data) => {
        await request(prefix + '/fields' + (field ? '/' + field.id : ''), {
          method: field ? 'PATCH' : 'POST',
          body: JSON.stringify({
            ...(!field ? { key: optional(data, 'key'), type: fieldType } : {}),
            name: optional(data, 'name'), description: optional(data, 'description'),
            required: data.has('required'), archived: data.has('archived'),
            displayOrder: Number(data.get('order')),
            validation: fieldType === 'NUMBER' ? { min: numeric(data, 'min'), max: numeric(data, 'max') }
              : ['TEXT', 'LONG_TEXT'].includes(fieldType) ? { maxLength: numeric(data, 'maxLength') } : null,
            defaultValue: typedValue(fieldType, optional(data, 'default')),
            options: optional(data, 'options')?.split('\n').map((entry) => entry.trim()).filter(Boolean) ?? [],
          }),
        })
        void fields.refetch()
      }}>
      {!field && <>
        <label className="crm-field"><span>Mã trường</span><Input name="key" pattern="[a-z][a-z0-9_-]{0,59}" required /></label>
        <label className="crm-field"><span>Kiểu dữ liệu</span><select value={fieldType} onChange={(event) => setFieldType(event.target.value as Definition['type'])}>
          {Object.entries(fieldLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </>}
      <label className="crm-field"><span>Tên trường</span><Input name="name" defaultValue={field?.name} maxLength={100} required /></label>
      <label className="crm-field"><span>Thứ tự hiển thị</span><Input type="number" min={0} max={9999} name="order" defaultValue={field?.displayOrder ?? 0} /></label>
      <label className="crm-field crm-field-wide"><span>Mô tả</span><Textarea name="description" defaultValue={field?.description ?? ''} maxLength={400} /></label>
      {fieldType === 'NUMBER' && <>
        <label className="crm-field"><span>Giá trị nhỏ nhất</span><Input type="number" step="any" name="min" defaultValue={field?.validation?.min} /></label>
        <label className="crm-field"><span>Giá trị lớn nhất</span><Input type="number" step="any" name="max" defaultValue={field?.validation?.max} /></label>
      </>}
      {['TEXT', 'LONG_TEXT'].includes(fieldType) && <label className="crm-field"><span>Số ký tự tối đa</span>
        <Input type="number" step={1} min={1} max={fieldType === 'TEXT' ? 250 : 4000} name="maxLength" defaultValue={field?.validation?.maxLength} />
      </label>}
      {fieldType.includes('SELECT') && <label className="crm-field crm-field-wide"><span>Danh sách lựa chọn</span>
        <Textarea name="options" defaultValue={field?.options.join('\n')} /></label>}
      <label className="crm-field crm-field-wide"><span>Giá trị mặc định</span>
        <Textarea name="default" defaultValue={valueText(field?.defaultValue ?? null)} placeholder={fieldType === 'BOOLEAN' ? 'true hoặc false' : undefined} /></label>
      <label className="crm-check"><input name="required" type="checkbox" defaultChecked={field?.required} /> Bắt buộc</label>
      <label className="crm-check"><input name="archived" type="checkbox" defaultChecked={!!field?.archivedAt} /> Lưu trữ</label>
    </RecordEditor>}
  </>
}
