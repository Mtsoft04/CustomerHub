import { Injectable, NotFoundException } from '@nestjs/common'
import { isUUID } from 'class-validator'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import { AnalyticsService } from '../analytics/analytics.service.js'
import { Customer360Service } from '../customer-360/customer-360.service.js'
import { CustomerDataService, normalizeIdentity } from '../customer-data/data.service.js'
import { customerScope } from '../customers/customer-access.js'
import { daysAgo } from '../customers/customer-segments.js'
import { customerFilters } from '../customers/customers.service.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import { allows } from '../workspaces/workspace-permissions.js'
import type { AssistantPlan } from './assistant-plan.js'

const customerSelect = { id: true, name: true, code: true, status: true, province: true } satisfies Prisma.CustomerSelect
const referenceSelect = { ...customerSelect, type: true, email: true, phone: true, taxCode: true, legalName: true,
  owner: { select: { user: { select: { displayName: true } } } } } as const
type ResolvedCustomer = Prisma.CustomerGetPayload<{ select: typeof referenceSelect }>
const statuses = { LEAD: 'Tiềm năng', ACTIVE: 'Đang hoạt động', INACTIVE: 'Ngừng hoạt động', ARCHIVED: 'Lưu trữ' }
const activityLabels: Record<string, string> = { NOTE: 'Ghi nhận', CALL: 'Cuộc gọi', EMAIL: 'Email', MEETING: 'Cuộc họp',
  MESSAGE: 'Tin nhắn', VISIT: 'Gặp trực tiếp', FOLLOW_UP: 'Theo dõi', OTHER: 'Khác' }
const duplicateLabels: Record<string, string> = { email: 'Email', phone: 'Số điện thoại', taxCode: 'Mã số thuế',
  name: 'Tên khách hàng', legalName: 'Tên pháp lý' }
const reportLabels = { growth: 'Tăng trưởng', source: 'Nguồn khách hàng', province: 'Tỉnh/thành', group: 'Nhóm khách hàng',
  status: 'Trạng thái', staff: 'Hiệu suất nhân viên' }
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })
type CustomerCard = { id: string; name: string; code: string; status: string; province: string | null; note?: string }
type Value = string | number
export type Answer = {
  text: string
  facts?: { label: string; value: Value }[]
  customers?: CustomerCard[]
  selectCustomer?: boolean
  followUp?: string[]
  timeline?: { at: Date; subject: string; kind: string }[]
  report?: { title: string; from: string; to: string; headers: string[]; rows: Value[][]; totalRows: number; exportQuery?: string }
}

function card(row: Prisma.CustomerGetPayload<{ select: typeof customerSelect }>, note?: string): CustomerCard {
  return { ...row, status: statuses[row.status], note }
}

function scoped(context: WorkspaceContext) {
  return { ...customerScope(context.actorId, context.workspaceId), mergedIntoId: null }
}

function can(context: WorkspaceContext, permission: Parameters<typeof allows>[1]) {
  return allows(context.role, permission, context.deniedPermissions)
}

@Injectable()
export class AssistantTools {
  constructor(private readonly prisma: PrismaService, private readonly customer360: Customer360Service,
    private readonly analytics: AnalyticsService, private readonly customerData: CustomerDataService) {}

  async execute(context: WorkspaceContext, plan: AssistantPlan, selectedId?: string): Promise<Answer> {
    if (plan.tool === 'search_customers') return this.search(context, plan.args)
    if (plan.tool === 'create_report') return this.report(context, plan.args)
    const resolved = await this.resolve(context, plan.args.reference, selectedId)
    if ('answer' in resolved) return resolved.answer
    const { customer } = resolved
    if (plan.tool === 'analyze_interactions') return this.interactions(context, customer)
    if (plan.tool === 'check_duplicates') return this.duplicates(context, customer)
    return this.profile(context, customer, plan.tool === 'suggest_followup')
  }

  private async search(context: WorkspaceContext, args: Extract<AssistantPlan, { tool: 'search_customers' }>['args']): Promise<Answer> {
    const { OR, ...filter } = customerFilters({ q: args.query, status: args.status, type: args.type, segment: args.segment })
    const where = { ...scoped(context), ...filter,
      province: args.province ? { contains: args.province.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const } : undefined,
      OR: can(context, 'contacts.read') ? OR : OR?.filter((entry) => !entry.contacts),
    }
    const total = await this.prisma.client.customer.count({ where })
    const rows = total ? await this.prisma.client.customer.findMany({ where, select: customerSelect,
      orderBy: [{ searchName: 'asc' }, { id: 'asc' }], take: 10 }) : []
    return {
      text: total ? `Tìm thấy ${total} khách hàng. Đang hiển thị ${rows.length} hồ sơ.`
        : 'Không tìm thấy khách hàng khớp với các điều kiện đã chọn.',
      customers: rows.map((item) => card(item)),
      facts: [
        ...(args.query ? [{ label: 'Từ khóa', value: args.query }] : []),
        ...(args.status ? [{ label: 'Trạng thái', value: statuses[args.status] }] : []),
        ...(args.type ? [{ label: 'Loại', value: args.type === 'COMPANY' ? 'Doanh nghiệp' : 'Cá nhân' }] : []),
        ...(args.province ? [{ label: 'Tỉnh/thành', value: args.province }] : []),
      ],
    }
  }

  private async resolve(context: WorkspaceContext, reference?: string, selectedId?: string): Promise<{ customer: ResolvedCustomer } | { answer: Answer }> {
    const model = this.prisma.client.customer
    const where = scoped(context)
    const selected = reference && isUUID(reference) ? reference : reference ? undefined : selectedId
    if (selected) {
      const customer = await model.findFirst({ where: { ...where, id: selected }, select: referenceSelect })
      if (!customer) throw new NotFoundException()
      return { customer } as const
    }
    if (!reference) return { answer: { text: 'Nhập mã hoặc tên khách hàng, hoặc chọn một hồ sơ trong kết quả tìm kiếm.' } } as const
    const literalCode = reference.replace(/[\\%_]/g, '\\$&')
    const exactCode = await model.findMany({ where: { ...where, code: { equals: literalCode, mode: 'insensitive' } }, select: referenceSelect, take: 2 })
    if (exactCode.length === 1) return { customer: exactCode[0] } as const
    const normalized = normalizeIdentity(reference)
    const names = await model.findMany({
      where: { ...where, OR: [{ searchName: normalized }, { searchLegalName: normalized }, { searchTradingName: normalized }] },
      select: referenceSelect, orderBy: [{ searchName: 'asc' }, { id: 'asc' }], take: 10,
    })
    if (names.length === 1 && exactCode.length === 0) return { customer: names[0] } as const
    const candidates = exactCode.length ? exactCode : names.length ? names : await model.findMany({
      where: { ...where, searchName: { contains: normalized.replace(/[\\%_]/g, '\\$&') } },
      select: customerSelect, orderBy: [{ searchName: 'asc' }, { id: 'asc' }], take: 10,
    })
    return { answer: candidates.length ? { text: 'Chọn đúng hồ sơ để tiếp tục.', selectCustomer: true, customers: candidates.map((item) => card(item)) }
      : { text: 'Không tìm thấy hồ sơ trong workspace. Hãy thử mã khách hàng chính xác.' } } as const
  }

  private async report(context: WorkspaceContext, args: Extract<AssistantPlan, { tool: 'create_report' }>['args']): Promise<Answer> {
    const { dimension, ...query } = args
    if (dimension === 'staff' && !can(context, 'analytics.staff')) throw new NotFoundException()
    const { headers, rows, range } = await this.analytics.report(context, query, dimension)
    const parameters = new URLSearchParams({ dimension, format: 'csv', from: range.from, to: range.to, period: range.period })
    for (const key of ['status', 'type', 'province'] as const) if (query[key]) parameters.set(key, query[key])
    return {
      text: rows.length ? `Đã lập báo cáo ${reportLabels[dimension].toLowerCase()} từ dữ liệu của workspace.` : 'Không có dữ liệu phù hợp trong kỳ đã chọn.',
      report: { title: reportLabels[dimension], from: range.from, to: range.to, headers: headers.slice(2),
        rows: rows.slice(0, 50).map((row) => row.slice(2)), totalRows: rows.length,
        exportQuery: can(context, 'analytics.export') ? parameters.toString() : undefined },
    }
  }

  private async interactions(context: WorkspaceContext, customer: Prisma.CustomerGetPayload<{ select: typeof customerSelect }>): Promise<Answer> {
    const now = new Date()
    const where = { customerId: customer.id, customer: scoped(context), deletedAt: null, occurredAt: { gte: daysAgo(now, 90), lte: now } }
    const grouped = await this.prisma.client.customerActivity.groupBy({ where, by: ['type'], _count: { _all: true } })
    const recent = await this.prisma.client.customerActivity.findMany({ where, take: 5,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], select: { occurredAt: true, subject: true, type: true } })
    const total = grouped.reduce((sum, entry) => sum + entry._count._all, 0)
    return {
      text: total ? `${customer.name} có ${total} tương tác được ghi trong 90 ngày gần nhất.`
        : `Chưa ghi nhận tương tác với ${customer.name} trong 90 ngày gần nhất.`,
      customers: [card(customer)],
      facts: grouped.sort((a, b) => b._count._all - a._count._all).map((entry) => ({ label: activityLabels[entry.type], value: entry._count._all })),
      timeline: recent.map((row) => ({ at: row.occurredAt, subject: row.subject, kind: activityLabels[row.type] })),
    }
  }

  private async profile(context: WorkspaceContext, customer: ResolvedCustomer, followUp: boolean): Promise<Answer> {
    const details = await this.customer360.profile(context, customer.id)
    const { counts, score, lastInteraction, evaluatedAt } = details
    const facts = [
      { label: 'Loại', value: customer.type === 'COMPANY' ? 'Doanh nghiệp' : 'Cá nhân' },
      { label: 'Người phụ trách', value: customer.owner?.user.displayName ?? 'Chưa phân công' },
      { label: 'Tương tác gần nhất', value: lastInteraction ? date.format(lastInteraction) : 'Chưa ghi nhận' },
      { label: 'Đầu mối liên hệ', value: counts.contacts },
      { label: 'Công việc mở', value: counts.openTasks },
      { label: 'Công việc quá hạn', value: counts.overdue },
      { label: 'Điểm sức khỏe', value: score.score === null ? 'Chưa đủ dữ liệu' : `${score.score}/100` },
    ]
    if (!followUp) return { text: `Tóm tắt hồ sơ ${customer.name}.`, customers: [card(customer)], facts }
    const actions: string[] = []
    if (counts.overdue) actions.push(`Rà soát ${counts.overdue} công việc quá hạn trước khi đặt lịch hẹn mới.`)
    if (!customer.owner) actions.push('Phân công một người theo dõi hồ sơ.')
    if (customer.status === 'ARCHIVED') actions.push('Xác nhận lý do lưu trữ trước khi lên lịch chăm sóc.')
    else if (!lastInteraction) actions.push('Xác minh đầu mối liên hệ và ghi nhận lần tương tác đầu tiên.')
    else if (lastInteraction < daysAgo(evaluatedAt, 30)) actions.push('Liên hệ lại để xác nhận nhu cầu vì lần tương tác gần nhất đã hơn 30 ngày.')
    if (!actions.length) actions.push('Duy trì kế hoạch hiện tại và cập nhật kết quả sau lần tương tác tiếp theo.')
    return { text: `Gợi ý chăm sóc cho ${customer.name} dựa trên hồ sơ hiện có.`, customers: [card(customer)], facts, followUp: actions }
  }

  private async duplicates(context: WorkspaceContext, customer: ResolvedCustomer): Promise<Answer> {
    const matches = await this.customerData.duplicates(context, { excludeId: customer.id, name: customer.name,
      legalName: customer.legalName ?? undefined, phone: customer.phone ?? undefined,
      email: customer.email ?? undefined, taxCode: customer.taxCode ?? undefined })
    const selected = matches.slice(0, 10)
    return {
      text: matches.length ? `Có ${matches.length} hồ sơ cần đối chiếu với ${customer.name}. Đây là gợi ý để kiểm tra trước khi gộp.`
        : `Không phát hiện dấu hiệu trùng cho ${customer.name} theo các trường đang có.`,
      customers: selected.map((item) => card({ ...item, province: null }, [
        item.confidence === 'HIGH' ? 'Khớp định danh' : 'Cần đối chiếu',
        ...item.reasons.map((reason) => duplicateLabels[reason] ?? reason),
      ].join(' · '))),
    }
  }
}

