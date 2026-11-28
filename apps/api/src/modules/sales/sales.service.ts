import { defaultStages } from './sales-stages.js'
import { enqueueWorkflows } from '../workflows/workflow-config.js'
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import { recordAudit } from '../audit/audit.service.js'
import { archiveRoles, customerScope, workspaceScope, writeRoles } from '../customers/customer-access.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import type { BoardQuery, EditOpportunityInput, ForecastQuery, MoveOpportunityInput, OpportunityInput, OpportunityQuery, StageEditInput, StageInput } from './sales.dto.js'

const stageSelect = { key: true, name: true, kind: true, probability: true, position: true } as const
const opportunitySelect = {
  id: true, title: true, amount: true, currency: true, expectedCloseOn: true, notes: true, version: true, stageKey: true,
  updatedAt: true, customer: { select: { id: true, name: true, code: true, status: true, type: true } },
} as const
const pageSize = 20
const timeZone = 'Asia/Ho_Chi_Minh'
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone })

function calendarDate(value: string) {
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value || value < '0001-01-01') {
    throw new BadRequestException()
  }
  return date
}

function range(query: ForecastQuery) {
  const today = localDate.format(new Date())
  const first = today.slice(0, 7) + '-01'
  const end = calendarDate(first)
  end.setUTCMonth(end.getUTCMonth() + 1, 0)
  const from = query.from ?? first
  const to = query.to ?? end.toISOString().slice(0, 10)
  const span = calendarDate(to).getTime() - calendarDate(from).getTime()
  if (span < 0 || span > 365 * 86400_000) throw new BadRequestException()
  return { from, to, timeZone }
}

function translateWrite(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2025') throw new NotFoundException()
    if (['P2002', 'P2034'].includes(error.code)) throw new ConflictException()
  }
  throw error
}

function opportunityScope(context: WorkspaceContext, customerId?: string, write = false) {
  return { workspaceId: context.workspaceId, customerId,
    customer: { ...customerScope(context.actorId, context.workspaceId, write ? writeRoles : undefined), mergedIntoId: null } }
}

function titleOf(value: string) {
  const name = value.trim()
  if (!name) throw new BadRequestException()
  return name
}

async function initialize(tx: Prisma.TransactionClient, workspaceId: string) {
  await tx.salesStage.createMany({ data: defaultStages.map((stage) => ({ ...stage, workspaceId })), skipDuplicates: true })
}

async function ensureAdministrator(tx: Prisma.TransactionClient, context: WorkspaceContext) {
  const exists = await tx.workspace.findFirst({ where: { id: context.workspaceId, ...workspaceScope(context.actorId, archiveRoles) }, select: { id: true } })
  if (!exists) throw new NotFoundException()
}

function dto(row: Prisma.SalesOpportunityGetPayload<{ select: typeof opportunitySelect }>) {
  return { ...row, amount: row.amount.toFixed(2), expectedCloseOn: row.expectedCloseOn?.toISOString().slice(0, 10) ?? null }
}

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  async board(context: WorkspaceContext, query: BoardQuery) {
    const scope = opportunityScope(context, query.customerId)
    if (query.customerId) {
      const customer = await this.prisma.client.customer.findFirst({
        where: { id: query.customerId, ...scope.customer }, select: { id: true, name: true },
      })
      if (!customer) throw new NotFoundException()
    }
    const stored = await this.prisma.client.salesStage.findMany({
      where: { workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId) },
      orderBy: [{ position: 'asc' }, { key: 'asc' }], select: stageSelect,
    })
    const counts = await this.prisma.client.salesOpportunity.groupBy({ by: ['stageKey'], where: scope, _count: { _all: true } })
    return (stored.length ? stored : defaultStages).map((stage) => ({
      ...stage, count: counts.find(({ stageKey }) => stageKey === stage.key)?._count._all ?? 0,
    }))
  }

  async list(context: WorkspaceContext, query: OpportunityQuery) {
    const rows = await this.prisma.client.salesOpportunity.findMany({
      where: { ...opportunityScope(context, query.customerId), stageKey: query.stageKey, ...(query.after ? { id: { lt: query.after } } : {}) },
      orderBy: { id: 'desc' }, take: pageSize + 1, select: opportunitySelect,
    })
    return { items: rows.slice(0, pageSize).map(dto), nextCursor: rows.length > pageSize ? rows[pageSize - 1].id : null }
  }

  async create(context: WorkspaceContext, data: OpportunityInput) {
    const { workspaceId, actorId } = context
    const title = titleOf(data.title)
    const expectedCloseOn = data.expectedCloseOn ? calendarDate(data.expectedCloseOn) : null
    return this.prisma.transaction(async (tx) => {
      const customer = await tx.customer.findFirst({ where: { id: data.customerId,
        ...opportunityScope(context, undefined, true).customer }, select: { id: true } })
      if (!customer) throw new NotFoundException()
      await initialize(tx, workspaceId)
      const stage = await tx.salesStage.findUnique({ where: { workspaceId_key: { workspaceId, key: data.stageKey ?? 'QUALIFY' } } })
      if (stage?.kind !== 'OPEN') throw new BadRequestException()
      const row = await tx.salesOpportunity.create({
        data: { workspaceId, customerId: customer.id, stageKey: stage.key, title,
          amount: data.amount, currency: data.currency, expectedCloseOn, notes: data.notes?.trim() || null }, select: opportunitySelect,
      })
      await tx.salesOpportunityEvent.create({
        data: { workspaceId, actorId, opportunityId: row.id, version: row.version, toStageKey: stage.key, occurredAt: new Date() },
      })
      await recordAudit(tx, context, { action: 'CREATE', entityType: 'sales_opportunity', entityId: row.id, customerId: customer.id,
        before: null, after: { title, type: stage.key } })
      return dto(row)
    }).catch(translateWrite)
  }

  update(context: WorkspaceContext, id: string, data: EditOpportunityInput) {
    const expectedCloseOn = data.expectedCloseOn === undefined ? undefined : data.expectedCloseOn ? calendarDate(data.expectedCloseOn) : null
    return this.prisma.transaction(async (tx) => {
      const scope = { ...opportunityScope(context, undefined, true), id }
      const before = await tx.salesOpportunity.findFirst({ where: scope, select: opportunitySelect })
      if (!before) throw new NotFoundException()
      if (before.version !== data.version) throw new ConflictException()
      const row = await tx.salesOpportunity.update({ where: { ...scope, version: before.version },
        data: { title: data.title === undefined ? undefined : titleOf(data.title), amount: data.amount, currency: data.currency,
          expectedCloseOn, notes: data.notes === undefined ? undefined : data.notes?.trim() || null, version: { increment: 1 } }, select: opportunitySelect,
      })
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'sales_opportunity', entityId: id, customerId: row.customer.id,
        before: { title: before.title, amount: before.amount.toFixed(2), currency: before.currency, expectedCloseOn: before.expectedCloseOn },
        after: { title: row.title, amount: row.amount.toFixed(2), currency: row.currency, expectedCloseOn: row.expectedCloseOn } })
      return dto(row)
    }).catch(translateWrite)
  }

  move(context: WorkspaceContext, id: string, data: MoveOpportunityInput) {
    const { workspaceId, actorId } = context
    return this.prisma.transaction(async (tx) => {
      const scope = { ...opportunityScope(context, undefined, true), id }
      const before = await tx.salesOpportunity.findFirst({ where: scope, select: opportunitySelect })
      if (!before) throw new NotFoundException()
      if (before.version !== data.version) throw new ConflictException()
      if (before.stageKey === data.stageKey) return dto(before)
      if (!await tx.salesStage.findUnique({ where: { workspaceId_key: { workspaceId, key: data.stageKey } }, select: { key: true } })) {
        throw new BadRequestException()
      }
      const row = await tx.salesOpportunity.update({
        where: { ...scope, version: data.version }, data: { stageKey: data.stageKey, version: { increment: 1 } }, select: opportunitySelect,
      })
      await tx.salesOpportunityEvent.create({ data: {
        workspaceId, actorId, opportunityId: id, version: row.version, fromStageKey: before.stageKey, toStageKey: row.stageKey, occurredAt: new Date(),
      } })
      await recordAudit(tx, context, { action: 'STATUS_CHANGE', entityType: 'sales_opportunity', entityId: id, customerId: row.customer.id,
        before: { status: before.stageKey }, after: { status: row.stageKey } })
      await enqueueWorkflows(tx, workspaceId, [{
        trigger: 'SALES_STAGE_CHANGED', key: `sales-stage:${id}:${row.version}`, customerId: row.customer.id,
        stage: row.stageKey, type: row.customer.type, status: row.customer.status,
      }])
      return dto(row)
    }).catch(translateWrite)
  }

  async history(context: WorkspaceContext, id: string, after?: string) {
    const opportunity = await this.prisma.client.salesOpportunity.findFirst({
      where: { ...opportunityScope(context), id }, select: { id: true },
    })
    if (!opportunity) throw new NotFoundException()
    const anchor = after ? await this.prisma.client.salesOpportunityEvent.findFirst({
      where: { workspaceId: context.workspaceId, opportunityId: id, id: after }, select: { version: true },
    }) : null
    if (after && !anchor) throw new NotFoundException()
    const rows = await this.prisma.client.salesOpportunityEvent.findMany({
      where: { workspaceId: context.workspaceId, opportunityId: id, version: anchor ? { lt: anchor.version } : undefined },
      take: pageSize + 1, orderBy: { version: 'desc' }, select: {
        id: true, occurredAt: true, fromStage: { select: stageSelect }, toStage: { select: stageSelect },
      },
    })
    return { items: rows.slice(0, pageSize), nextCursor: rows.length > pageSize ? rows[pageSize - 1].id : null }
  }

  stage(context: WorkspaceContext, data: StageInput | StageEditInput, key?: string) {
    const { workspaceId } = context
    return this.prisma.transaction(async (tx) => {
      await ensureAdministrator(tx, context)
      await initialize(tx, workspaceId)
      if (key) {
        const where = { workspaceId_key: { workspaceId, key } }
        const existing = await tx.salesStage.findUniqueOrThrow({ where })
        if (data.probability !== undefined && existing.kind !== 'OPEN') throw new BadRequestException()
        const result = await tx.salesStage.update({ where, data: {
          name: data.name === undefined ? undefined : titleOf(data.name), probability: data.probability ?? undefined,
        }, select: stageSelect })
        await recordAudit(tx, context, { action: 'UPDATE', entityType: 'sales_stage', entityId: workspaceId, customerId: null,
          before: { type: key, name: existing.name, probability: existing.probability }, after: { type: key, name: result.name, probability: result.probability } })
        return result
      }
      if (!data.name || await tx.salesStage.count({ where: { workspaceId } }) >= 15) throw new BadRequestException()
      const last = await tx.salesStage.findFirst({ where: { workspaceId, kind: 'OPEN' }, orderBy: { position: 'desc' } })
      const result = await tx.salesStage.create({ data: {
        workspaceId, key: randomUUID().toUpperCase(), kind: 'OPEN', name: titleOf(data.name), probability: data.probability ?? 0,
        position: (last?.position ?? 0) + 10,
      }, select: stageSelect })
      await recordAudit(tx, context, { action: 'CREATE', entityType: 'sales_stage', entityId: workspaceId, customerId: null,
        before: null, after: { type: result.key, name: result.name, probability: result.probability } })
      return result
    }).catch(translateWrite)
  }

  async forecast(context: WorkspaceContext, query: ForecastQuery) {
    const dates = range(query)
    const { workspaceId, actorId } = context
    const [report] = await this.prisma.client.$queryRaw<{
      total: number; open: number; undated: number; won: number; lost: number;
      currencies: { currency: string; expected: string; weighted: string; wonAmount: string }[];
    }[]>`
      WITH scoped AS MATERIALIZED (
        SELECT o.*, s.kind, s.probability
        FROM sales_opportunities o JOIN customers c ON c.id = o.customer_id AND c.workspace_id = o.workspace_id
        JOIN sales_stages s ON s.workspace_id = o.workspace_id AND s.key = o.stage_key
        WHERE o.workspace_id = ${workspaceId}::uuid AND c.deleted_at IS NULL AND c.merged_into_id IS NULL
          ${query.customerId ? Prisma.sql`AND c.id = ${query.customerId}::uuid` : Prisma.empty}
          AND EXISTS (SELECT 1 FROM workspace_members m JOIN users u ON u.id = m.user_id
            WHERE m.workspace_id = o.workspace_id AND m.user_id = ${actorId}::uuid AND u.status = 'ACTIVE' AND m.disabled_at IS NULL AND NOT u.must_change_password)
      ), closed AS MATERIALIZED (
        SELECT o.id, o.kind, o.amount, o.currency
        FROM scoped o
        JOIN LATERAL (SELECT occurred_at FROM sales_opportunity_events e
          WHERE e.opportunity_id = o.id AND e.workspace_id = o.workspace_id
          ORDER BY e.version DESC LIMIT 1) event ON true
        WHERE o.kind <> 'OPEN' AND event.occurred_at >= (${dates.from}::date::timestamp AT TIME ZONE ${timeZone})
          AND event.occurred_at < ((${dates.to}::date + 1)::timestamp AT TIME ZONE ${timeZone})
      ), currency_rows AS (
        SELECT currency, amount AS expected, amount * probability / 100 AS weighted, 0 AS won_amount
        FROM scoped WHERE kind = 'OPEN' AND expected_close_on BETWEEN ${dates.from}::date AND ${dates.to}::date
        UNION ALL
        SELECT currency, 0, 0, amount FROM closed WHERE kind = 'WON'
      ), amounts AS (
        SELECT currency, round(sum(expected), 2)::text AS expected, round(sum(weighted), 2)::text AS weighted,
          round(sum(won_amount), 2)::text AS "wonAmount"
        FROM currency_rows GROUP BY currency
      )
      SELECT count(*)::int AS total, count(*) FILTER (WHERE kind = 'OPEN')::int AS open,
        count(*) FILTER (WHERE kind = 'OPEN' AND expected_close_on IS NULL)::int AS undated,
        (SELECT count(*) FILTER (WHERE kind = 'WON')::int FROM closed) AS won,
        (SELECT count(*) FILTER (WHERE kind = 'LOST')::int FROM closed) AS lost,
        coalesce((SELECT json_agg(a ORDER BY currency) FROM amounts a), '[]') AS currencies
      FROM scoped
    `
    const closed = report.won + report.lost
    return { ...report, range: dates, winRate: closed ? Math.round(report.won * 1000 / closed) / 10 : null }
  }
}
