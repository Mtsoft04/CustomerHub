import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { ApiError } from '../session/api'
import { Problem } from '../workspaces/PortalUi'
import { companyFieldLabels, customerStatuses, customerTypes } from './types'
import type { CompanyField, Contact, Customer } from './types'

function mutationError(error: unknown, conflict?: string) {
  if (error instanceof ApiError) {
    if (error.status === 400 && error.fields.length) {
      const labels: Record<string, string> = {
        name: 'Tên khách hàng', code: 'Mã khách hàng', type: 'Loại', status: 'Trạng thái', email: 'Email', phone: 'Điện thoại',
        taxCode: 'Mã số thuế', fullName: 'Họ và tên', website: 'Website', subject: 'Tiêu đề', occurredAt: 'Thời điểm',
        ...companyFieldLabels,
      }
      const fields = [...new Set(error.fields.flatMap(({ field }) => labels[field] ? [labels[field]] : []))]
      if (fields.length) return 'Vui lòng kiểm tra ' + fields.join(', ') + '.'
    }
    if (error.status === 400) return 'Vui lòng kiểm tra thông tin đã nhập.'
    if (error.status === 404) return 'Bản ghi không khả dụng hoặc bạn không có quyền chỉnh sửa.'
    if (error.status === 409 && conflict) return conflict
  }
  return 'Chưa thể lưu thay đổi. Vui lòng thử lại.'
}

export function RecordEditor({ title, description, children, close, save, conflict, noValidate }: {
  title: string
  description: string
  children: ReactNode
  close: () => void
  save: (data: FormData) => Promise<void | false>
  conflict?: string
  noValidate?: boolean
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function discard() {
    if (!pending && (!dirty || window.confirm('Bỏ các thay đổi chưa lưu?'))) close()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      if (await save(data) === false) return
      close()
    } catch (error) {
      setError(mutationError(error, conflict))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) discard() }}>
      <DialogContent className="crm-dialog" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form className="crm-dialog-form" onSubmit={submit} noValidate={noValidate} onChange={() => setDirty(true)} aria-busy={pending}>
          <fieldset className="crm-fields" disabled={pending}>{children}</fieldset>
          {error && <Problem text={error} />}
          <DialogFooter className="crm-dialog-footer">
            <Button type="button" variant="outline" disabled={pending} onClick={discard}>Hủy</Button>
            <Button className="crm-primary" type="submit" disabled={pending}>
              {pending ? 'Đang lưu…' : 'Lưu thay đổi'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function Field({ label, name, value, maxLength, type = 'text', required }: {
  label: string
  name: string
  value?: string | null
  maxLength: number
  type?: string
  required?: boolean
}) {
  return (
    <label className="crm-field">
      <span>{label}{required && <span aria-hidden="true"> *</span>}</span>
      <Input name={name} type={type} defaultValue={value ?? ''} maxLength={maxLength} required={required} />
    </label>
  )
}

const companyLengths: Record<CompanyField, number> = {
  legalName: 160, tradingName: 160, registrationNumber: 80, industry: 100, companySize: 60,
  billingAddress: 300, country: 100, province: 100, district: 100, postalCode: 30,
}

function optional(data: FormData, field: string) {
  return String(data.get(field) ?? '').trim() || null
}

function useDuplicateWarning<T>(check: (data: T) => Promise<string[]>) {
  const [previous, setPrevious] = useState<{ key: string; matches: string[] }>()
  return {
    matches: previous?.matches ?? [],
    async shouldWarn(data: T) {
      const key = JSON.stringify(data)
      if (previous?.key === key) return false
      const matches = await check(data)
      setPrevious({ key, matches })
      return matches.length > 0
    },
  }
}

function DuplicateWarning({ matches }: { matches: string[] }) {
  if (!matches.length) return null
  return <div className="hub-notice crm-field-wide" role="alert">
    Có thể trùng với {matches.slice(0, 5).join(', ')}. Nếu đây là hồ sơ khác, chọn Lưu thay đổi lần nữa để tiếp tục.
  </div>
}

type EditableCustomer = Omit<Customer, 'id' | 'updatedAt' | 'createdAt' | 'deletedAt' | 'version'>

const optionalText = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`)
const companyShape = Object.fromEntries(Object.entries(companyLengths).map(([key, max]) => [key, optionalText(max).optional()])) as
  Record<CompanyField, z.ZodOptional<z.ZodString>>
const customerFormSchema = z.object({
  code: optionalText(40).min(1, 'Nhập mã khách hàng.'),
  name: optionalText(160).min(1, 'Nhập tên khách hàng.'),
  type: z.enum(['COMPANY', 'INDIVIDUAL']),
  status: z.enum(['LEAD', 'ACTIVE', 'INACTIVE', 'ARCHIVED']),
  email: optionalText(254).refine((value) => !value || z.email().safeParse(value).success, 'Nhập địa chỉ email hợp lệ.'),
  website: optionalText(2048).refine((value) => !value || /^https?:\/\//i.test(value) && z.url().safeParse(value).success, 'Nhập URL HTTP hoặc HTTPS hợp lệ.'),
  phone: optionalText(50),
  taxCode: optionalText(42),
  address: optionalText(300),
  description: optionalText(2000),
  ...companyShape,
})

type CustomerForm = z.infer<typeof customerFormSchema>

export function CustomerEditor({ customer, close, save, check }: {
  customer?: Customer
  close: () => void
  save: (data: EditableCustomer) => Promise<void>
  check: (data: EditableCustomer) => Promise<string[]>
}) {
  const companyFields = Object.keys(companyFieldLabels) as CompanyField[]
  const { register, control, handleSubmit, formState: { errors } } = useForm<CustomerForm>({
    resolver: zodResolver(customerFormSchema), shouldFocusError: false,
    defaultValues: {
      name: customer?.name ?? '', code: customer?.code ?? '', type: customer?.type ?? 'COMPANY', status: customer?.status ?? 'LEAD',
      email: customer?.email ?? '', phone: customer?.phone ?? '', taxCode: customer?.taxCode ?? '', website: customer?.website ?? '',
      address: customer?.address ?? '', description: customer?.description ?? '',
      ...Object.fromEntries(companyFields.map((field) => [field, customer?.[field] ?? ''])),
    },
  })
  const type = useWatch({ control, name: 'type' })
  const warning = useDuplicateWarning(check)

  function input(name: keyof CustomerForm, label: string, maxLength: number, type = 'text', required = false) {
    const message = errors[name]?.message
    return <label className="crm-field" key={name}>
      <span>{label}{required && <span aria-hidden="true"> *</span>}</span>
      <Input {...register(name)} type={type} maxLength={maxLength} required={required}
        aria-invalid={Boolean(message)} aria-describedby={message ? `customer-error-${name}` : undefined} />
      {message && <span className="text-destructive" id={`customer-error-${name}`}>{message}</span>}
    </label>
  }

  return (
    <RecordEditor title={customer ? 'Chỉnh sửa khách hàng' : 'Thêm khách hàng'}
      description="Mã khách hàng dùng để nhận diện hồ sơ trong không gian làm việc này."
      close={close} noValidate conflict="Mã khách hàng đã tồn tại hoặc hồ sơ đã được chỉnh sửa ở phiên khác. Kiểm tra mã hoặc tải lại hồ sơ."
      save={async () => {
        let saved = false
        await handleSubmit(async (data) => {
          const values: EditableCustomer = {
            name: data.name, code: data.code, type: data.type, status: data.status,
            email: data.email || null, phone: data.phone || null, taxCode: data.taxCode || null, website: data.website || null,
            address: data.address || null, description: data.description || null,
            ...(data.type === 'COMPANY' ? Object.fromEntries(companyFields.map((field) => [field, data[field] || null])) : {}),
          }
          if (await warning.shouldWarn(values)) return
          await save(values)
          saved = true
        })()
        if (!saved) return false
      }}>
      <DuplicateWarning matches={warning.matches} />
      {input('name', 'Tên khách hàng', 160, 'text', true)}
      {input('code', 'Mã khách hàng', 40, 'text', true)}
      <label className="crm-field"><span>Loại khách hàng</span>
        <select {...register('type')}>
          {Object.entries(customerTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="crm-field"><span>Trạng thái</span>
        <select {...register('status')}>
          {Object.entries(customerStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {input('email', 'Email', 254, 'email')}
      {input('phone', 'Điện thoại', 50, 'tel')}
      {input('taxCode', 'Mã số thuế', 42)}
      {input('website', 'Website', 2048, 'url')}
      <label className="crm-field crm-field-wide"><span>Địa chỉ</span>
        <Input {...register('address')} maxLength={300} />
      </label>
      {type === 'COMPANY' && companyFields.map((field) => input(field, companyFieldLabels[field], companyLengths[field]))}
      <label className="crm-field crm-field-wide"><span>Ghi chú</span>
        <Textarea {...register('description')} maxLength={2000} rows={3} />
      </label>
    </RecordEditor>
  )
}

export function ContactEditor({ contact, close, save, check }: {
  contact?: Contact
  close: () => void
  save: (data: Omit<Contact, 'id'>) => Promise<void>
  check: (data: Omit<Contact, 'id'>) => Promise<string[]>
}) {
  const warning = useDuplicateWarning(check)
  return (
    <RecordEditor title={contact ? 'Chỉnh sửa liên hệ' : 'Thêm liên hệ'} description="Lưu thông tin người phụ trách của khách hàng."
      close={close} conflict="Khách hàng đã có liên hệ chính. Hãy bỏ đánh dấu ở liên hệ hiện tại trước."
      save={async (data) => {
        const values: Omit<Contact, 'id'> = {
          fullName: String(data.get('fullName') ?? '').trim(),
          email: optional(data, 'email'),
          phone: optional(data, 'phone'),
          position: optional(data, 'position'),
          isPrimary: data.has('isPrimary'),
          department: optional(data, 'department'),
          secondaryPhone: optional(data, 'secondaryPhone'),
          notes: optional(data, 'notes'),
        }
        if (await warning.shouldWarn(values)) return false
        await save(values)
      }}>
      <DuplicateWarning matches={warning.matches} />
      <Field label="Họ và tên" name="fullName" value={contact?.fullName} maxLength={160} required />
      <Field label="Chức vụ" name="position" value={contact?.position} maxLength={100} />
      <Field label="Email" name="email" value={contact?.email} type="email" maxLength={254} />
      <Field label="Điện thoại" name="phone" value={contact?.phone} type="tel" maxLength={50} />
      <Field label="Phòng ban" name="department" value={contact?.department} maxLength={100} />
      <Field label="Điện thoại phụ" name="secondaryPhone" value={contact?.secondaryPhone} type="tel" maxLength={50} />
      <label className="crm-field crm-field-wide"><span>Ghi chú liên hệ</span>
        <Textarea name="notes" defaultValue={contact?.notes ?? ''} maxLength={2000} rows={3} />
      </label>
      <label className="crm-check crm-field-wide">
        <input name="isPrimary" type="checkbox" defaultChecked={contact?.isPrimary} />
        Đặt làm liên hệ chính
      </label>
    </RecordEditor>
  )
}

export function ArchiveDialog({ title, description, close, archive, confirmLabel }: {
  title: string
  description: string
  close: () => void
  archive: () => Promise<void>
  confirmLabel?: string
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function confirm() {
    setPending(true)
    setError('')
    try {
      await archive()
      close()
    } catch (error) {
      setError(mutationError(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <AlertDialog open onOpenChange={(open) => { if (!open && !pending) close() }}>
      <AlertDialogContent className="crm-confirm">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <Problem text={error} />}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Hủy</AlertDialogCancel>
          <AlertDialogAction variant={confirmLabel ? "default" : "destructive"} disabled={pending} onClick={() => void confirm()}>
            {pending ? 'Đang xử lý…' : confirmLabel ?? 'Xóa khỏi danh sách'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
