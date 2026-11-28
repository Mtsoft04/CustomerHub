import { CustomerStatus, CustomerType } from '../../generated/prisma/enums.js'
import { dimensions, periods, type Dimension } from '../analytics/analytics.dto.js'
import { reportTimeZone } from '../analytics/analytics.service.js'
import { normalizeIdentity } from '../customer-data/data.service.js'
import { customerSegments, type CustomerSegment } from '../customers/customer-segments.js'
import type { WorkspacePermission } from '../workspaces/workspace-permissions.js'

type SearchArgs = { query?: string; province?: string; status?: CustomerStatus; type?: CustomerType; segment?: CustomerSegment }
type ReportArgs = { dimension: Dimension; period?: typeof periods[number]; from?: string; to?: string;
  status?: CustomerStatus; type?: CustomerType; province?: string }
type ProfileTool = 'summarize_customer' | 'analyze_interactions' | 'suggest_followup' | 'check_duplicates'
export type AssistantPlan = { tool: 'search_customers'; args: SearchArgs }
  | { tool: ProfileTool; args: { reference?: string } }
  | { tool: 'create_report'; args: ReportArgs }
export type ToolName = AssistantPlan['tool']

const profilePermissions = ['customers.read', 'contacts.read', 'activities.read', 'tasks.read'] satisfies WorkspacePermission[]
const string = { type: ['string', 'null'] }
const enumField = (values: readonly string[]) => ({ type: ['string', 'null'], enum: [...values, null] })
const status = enumField(Object.values(CustomerStatus))
const type = enumField(Object.values(CustomerType))

const registry = {
  search_customers: {
    description: 'List customers by keyword, province, status, type or a care segment. Never search for another workspace.',
    properties: { query: string, province: string, status, type, segment: enumField(customerSegments) },
    permissions: ['customers.read'],
  },
  summarize_customer: {
    description: 'Summarize one customer profile. Reference is the precise customer code or name, or null for the currently selected customer.',
    properties: { reference: string }, permissions: profilePermissions,
  },
  analyze_interactions: {
    description: 'Analyze the last 90 days of customer interaction channels and show the most recent subjects. Use a precise code or name if provided.',
    properties: { reference: string }, permissions: ['customers.read', 'activities.read'],
  },
  suggest_followup: {
    description: 'Suggest follow-up for one customer from overdue work and recency. Use a precise code or name if provided.',
    properties: { reference: string }, permissions: profilePermissions,
  },
  check_duplicates: {
    description: 'Find potential duplicates of one selected customer or a customer with a precise code or name.',
    properties: { reference: string }, permissions: ['customers.read'],
  },
  create_report: {
    description: 'Group a customer report by growth, source, province, group, status, or staff. Dates are YYYY-MM-DD in Vietnam time.',
    properties: { dimension: enumField(dimensions), period: enumField(periods), from: string, to: string, status, type, province: string },
    permissions: ['analytics.read'],
  },
} satisfies Record<ToolName, { description: string; properties: object; permissions: WorkspacePermission[] }>

export function toolPermissions(tool: ToolName): WorkspacePermission[] { return registry[tool].permissions }
export const toolNames = Object.keys(registry) as ToolName[]
export function providerTool(name: ToolName) {
  const { description, properties } = registry[name]
  return { type: 'function', name, description, strict: true,
    parameters: { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) } }
}

function field(value: unknown, length: number) {
  if (value == null) return undefined
  if (typeof value !== 'string' || value.length > length || value.includes('\0') || !value.trim()) throw new Error('Invalid argument')
  return value.trim()
}
function choice<T extends string>(value: unknown, choices: readonly T[]): T | undefined {
  if (value == null) return undefined
  if (typeof value !== 'string' || !choices.includes(value as T)) throw new Error('Invalid choice')
  return value as T
}
function dateField(value: unknown) {
  const date = field(value, 10)
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Invalid date')
  return date
}

export function parseProviderPlan(name: unknown, raw: unknown): AssistantPlan | undefined {
  if (typeof name !== 'string' || !toolNames.includes(name as ToolName) || typeof raw !== 'string' || raw.length > 2200) return
  const tool = name as ToolName
  try {
    const args = JSON.parse(raw) as Record<string, unknown>
    if (!args || typeof args !== 'object' || Array.isArray(args)
      || Object.keys(args).length !== Object.keys(registry[tool].properties).length
      || Object.keys(args).some((key) => !Object.hasOwn(registry[tool].properties, key))) return
    if (tool === 'search_customers') return { tool, args: {
      query: field(args.query, 120), province: field(args.province, 100), status: choice(args.status, Object.values(CustomerStatus)),
      type: choice(args.type, Object.values(CustomerType)), segment: choice(args.segment, customerSegments),
    } }
    if (tool === 'create_report') return { tool, args: { dimension: choice(args.dimension, dimensions) ?? 'growth',
      period: choice(args.period, periods), from: dateField(args.from), to: dateField(args.to),
      status: choice(args.status, Object.values(CustomerStatus)), type: choice(args.type, Object.values(CustomerType)),
      province: field(args.province, 100),
    } }
    return { tool, args: { reference: field(args.reference, 120) } }
  } catch { return }
}

const statusPatterns: [RegExp, CustomerStatus][] = [
  [/\b(tiem nang|lead)\b/, 'LEAD'], [/\b(ngung hoat dong|khong hoat dong|inactive)\b/, 'INACTIVE'],
  [/\b(dang hoat dong|active)\b/, 'ACTIVE'], [/\b(luu tru|archived)\b/, 'ARCHIVED'],
]
const typePatterns: [RegExp, CustomerType][] = [[/\bdoanh nghiep\b/, 'COMPANY'], [/\bca nhan\b/, 'INDIVIDUAL']]
const segmentPatterns: [RegExp, CustomerSegment][] = [
  [/\b(can cham soc|can theo doi)\b/, 'NEEDS_FOLLOW_UP'], [/\b(chua phan cong|chua co nguoi phu trach)\b/, 'UNASSIGNED'],
  [/\b(moi tao|moi)\b/, 'NEW'], [/\b(tuong tac gan day|dang tuong tac)\b/, 'ENGAGED'],
]
const formatDate = new Intl.DateTimeFormat('sv-SE', { timeZone: reportTimeZone })

function reportDates(input: string, now: Date) {
  const dates = input.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? []
  if (dates.length > 1) return { from: dates[0], to: dates[1] }
  if (dates.length === 1) return { from: dates[0], to: dates[0] }
  const today = formatDate.format(now)
  if (/\bhom nay\b/.test(input)) return { from: today, to: today }
  if (/\bthang (nay|truoc)\b/.test(input)) {
    const first = new Date(today.slice(0, 7) + '-01T00:00:00Z')
    if (input.includes('thang nay')) return { from: first.toISOString().slice(0, 10), to: today }
    const end = new Date(first.getTime() - 86_400_000).toISOString().slice(0, 10)
    return { from: end.slice(0, 7) + '-01', to: end }
  }
  const days = input.match(/\b(\d{1,3}) ngay (qua|gan day)\b/)?.[1]
  if (days && Number(days) > 0) {
    const start = new Date(Date.parse(today + 'T00:00:00Z') - (Number(days) - 1) * 86_400_000)
    return { from: start.toISOString().slice(0, 10), to: today }
  }
  return {}
}

function trimmed(value: string, size = 120) {
  return value.trim().replace(/^[\s:;,?.!]+|[\s:;,?.!]+$/gu, '').slice(0, size) || undefined
}

export function localPlan(question: string, now = new Date()): AssistantPlan | undefined {
  const input = question.normalize('NFC').trim()
  const quoted = input.match(/["“]([^"”]+)["”]/u)?.[1]?.trim()
  const folded = normalizeIdentity(input.replace(/["“][^"”]+["”]/gu, (part) => ' '.repeat(part.length)))
  // Retain index positions for the NFC Vietnamese commands used below.
  const command = normalizeIdentity(input)
  const status = statusPatterns.find(([pattern]) => pattern.test(folded))?.[1]
  const type = typePatterns.find(([pattern]) => pattern.test(folded))?.[1]
  if (/\b(bao cao|thong ke|report)\b/.test(folded)) {
    const dimension = /\b(nhan vien|hieu suat)\b/.test(folded) ? 'staff' : /\bnguon\b/.test(folded) ? 'source'
      : /\b(tinh thanh|khu vuc|dia phuong|dia ly)\b/.test(folded) ? 'province'
        : /\bnhom\b/.test(folded) ? 'group' : /\btrang thai\b/.test(folded) ? 'status' : 'growth'
    const period = /\btheo tuan\b/.test(folded) ? 'week' : /\btheo thang\b/.test(folded) ? 'month' : 'day'
    return { tool: 'create_report', args: { dimension, period, ...reportDates(folded, now), status, type } }
  }

  const profileCommands: [ProfileTool, RegExp][] = [
    ['check_duplicates', /\b(kiem tra trung(?: lap)?|goi y (?:ho so |khach hang )?trung(?: lap)?|tim (?:ho so |khach hang )?trung(?: lap)?)\b/],
    ['analyze_interactions', /\b(phan tich (?:lich su )?tuong tac|lich su tuong tac|xem tuong tac)\b/],
    ['suggest_followup', /\b(goi y cham soc|goi y theo doi|nen cham soc|cham soc tiep)\b/],
    ['summarize_customer', /\b(tom tat(?: ho so)?|tong quan ho so|summary)\b/],
  ]
  for (const [tool, pattern] of profileCommands) {
    const match = pattern.exec(folded)
    if (!match) continue
    const tail = match.index + match[0].length
    const prefix = command.slice(tail).match(/^[\s:]+(?:(?:cho|cua)\s+)?(?:(?:khach hang|ho so|ma)\s*)?/u)?.[0] ?? ''
    const reference = trimmed(quoted ?? input.slice(tail + prefix.length))
    return { tool, args: { reference } }
  }

  const search = /^(?:(?:hay|vui long)\s+)?(?:tim(?: kiem)?|liet ke|danh sach|hien thi|cho xem|search)(?:\s+khach hang)?\b/.exec(folded)
  if (!search) return
  const qualifier = /\b(?:tai|o)\s+(.+)$/.exec(folded)
  const province = qualifier ? trimmed(input.slice(qualifier.index + qualifier[0].indexOf(qualifier[1])), 100) : undefined
  const segment = segmentPatterns.find(([pattern]) => pattern.test(folded))?.[1]
  let phrase = input.slice(search[0].length, qualifier?.index)
  if (!quoted) {
    for (const [pattern] of [...statusPatterns, ...typePatterns, ...segmentPatterns]) {
      const match = pattern.exec(normalizeIdentity(phrase))
      if (match) {
        const aligned = phrase.trimStart()
        phrase = aligned.slice(0, match.index) + aligned.slice(match.index + match[0].length)
      }
    }
    phrase = phrase.replace(/^\s*(?:tên|mã|có tên|có mã)\s+/iu, '')
  }
  return { tool: 'search_customers', args: { query: trimmed(quoted ?? phrase), status, type, segment, province } }
}
