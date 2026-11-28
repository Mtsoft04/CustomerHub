export const customerTypes = {
  COMPANY: 'Doanh nghiệp',
  INDIVIDUAL: 'Cá nhân',
} as const

export const customerStatuses = {
  LEAD: 'Tiềm năng',
  ACTIVE: 'Đang hoạt động',
  INACTIVE: 'Ngừng hoạt động',
  ARCHIVED: 'Đã lưu trữ',
} as const

export const companyFieldLabels = {
  legalName: 'Tên pháp lý', tradingName: 'Tên giao dịch', registrationNumber: 'Số đăng ký',
  industry: 'Ngành', companySize: 'Quy mô', billingAddress: 'Địa chỉ lập hóa đơn',
  country: 'Quốc gia', province: 'Tỉnh hoặc thành phố', district: 'Quận hoặc huyện', postalCode: 'Mã bưu chính',
} as const
export type CompanyField = keyof typeof companyFieldLabels

export interface Customer extends Partial<Record<CompanyField, string | null>> {
  id: string
  code: string
  name: string
  type: keyof typeof customerTypes
  status: keyof typeof customerStatuses
  email: string | null
  phone: string | null
  taxCode: string | null
  website: string | null
  address: string | null
  description: string | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
  version: number
}

export interface Contact {
  id: string
  fullName: string
  email: string | null
  phone: string | null
  position: string | null
  isPrimary: boolean
  department?: string | null
  secondaryPhone?: string | null
  notes?: string | null
}


export const segmentLabels = {
  NEW: 'Khách hàng mới',
  ENGAGED: 'Có tương tác gần đây',
  NEEDS_FOLLOW_UP: 'Cần chăm sóc',
  UNASSIGNED: 'Chưa phân công',
} as const
