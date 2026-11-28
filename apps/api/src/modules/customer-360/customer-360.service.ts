import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import { recordAudit } from '../audit/audit.service.js'
import { customerScope, writeRoles } from '../customers/customer-access.js'
import { daysAgo, openTasks, type CustomerSegment } from '../customers/customer-segments.js'
import { allows, type WorkspacePermission } from '../workspaces/workspace-permissions.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import type { CreateRelationshipInput, TimelineKind, TimelineQuery } from './customer-360.dto.js'
import { customerRelationshipScope, relationshipPair } from './customer-relationships.js'
import { healthScore } from './health-score.js'

const size = 20
const customerLink = { id: true, name: true, code: true } as const
const active = { deletedAt: null, mergedIntoId: null }
const timelinePermissions: Record<TimelineKind, WorkspacePermission> = {
  ACTIVITY: 'activities.read', NOTE: 'notes.read', TASK_CREATED: 'tasks.read', TASK_COMPLETED: 'tasks.read',
  MERGE: 'customers.read', TRANSACTION: 'customers.360_transactions',
}

function scope(context: WorkspaceContext) {
  return { ...customerScope(context.actorId, context.workspaceId), mergedIntoId: null }
}

async function ensureCustomer(tx: Prisma.TransactionClient, context: WorkspaceContext, id: string) {
  if (!await tx.customer.findUnique({ where: { id, ...scope(context) }, select: { id: true } })) throw new NotFoundException()
}

function mapConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code)) {
    throw new ConflictException()
  }
  throw error
}

type Event = { kind: TimelineKind; id: string; key: string; at: Date; title: string; detail: string | null; source: string | null;
  externalReference: string | null; amount: string | null; currency: string | null }

@Injectable()
export class Customer360Service {
  constructor(private readonly prisma: PrismaService) {}

  async profile(context: WorkspaceContext, id: string) {
    const dependencies = ['activities.read', 'contacts.read', 'tasks.read'] as const
    if (dependencies.some((permission) => !allows(context.role, permission, context.deniedPermissions))) throw new NotFoundException()
    const now = new Date()
    const cutoff = daysAgo(now, 30)
    const canReadTransactions = allows(context.role, 'customers.360_transactions', context.deniedPermissions)
    const record = await this.prisma.client.customer.findUnique({
      where: { id, ...scope(context) },
      select: {
        createdAt: true, email: true, phone: true, ownerMembershipId: true,
        activities: {
          where: { deletedAt: null, occurredAt: { lte: now } },
          select: { occurredAt: true }, orderBy: { occurredAt: 'desc' }, take: 1,
        },
        contacts: {
          where: { deletedAt: null },
          select: { id: true, fullName: true, isPrimary: true, email: true, phone: true },
          orderBy: [{ isPrimary: 'desc' }, { fullName: 'asc' }, { id: 'asc' }], take: 5,
        },
        _count: {
          select: {
            tasks: { where: openTasks() }, contacts: { where: { deletedAt: null } },
            incomingRelationships: { where: { deletedAt: null, origin: active } },
            outgoingRelationships: { where: { deletedAt: null, target: active } },
          },
        },
      },
    })
    if (!record) throw new NotFoundException()
    const where = { customerId: id, workspaceId: context.workspaceId }
    const overdue = await this.prisma.client.customerTask.count({ where: { ...where, ...openTasks(), dueAt: { lt: now } } })
    const contactAvailable = Boolean(record.email || record.phone) || await this.prisma.client.contact.count({
      where: { customerId: id, deletedAt: null, OR: [{ email: { notIn: [''] } }, { phone: { notIn: [''] } }] },
    }) > 0
    const external = canReadTransactions ? await this.prisma.client.customerExternalIdentity.groupBy({
      by: ['sourceKey', 'sourceLabel'], where, _max: { syncedAt: true },
      orderBy: [{ sourceLabel: 'asc' }, { sourceKey: 'asc' }], take: 100,
    }) : []
    const lastInteraction = record.activities[0]?.occurredAt ?? null
    const recent = lastInteraction !== null && lastInteraction >= cutoff
    const segments: CustomerSegment[] = []
    if (record.createdAt >= cutoff && record.createdAt <= now) segments.push('NEW')
    if (recent) segments.push('ENGAGED')
    if (overdue || (record.createdAt < cutoff && !recent)) segments.push('NEEDS_FOLLOW_UP')
    if (!record.ownerMembershipId) segments.push('UNASSIGNED')

    return {
      segments, evaluatedAt: now, lastInteraction,
      counts: { contacts: record._count.contacts, openTasks: record._count.tasks, overdue,
        relationships: record._count.incomingRelationships + record._count.outgoingRelationships },
      contacts: record.contacts,
      score: healthScore({ now, lastInteraction, overdue, openTasks: record._count.tasks,
        hasOwner: Boolean(record.ownerMembershipId), hasContact: contactAvailable }),
      sources: external.map(({ sourceKey, sourceLabel, _max }) => ({ key: sourceKey, label: sourceLabel, syncedAt: _max.syncedAt })),
      transactionsStatus: !canReadTransactions ? 'RESTRICTED' : external.length ? 'LINKED' : 'NOT_CONNECTED',
    }
  }

  async timeline(context: WorkspaceContext, id: string, query: TimelineQuery) {
    const client = this.prisma.client
    await ensureCustomer(client, context, id)
    const canRead = (kind: TimelineKind) => allows(context.role, timelinePermissions[kind], context.deniedPermissions)
    if (query.kind && !canRead(query.kind)) throw new NotFoundException()
    const [time, key] = query.after?.split('~') ?? []
    const cursor = time ? new Date(time) : null
    if (cursor && (!Number.isFinite(cursor.getTime()) || cursor.toISOString() !== time)) throw new BadRequestException()
    const workspaceId = context.workspaceId
    const branches = [
      ['ACTIVITY', Prisma.sql`SELECT 'ACTIVITY' AS kind, a.id, a.occurred_at AS at, a.subject::text AS title,
        a.type::text AS detail, NULL::text AS source, NULL::text AS "externalReference", NULL::text AS amount, NULL::text AS currency
        FROM customer_activities a WHERE a.customer_id = ${id}::uuid AND a.deleted_at IS NULL`],
      ['NOTE', Prisma.sql`SELECT 'NOTE', n.id, n.created_at, left(n.body, 160), NULL, NULL, NULL, NULL, NULL
        FROM customer_notes n WHERE n.customer_id = ${id}::uuid AND n.deleted_at IS NULL`],
      ['TASK_CREATED', Prisma.sql`SELECT 'TASK_CREATED', t.id, t.created_at, t.title, t.status::text, NULL, NULL, NULL, NULL
        FROM customer_tasks t WHERE t.customer_id = ${id}::uuid AND t.workspace_id = ${workspaceId}::uuid AND t.deleted_at IS NULL`],
      ['TASK_COMPLETED', Prisma.sql`SELECT 'TASK_COMPLETED', t.id, t.completed_at, t.title, NULL, NULL, NULL, NULL, NULL
        FROM customer_tasks t WHERE t.customer_id = ${id}::uuid AND t.workspace_id = ${workspaceId}::uuid AND t.deleted_at IS NULL
          AND t.status = 'COMPLETED' AND t.completed_at IS NOT NULL`],
      ['MERGE', Prisma.sql`SELECT 'MERGE', m.id, m.created_at, c.name, c.code, NULL, NULL, NULL, NULL
        FROM customer_merge_records m JOIN lineage l ON l.id = m.primary_id
        JOIN customers c ON c.id = m.source_id AND c.workspace_id = m.workspace_id
        WHERE m.workspace_id = ${workspaceId}::uuid`],
      ['TRANSACTION', Prisma.sql`SELECT 'TRANSACTION', t.id, t.occurred_at, t.label, NULL,
        e.source_label, t.external_transaction_id, t.amount::text, t.currency
        FROM customer_external_transactions t JOIN customer_external_identities e ON e.id = t.identity_id AND e.workspace_id = t.workspace_id
        WHERE e.customer_id = ${id}::uuid AND e.workspace_id = ${workspaceId}::uuid`],
    ] as const
    const selected = branches.filter(([kind]) => canRead(kind) && (!query.kind || query.kind === kind))
    const rows = await client.$queryRaw<Event[]>`
      WITH RECURSIVE lineage(id) AS (
        SELECT ${id}::uuid
        UNION
        SELECT m.source_id FROM customer_merge_records m JOIN lineage l ON m.primary_id = l.id
        WHERE m.workspace_id = ${workspaceId}::uuid
      ), events(kind, id, at, title, detail, source, "externalReference", amount, currency) AS (
        ${Prisma.join(selected.map(([, statement]) => statement), ' UNION ALL ')}
      ), keyed AS (SELECT *, kind || ':' || id::text AS key FROM events)
      SELECT * FROM keyed
      ${cursor ? Prisma.sql`WHERE (at, key) < (${cursor}::timestamptz, ${key})` : Prisma.empty}
      ORDER BY at DESC, key DESC LIMIT ${size + 1}
    `
    const items = rows.slice(0, size)
    const last = items.at(-1)
    return { items, nextCursor: rows.length > size && last ? `${last.at.toISOString()}~${last.key}` : null }
  }

  async relationships(context: WorkspaceContext, id: string, after?: string) {
    const client = this.prisma.client
    const customerId = id.toLowerCase()
    await ensureCustomer(client, context, customerId)
    const rows = await client.customerRelationship.findMany({
      where: { ...customerRelationshipScope(context.workspaceId, customerId), origin: active, target: active,
        ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: 'asc' }, take: size + 1,
      select: { id: true, kind: true, origin: { select: customerLink }, target: { select: customerLink } },
    })
    const items = rows.slice(0, size).map(({ id: linkId, kind, origin, target }) => ({
      id: linkId, kind, customer: origin.id === customerId ? target : origin,
      direction: kind === 'REFERS' ? origin.id === customerId ? 'OUTGOING' : 'INCOMING' : 'BOTH',
    }))
    return { items, nextCursor: rows.length > size ? items[size - 1].id : null }
  }

  addRelationship(context: WorkspaceContext, id: string, input: CreateRelationshipInput) {
    const target = input.targetId.toLowerCase()
    const origin = id.toLowerCase()
    if (origin === target) throw new BadRequestException()
    const pair = { ...relationshipPair(origin, target, input.kind), workspaceId: context.workspaceId, kind: input.kind }
    return this.prisma.transaction(async (tx) => {
      const count = await tx.customer.count({ where: { ...customerScope(context.actorId, context.workspaceId, writeRoles),
        mergedIntoId: null, id: { in: [origin, target] } } })
      if (count !== 2) throw new NotFoundException()
      const where = { workspaceId_originId_targetId_kind: pair }
      const existing = await tx.customerRelationship.findUnique({ where, select: { deletedAt: true } })
      if (existing && !existing.deletedAt) throw new ConflictException()
      const record = await tx.customerRelationship.upsert({ where, create: pair, update: { deletedAt: null } })
      await recordAudit(tx, context, { action: existing ? 'RESTORE' : 'CREATE', entityType: 'customer_relationship',
        entityId: record.id, customerId: origin, before: null, after: { type: input.kind, targetId: target } })
      return { id: record.id }
    }).catch(mapConflict)
  }

  async removeRelationship(context: WorkspaceContext, id: string, relationshipId: string) {
    await this.prisma.transaction(async (tx) => {
      await ensureCustomer(tx, context, id)
      const where = { ...customerRelationshipScope(context.workspaceId, id.toLowerCase()), id: relationshipId,
        origin: { ...active, workspace: customerScope(context.actorId, context.workspaceId, writeRoles).workspace } }
      const removed = await tx.customerRelationship.updateMany({ where, data: { deletedAt: new Date() } })
      if (!removed.count) throw new NotFoundException()
      await recordAudit(tx, context, { action: 'SOFT_DELETE', entityType: 'customer_relationship',
        entityId: relationshipId, customerId: id, before: { active: true }, after: { active: false } })
    }).catch(mapConflict)
  }
}
