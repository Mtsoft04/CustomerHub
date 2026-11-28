import { randomUUID } from 'node:crypto'
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import { recordAudit } from '../audit/audit.service.js'
import { writeSheet } from '../customer-data/spreadsheets.js'
import { allows } from '../workspaces/workspace-permissions.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import type { AnalyticsQuery, Dimension, ReportQuery } from './analytics.dto.js'

export const reportTimeZone = 'Asia/Ho_Chi_Minh'
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: reportTimeZone })
const day = 86_400_000

function readDate(value: string) {
  const milliseconds = Date.parse(value + 'T00:00:00Z')
  if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString().slice(0, 10) !== value || value < '0001-01-01') {
    throw new BadRequestException()
  }
  return milliseconds
}

export function analyticsRange(query: AnalyticsQuery, now = new Date()) {
  const to = query.to ?? localDate.format(now)
  const end = readDate(to)
  const from = query.from ?? new Date(end - 29 * day).toISOString().slice(0, 10)
  const start = readDate(from)
  if (end < start || end - start > 365 * day) throw new BadRequestException()
  return { from, to, period: query.period ?? 'day', timeZone: reportTimeZone }
}

type CountRow = { id: string | null; label: string; count: number }
type StaffRow = { id: string; name: string; assigned: number; interactions: number; completed: number }
type Summary = {
  total: number; active: number; leads: number; added: number; assigned: number;
  growth: { date: string; count: number }[];
  source: CountRow[]; province: CountRow[]; group: CountRow[]; status: CountRow[];
}

function scopedCustomers(context: WorkspaceContext, query: AnalyticsQuery) {
  const workspaceId = context.workspaceId
  const assignment = (id: string, kind: 'GROUP' | 'SOURCE') => Prisma.sql`
    EXISTS (SELECT 1 FROM customer_classification_assignments a
      WHERE a.workspace_id = ${workspaceId}::uuid AND a.customer_id = c.id AND a.classification_id = ${id}::uuid AND a.kind = ${kind}::classification_kind)
  `
  const filters = [
    query.status ? Prisma.sql`c.status = ${query.status}::customer_status` : Prisma.empty,
    query.type ? Prisma.sql`c.type = ${query.type}::customer_type` : Prisma.empty,
    query.province?.trim() ? Prisma.sql`lower(btrim(c.province)) = lower(${query.province.trim()})` : Prisma.empty,
    query.sourceId ? assignment(query.sourceId, 'SOURCE') : Prisma.empty,
    query.groupId ? assignment(query.groupId, 'GROUP') : Prisma.empty,
  ].filter((filter) => filter !== Prisma.empty)

  return Prisma.sql`
    SELECT c.id, c.status, c.province, c.created_at, c.owner_membership_id
    FROM customers c
    WHERE c.workspace_id = ${workspaceId}::uuid AND c.deleted_at IS NULL AND c.merged_into_id IS NULL
    ${filters.length ? Prisma.sql`AND ${Prisma.join(filters, ' AND ')}` : Prisma.empty}
  `
}

function scopedBreakdowns(context: WorkspaceContext) {
  return Prisma.sql`
    SELECT k.kind::text AS dimension, k.id::text AS id, k.name AS label, count(*)::int AS count
    FROM cohort c
    JOIN customer_classification_assignments a ON a.customer_id = c.id AND a.workspace_id = ${context.workspaceId}::uuid
    JOIN customer_classifications k ON k.id = a.classification_id AND k.workspace_id = a.workspace_id AND k.kind = a.kind
    WHERE k.kind IN ('GROUP', 'SOURCE')
    GROUP BY k.kind, k.id, k.name
    UNION ALL
    SELECT kinds.kind, NULL, CASE WHEN kinds.kind = 'GROUP' THEN 'Chưa có nhóm' ELSE 'Chưa có nguồn' END, count(*)::int
    FROM cohort c
    CROSS JOIN (VALUES ('GROUP'), ('SOURCE')) AS kinds(kind)
    WHERE NOT EXISTS (
      SELECT 1 FROM customer_classification_assignments a
      WHERE a.customer_id = c.id AND a.workspace_id = ${context.workspaceId}::uuid AND a.kind::text = kinds.kind
    )
    GROUP BY kinds.kind
  `
}

const statuses: Record<string, string> = { LEAD: 'Tiềm năng', ACTIVE: 'Đang hoạt động', INACTIVE: 'Ngừng hoạt động', ARCHIVED: 'Lưu trữ' }

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(context: WorkspaceContext, query: AnalyticsQuery) {
    const range = analyticsRange(query)
    const customers = scopedCustomers(context, query)
    const canSeeStaff = allows(context.role, 'analytics.staff', context.deniedPermissions)
    const [summary] = await this.prisma.client.$queryRaw<Summary[]>`
      WITH customers AS MATERIALIZED (${customers}),
      cohort AS MATERIALIZED (
        SELECT * FROM customers
        WHERE created_at >= (${range.from}::date::timestamp AT TIME ZONE ${reportTimeZone})
          AND created_at < ((${range.to}::date + 1)::timestamp AT TIME ZONE ${reportTimeZone})
      ),
      buckets AS (
        SELECT day::date AS date
        FROM generate_series(
          date_trunc(${range.period}, ${range.from}::date::timestamp),
          date_trunc(${range.period}, ${range.to}::date::timestamp),
          ('1 ' || ${range.period}::text)::interval
        ) day
      ),
      growth AS (
        SELECT date_trunc(${range.period}, created_at AT TIME ZONE ${reportTimeZone})::date AS date, count(*)::int AS count
        FROM cohort GROUP BY 1
      ),
      breakdown AS (${scopedBreakdowns(context)}),
      regions AS (
        SELECT min(NULLIF(btrim(province), '')) AS id, coalesce(min(NULLIF(btrim(province), '')), 'Chưa có tỉnh/thành') AS label, count(*)::int AS count
        FROM cohort GROUP BY lower(NULLIF(btrim(province), ''))
      ),
      statuses AS (
        SELECT status::text AS id, status::text AS label, count(*)::int AS count FROM cohort GROUP BY status
      )
      SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
        count(*) FILTER (WHERE status = 'LEAD')::int AS leads,
        count(*) FILTER (WHERE owner_membership_id IS NOT NULL)::int AS assigned,
        (SELECT count(*)::int FROM cohort) AS added,
        (SELECT coalesce(json_agg(json_build_object('date', b.date::text, 'count', coalesce(g.count, 0)) ORDER BY b.date), '[]') FROM buckets b LEFT JOIN growth g USING (date)) AS growth,
        (SELECT coalesce(json_agg(b ORDER BY count DESC, label, id), '[]') FROM breakdown b WHERE dimension = 'SOURCE') AS source,
        (SELECT coalesce(json_agg(b ORDER BY count DESC, label, id), '[]') FROM breakdown b WHERE dimension = 'GROUP') AS "group",
        (SELECT coalesce(json_agg(r ORDER BY count DESC, label), '[]') FROM regions r) AS province,
        (SELECT coalesce(json_agg(s ORDER BY count DESC, label), '[]') FROM statuses s) AS status
      FROM customers
    `
    const status = summary.status.map((entry) => ({ ...entry, label: statuses[entry.label] ?? entry.label }))
    const staff = canSeeStaff ? await this.staff(context, range, customers) : null
    return { ...summary, status, staff, range }
  }

  private staff(context: WorkspaceContext, range: ReturnType<typeof analyticsRange>, customers: Prisma.Sql) {
    return this.prisma.client.$queryRaw<StaffRow[]>`
      WITH customers AS MATERIALIZED (${customers}),
      range AS (
        SELECT (${range.from}::date::timestamp AT TIME ZONE ${reportTimeZone}) AS start_at,
          ((${range.to}::date + 1)::timestamp AT TIME ZONE ${reportTimeZone}) AS end_at
      ),
      owned AS (
        SELECT owner_membership_id, count(*)::int AS count FROM customers GROUP BY owner_membership_id
      ),
      interactions AS (
        SELECT a.author_id, count(*)::int AS count
        FROM customer_activities a JOIN customers c ON c.id = a.customer_id CROSS JOIN range r
        WHERE a.deleted_at IS NULL AND a.occurred_at >= r.start_at AND a.occurred_at < r.end_at
        GROUP BY a.author_id
      ),
      completed AS (
        SELECT t.assignee_id, count(*)::int AS count
        FROM customer_tasks t JOIN customers c ON c.id = t.customer_id CROSS JOIN range r
        WHERE t.workspace_id = ${context.workspaceId}::uuid AND t.deleted_at IS NULL AND t.status = 'COMPLETED'
          AND t.completed_at >= r.start_at AND t.completed_at < r.end_at
        GROUP BY t.assignee_id
      )
      SELECT m.id, u.display_name AS name, coalesce(o.count, 0) AS assigned,
        coalesce(i.count, 0) AS interactions, coalesce(t.count, 0) AS completed
      FROM workspace_members m JOIN users u ON u.id = m.user_id
      LEFT JOIN owned o ON o.owner_membership_id = m.id
      LEFT JOIN interactions i ON i.author_id = u.id LEFT JOIN completed t ON t.assignee_id = m.id
      WHERE m.workspace_id = ${context.workspaceId}::uuid
      ORDER BY interactions DESC, completed DESC, assigned DESC, name, m.id
    `
  }

  async report(context: WorkspaceContext, query: AnalyticsQuery, dimension: Dimension) {
    if (dimension === 'staff' && !allows(context.role, 'analytics.staff', context.deniedPermissions)) throw new NotFoundException()
    const dashboard = await this.dashboard(context, query)
    const { range } = dashboard
    const dates = [range.from, range.to]
    const dateHeaders = ['Từ ngày', 'Đến ngày']
    if (dimension === 'growth') return {
      range, headers: [...dateHeaders, 'Bắt đầu kỳ', 'Khách hàng mới'],
      rows: dashboard.growth.map(({ date, count }) => [...dates, date, count]),
    }
    if (dimension === 'staff') return {
      range, headers: [...dateHeaders, 'Nhân viên', 'Đang phụ trách', 'Tương tác đã ghi', 'Việc đã hoàn tất'],
      rows: (dashboard.staff ?? []).map(({ name, assigned, interactions, completed }) => [...dates, name, assigned, interactions, completed]),
    }
    return {
      range, headers: [...dateHeaders, 'Hạng mục', 'Khách hàng mới'],
      rows: dashboard[dimension].map(({ label, count }) => [...dates, label, count]),
    }
  }

  async export(context: WorkspaceContext, query: ReportQuery) {
    const dimension = query.dimension ?? 'growth'
    const format = query.format ?? 'csv'
    const { headers, rows } = await this.report(context, query, dimension)
    const bytes = await writeSheet(format, headers, rows)
    await recordAudit(this.prisma.client, context, {
      entityId: randomUUID(), entityType: 'analytics_export', customerId: null, action: 'EXPORT',
      before: null, after: { count: rows.length, format, dimension },
    })
    return { bytes, format, dimension }
  }

}
