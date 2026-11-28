import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common'
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import type { IntegrationSource } from '../../generated/prisma/client.js'
import { recordAudit } from '../audit/audit.service.js'
import { archiveRoles, customerScope, workspaceScope } from '../customers/customer-access.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import { IntegrationConnectors, isPull } from './integration-connectors.js'
import { canonicalRow, IntegrationError, objectRows, readMapping, transactionFingerprint, type CanonicalRow, type InputRow, type TransactionValue } from './integration-data.js'
import type { EditSourceInput, ResolveInput, SourceInput } from './integration.dto.js'

const sourceSelect = { id: true, name: true, kind: true, profile: true, mapping: true, enabled: true,
  intervalMinutes: true, nextRunAt: true, createdAt: true } as const

const runSelect = { id: true, trigger: true, outcome: true, processed: true, conflicts: true,
  errorCode: true, startedAt: true, finishedAt: true } as const
const transactionSelect = { id: true, label: true, occurredAt: true, amount: true, currency: true } as const
const leaseDuration = 180_000
const tickDelay = 30_000
type Trigger = 'MANUAL' | 'FILE' | 'WEBHOOK' | 'SCHEDULE'
type Issue = { code: string; incoming?: CanonicalRow; baseline?: string }

function digest(value: string) { return createHash('sha256').update(value).digest('hex') }
function nextRun(minutes: number | null | undefined, now = new Date()) {
  return minutes ? new Date(now.getTime() + minutes * 60_000) : null
}
function apiConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code)) throw new ConflictException()
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw new NotFoundException()
  throw error
}
function config(input: SourceInput) {
  const name = input.name?.trim()
  if (!name || typeof (input.enabled ?? true) !== 'boolean' || (!isPull(input.kind) && (input.intervalMinutes != null || input.profile))) {
    throw new BadRequestException()
  }
  try {
    return { name, mapping: readMapping(input.mapping), enabled: input.enabled ?? true,
      intervalMinutes: input.intervalMinutes ?? null, nextRunAt: input.enabled === false ? null : nextRun(input.intervalMinutes) }
  } catch (error) {
    if (error instanceof IntegrationError) throw new BadRequestException()
    throw error
  }
}

function customerTransactionData(workspaceId: string, identityId: string, { occurredAt, ...row }: TransactionValue) {
  return { ...row, workspaceId, identityId, occurredAt: new Date(occurredAt) }
}

@Injectable()
export class IntegrationService implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer?: ReturnType<typeof setInterval>
  private ticking = false
  private readonly logger = new Logger(IntegrationService.name)

  constructor(private readonly prisma: PrismaService, private readonly connectors: IntegrationConnectors) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return
    this.timer = setInterval(() => { void this.tick().catch(() => { this.logger.error('Integration scheduler could not read due sources') }) }, tickDelay)
    this.timer.unref()
  }
  onApplicationShutdown() { clearInterval(this.timer) }

  async list(context: WorkspaceContext, after?: string) {
    const rows = await this.prisma.client.integrationSource.findMany({
      where: { workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId, archiveRoles), ...(after ? { id: { gt: after } } : {}) },
      take: 21, orderBy: { id: 'asc' }, select: sourceSelect,
    })
    return { items: rows.slice(0, 20), nextCursor: rows.length > 20 ? rows[19].id : null }
  }

  profiles(context: WorkspaceContext) { return this.connectors.profiles(context.workspaceId) }

  async create(context: WorkspaceContext, input: SourceInput) {
    if (isPull(input.kind) && !this.connectors.profiles(context.workspaceId).some(({ key, kind }) => key === input.profile && kind === input.kind)) {
      throw new BadRequestException()
    }
    const values = config(input)
    const token = input.kind === 'WEBHOOK' ? randomBytes(32).toString('base64url') : null
    return this.prisma.transaction(async (tx) => {
      const workspace = await tx.workspace.findFirst({
        where: { id: context.workspaceId, ...workspaceScope(context.actorId, archiveRoles) }, select: { id: true },
      })
      if (!workspace) throw new NotFoundException()
      const source = await tx.integrationSource.create({
        data: { ...values, workspaceId: workspace.id, kind: input.kind, profile: input.profile ?? null, webhookHash: token ? digest(token) : null },
        select: sourceSelect,
      })
      await recordAudit(tx, context, { action: 'CREATE', entityType: 'integration_source', entityId: source.id, customerId: null,
        before: null, after: { name: source.name, type: source.kind, enabled: source.enabled } })
      return { source, token }
    }).catch(apiConflict)
  }

  private requiredSource(context: WorkspaceContext, id: string) {
    return this.prisma.client.integrationSource.findFirst({
      where: { id, workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId, archiveRoles) },
    }).then((value) => {
      if (!value) throw new NotFoundException()
      return value
    })
  }

  async edit(context: WorkspaceContext, id: string, input: EditSourceInput) {
    return this.prisma.transaction(async (tx) => {
      const source = await tx.integrationSource.findFirst({
        where: { id, workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId, archiveRoles) },
      })
      if (!source) throw new NotFoundException()
      const values = config({
        name: input.name ?? source.name, kind: source.kind, mapping: input.mapping ?? source.mapping as Record<string, unknown>,
        profile: source.profile ?? undefined, enabled: input.enabled ?? source.enabled,
        intervalMinutes: input.intervalMinutes === undefined ? source.intervalMinutes : input.intervalMinutes,
      })
      const changes = await tx.integrationSource.updateMany({
        where: { id, workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId, archiveRoles),
          OR: [{ leaseUntil: null }, { leaseUntil: { lte: new Date() } }] },
        data: values,
      })
      if (!changes.count) throw new ConflictException()
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'integration_source', entityId: id, customerId: null,
        before: { name: source.name, enabled: source.enabled, intervalMinutes: source.intervalMinutes },
        after: { name: values.name, enabled: values.enabled, intervalMinutes: values.intervalMinutes } })
      return tx.integrationSource.findUniqueOrThrow({ where: { id }, select: sourceSelect })
    }).catch(apiConflict)
  }

  async rotate(context: WorkspaceContext, id: string) {
    const token = randomBytes(32).toString('base64url')
    return this.prisma.transaction(async (tx) => {
      const change = await tx.integrationSource.updateMany({
        where: { id, kind: 'WEBHOOK', workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId, archiveRoles) },
        data: { webhookHash: digest(token) },
      })
      if (!change.count) throw new NotFoundException()
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'integration_source', entityId: id, customerId: null,
        before: null, after: { credentialRotated: true } })
      return { token }
    }).catch(apiConflict)
  }

  async history(context: WorkspaceContext, id: string, after?: string) {
    await this.requiredSource(context, id)
    const where = { workspaceId: context.workspaceId, sourceId: id }
    const anchor = after ? await this.prisma.client.integrationRun.findUnique({ where: { ...where, id: after },
      select: { id: true, startedAt: true } }) : null
    if (after && !anchor) throw new NotFoundException()
    const result = await this.prisma.client.integrationRun.findMany({
      where: { ...where, OR: anchor ? [{ startedAt: { lt: anchor.startedAt } },
        { startedAt: anchor.startedAt, id: { lt: anchor.id } }] : undefined },
      take: 21, orderBy: [{ startedAt: 'desc' }, { id: 'desc' }], select: runSelect,
    })
    return { items: result.slice(0, 20), nextCursor: result.length > 20 ? result[19].id : null }
  }

  async conflicts(context: WorkspaceContext, sourceId: string, runId: string) {
    await this.requiredSource(context, sourceId)
    const result = await this.prisma.client.integrationRun.findUnique({
      where: { id: runId, sourceId, workspaceId: context.workspaceId },
      select: { issues: { orderBy: { rowNumber: 'asc' }, select: {
        id: true, rowNumber: true, code: true, incoming: true, resolution: true, resolvedAt: true,
      } } },
    })
    if (!result) throw new NotFoundException()
    if (!result.issues.some(({ code }) => code === 'TRANSACTION_CHANGED')) return result.issues
    const current = await this.prisma.client.$queryRaw<{ id: string; label: string; occurredAt: Date; amount: string | null; currency: string | null }[]>`
      SELECT issue.id, t.label, t.occurred_at AS "occurredAt", t.amount::text AS amount, t.currency
      FROM integration_conflicts issue
      JOIN customer_external_identities i ON i.workspace_id = issue.workspace_id
        AND i.source_key = ${sourceId} AND i.external_customer_id = issue.incoming->>'externalCustomerId'
      JOIN customer_external_transactions t ON t.identity_id = i.id AND t.workspace_id = i.workspace_id
        AND t.external_transaction_id = issue.incoming->'transaction'->>'externalTransactionId'
      WHERE issue.workspace_id = ${context.workspaceId}::uuid AND issue.run_id = ${runId}::uuid
        AND issue.code = 'TRANSACTION_CHANGED'
    `
    const snapshots = new Map(current.map(({ id, ...row }) => [id, row]))
    return result.issues.map((issue) => ({ ...issue, current: snapshots.get(issue.id) ?? null }))
  }

  async pull(context: WorkspaceContext, id: string) {
    const source = await this.requiredSource(context, id)
    if (!isPull(source.kind) || !source.profile) throw new BadRequestException()
    return this.run(source, 'MANUAL', context.actorId, () => this.pullRows(source), context)
  }

  async upload(context: WorkspaceContext, id: string, file?: { originalname: string; buffer: Buffer }) {
    const source = await this.requiredSource(context, id)
    if (source.kind !== 'FILE' || !file) throw new BadRequestException()
    return this.run(source, 'FILE', context.actorId, () => this.connectors.file(file.originalname, file.buffer), context)
  }

  async webhook(id: string, token: string | undefined, body: unknown) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new NotFoundException()
    const source = await this.prisma.client.integrationSource.findFirst({ where: { id, kind: 'WEBHOOK', enabled: true } })
    if (!source?.webhookHash || !timingSafeEqual(Buffer.from(source.webhookHash, 'hex'), Buffer.from(digest(token), 'hex'))) {
      throw new NotFoundException()
    }
    return this.run(source, 'WEBHOOK', null, async () => objectRows(body))
  }

  private pullRows(source: IntegrationSource) {
    if (!isPull(source.kind) || !source.profile) throw new IntegrationError('INVALID_CONNECTOR_CONFIG')
    return this.connectors.pull(source.workspaceId, source.profile, source.kind, readMapping(source.mapping as Record<string, unknown>))
  }

  async tick() {
    if (this.ticking) return
    this.ticking = true
    try {
      const now = new Date()
      await this.prisma.client.integrationRun.updateMany({
        where: { outcome: 'RUNNING', source: { leaseUntil: { lte: now } } },
        data: { outcome: 'FAILED', errorCode: 'LEASE_EXPIRED', finishedAt: now },
      })
      const sources = await this.prisma.client.integrationSource.findMany({
        where: { enabled: true, nextRunAt: { lte: now }, OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] },
        take: 5, orderBy: [{ nextRunAt: 'asc' }, { id: 'asc' }],
      })
      for (const source of sources) await this.run(source, 'SCHEDULE', null, () => this.pullRows(source)).catch(() => undefined)
    } finally {
      this.ticking = false
    }
  }

  private async run(source: IntegrationSource, trigger: Trigger, actorId: string | null, load: () => Promise<InputRow[]>, context?: WorkspaceContext) {
    const now = new Date()
    const token = randomUUID()
    const identity = { id: source.id, workspaceId: source.workspaceId }
    const started = await this.prisma.transaction(async (tx) => {
      const lock = await tx.integrationSource.updateMany({
        where: { ...identity, enabled: true, OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
          ...(trigger === 'SCHEDULE' ? { nextRunAt: { lte: now } } : {}),
          ...(trigger === 'WEBHOOK' ? { webhookHash: source.webhookHash } : {}),
          ...(context ? { workspace: workspaceScope(context.actorId, archiveRoles) } : {}),
          mapping: { equals: source.mapping ?? Prisma.JsonNull },
          name: source.name, intervalMinutes: source.intervalMinutes },
        data: { leaseToken: token, leaseUntil: new Date(now.getTime() + leaseDuration), nextRunAt: nextRun(source.intervalMinutes, now) },
      })
      if (!lock.count) throw new ConflictException()
      await tx.integrationRun.updateMany({ where: { workspaceId: source.workspaceId, sourceId: source.id, outcome: 'RUNNING' },
        data: { outcome: 'FAILED', errorCode: 'LEASE_EXPIRED', finishedAt: now } })
      return tx.integrationRun.create({ data: { workspaceId: source.workspaceId, sourceId: source.id, trigger, outcome: 'RUNNING', actorId } })
    }).catch(apiConflict)

    try {
      const rows = await load()
      const mapping = readMapping(source.mapping as Record<string, unknown>)
      return await this.prisma.transaction(async (tx) => {
        const lock = await tx.integrationSource.updateMany({ where: { ...identity, leaseToken: token, leaseUntil: { gt: new Date() } },
          data: { leaseUntil: new Date(Date.now() + leaseDuration) } })
        if (!lock.count) throw new IntegrationError('LEASE_EXPIRED')
        let conflicts = 0
        for (const [index, row] of rows.entries()) {
          let issue: Issue | undefined
          let normalized: CanonicalRow | null = null
          try { normalized = canonicalRow(row, mapping) }
          catch (error) {
            if (!(error instanceof IntegrationError)) throw error
            issue = { code: error.code }
          }
          if (normalized) issue = await this.applyRow(tx, source, normalized, now)
          if (!issue) continue
          conflicts++
          await tx.integrationConflict.create({ data: {
            runId: started.id, workspaceId: source.workspaceId, rowNumber: index + 1,
            code: issue.code, incoming: issue.incoming ?? Prisma.DbNull, baseline: issue.baseline,
          } })
        }
        return tx.integrationRun.update({ where: { id: started.id }, select: runSelect,
          data: { outcome: conflicts ? 'WITH_ISSUES' : 'COMPLETED', processed: rows.length - conflicts,
            conflicts, finishedAt: new Date() } })
      }, 120_000)
    } catch (error) {
      const errorCode = error instanceof IntegrationError ? error.code : 'SYNC_FAILED'
      const finished = await this.prisma.client.integrationRun.updateMany({
        where: { id: started.id, outcome: 'RUNNING' }, data: { outcome: 'FAILED', errorCode, finishedAt: new Date() },
      }).catch(() => null)
      if (!finished) throw new ServiceUnavailableException()
      return this.prisma.client.integrationRun.findUniqueOrThrow({ where: { id: started.id }, select: runSelect })
    } finally {
      await this.prisma.client.integrationSource.updateMany({
        where: { ...identity, leaseToken: token }, data: { leaseToken: null, leaseUntil: null },
      }).catch(() => undefined)
    }
  }

  private async hasMergedAlias(tx: Prisma.TransactionClient, workspaceId: string, code: string, canonicalId: string) {
    const rows = await tx.$queryRaw<{ matches: boolean }[]>`
      WITH RECURSIVE aliases(id) AS (
        SELECT ${canonicalId}::uuid
        UNION
        SELECT c.id FROM customers c JOIN aliases a ON c.merged_into_id = a.id
        WHERE c.workspace_id = ${workspaceId}::uuid
      )
      SELECT EXISTS (
        SELECT 1 FROM customers c JOIN aliases a ON c.id = a.id
        WHERE c.workspace_id = ${workspaceId}::uuid AND c.code = ${code}
      ) AS matches
    `
    return rows[0]?.matches ?? false
  }

  private async applyRow(tx: Prisma.TransactionClient, source: IntegrationSource, row: CanonicalRow, syncedAt: Date): Promise<Issue | undefined> {
    const workspaceId = source.workspaceId
    const unique = { workspaceId, sourceKey: source.id, externalCustomerId: row.externalCustomerId }
    const where = { workspaceId_sourceKey_externalCustomerId: unique }
    const prior = await tx.customerExternalIdentity.findUnique({ where, select: { id: true, customerId: true } })
    const customer = await tx.customer.findFirst({ where: { workspaceId, code: row.customerCode, deletedAt: null, mergedIntoId: null }, select: { id: true } })
    const canonical = !customer && prior ? await tx.customer.findFirst({
      where: { id: prior.customerId, workspaceId, deletedAt: null, mergedIntoId: null }, select: { id: true },
    }) : null
    const customerId = customer?.id ?? (canonical && await this.hasMergedAlias(tx, workspaceId, row.customerCode, canonical.id) ? canonical.id : null)
    if (!customerId) return { code: 'CUSTOMER_NOT_FOUND', incoming: row }
    if (prior && prior.customerId !== customerId) return { code: 'IDENTITY_CONFLICT', incoming: row }
    if (prior && row.transaction) {
      const existing = await tx.customerExternalTransaction.findUnique({
        where: { identityId_externalTransactionId: { identityId: prior.id, externalTransactionId: row.transaction.externalTransactionId } },
        select: transactionSelect,
      })
      if (existing && transactionFingerprint(existing) !== transactionFingerprint(row.transaction)) {
        return { code: 'TRANSACTION_CHANGED', incoming: row, baseline: transactionFingerprint(existing) }
      }
    }
    const identity = await tx.customerExternalIdentity.upsert({
      where, create: { ...unique, customerId, sourceLabel: source.name, syncedAt },
      update: { sourceLabel: source.name, syncedAt }, select: { id: true },
    })
    if (row.transaction) {
      const data = customerTransactionData(workspaceId, identity.id, row.transaction)
      await tx.customerExternalTransaction.upsert({
        where: { identityId_externalTransactionId: { identityId: identity.id, externalTransactionId: row.transaction.externalTransactionId } },
        create: data, update: {},
      })
    }
    return undefined
  }

  async resolve(context: WorkspaceContext, sourceId: string, runId: string, id: string, decision: ResolveInput['decision']) {
    await this.requiredSource(context, sourceId)
    return this.prisma.transaction(async (tx) => {
      const { workspaceId } = context
      const issue = await tx.integrationConflict.findFirst({
        where: { id, workspaceId, runId, run: { sourceId, workspaceId, source: { workspace: workspaceScope(context.actorId, archiveRoles) } } },
      })
      if (!issue) throw new NotFoundException()
      if (issue.resolution) throw new ConflictException()
      if (decision === 'ACCEPT_INCOMING') {
        const row = issue.incoming as CanonicalRow | null
        if (issue.code !== 'TRANSACTION_CHANGED' || !row?.transaction || !issue.baseline) throw new BadRequestException()
        const identity = await tx.customerExternalIdentity.findFirst({
          where: { workspaceId, sourceKey: sourceId, externalCustomerId: row.externalCustomerId,
            customer: { ...customerScope(context.actorId, workspaceId, archiveRoles), mergedIntoId: null } },
          select: { id: true, customerId: true, customer: { select: { code: true } } },
        })
        if (!identity || (identity.customer.code !== row.customerCode
          && !await this.hasMergedAlias(tx, workspaceId, row.customerCode, identity.customerId))) throw new ConflictException()
        const transaction = await tx.customerExternalTransaction.findFirst({
          where: { workspaceId, identityId: identity.id, externalTransactionId: row.transaction.externalTransactionId }, select: transactionSelect,
        })
        if (!transaction || transactionFingerprint(transaction) !== issue.baseline) throw new ConflictException()
        await tx.customerExternalTransaction.update({
          where: { id: transaction.id, workspaceId }, data: customerTransactionData(workspaceId, identity.id, row.transaction),
        })
        await tx.customerExternalIdentity.update({ where: { id: identity.id, workspaceId }, data: { syncedAt: new Date() } })
      }
      await tx.integrationConflict.update({
        where: { id, workspaceId, resolution: null }, data: { resolution: decision, resolvedBy: context.actorId, resolvedAt: new Date() },
      })
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'integration_conflict', entityId: id, customerId: null,
        before: null, after: { type: decision } })
    }).catch(apiConflict)
  }
}
