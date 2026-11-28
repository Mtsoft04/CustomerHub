import type { Prisma } from '../../generated/prisma/client.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'

export type AuditAction =
  'CREATE' | 'UPDATE' | 'SOFT_DELETE' | 'RESTORE' | 'ASSIGN' | 'STATUS_CHANGE' | 'BULK_UPDATE' | 'IMPORT' | 'EXPORT' | 'MERGE'

const safeValues = new Set([
  'type', 'status', 'isPrimary', 'isPinned', 'priority', 'version', 'deletedAt', 'completedAt',
  'ownerMembershipId', 'sourceId', 'mergedIntoId',
])
const ignored = new Set(['id', 'createdAt', 'updatedAt', 'deletedById', 'createdById', 'updatedById'])

export function sanitizeChanges(before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
  const fields = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])
  const beforeValues: Prisma.InputJsonObject = {}
  const afterValues: Prisma.InputJsonObject = {}
  const changedFields: string[] = []

  for (const field of fields) {
    if (ignored.has(field)) continue
    const previous = before?.[field] ?? null
    const next = after?.[field] ?? null
    if (JSON.stringify(previous) === JSON.stringify(next)) continue
    changedFields.push(field)
    const safe = (value: unknown): string | number | boolean | null => {
      if (value === null) return null
      if (safeValues.has(field)) {
        if (value instanceof Date) return value.toISOString()
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value
      }
      return '[REDACTED]'
    }
    Object.assign(beforeValues, { [field]: safe(previous) })
    Object.assign(afterValues, { [field]: safe(next) })
  }

  return { before: beforeValues, after: afterValues, changedFields }
}

export function recordAudit(tx: Prisma.TransactionClient, context: WorkspaceContext, event: {
  action: AuditAction
  entityType: string
  entityId: string
  customerId: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}) {
  const snapshots = sanitizeChanges(event.before, event.after)
  return tx.auditLog.create({
    data: {
      workspaceId: context.workspaceId, actorId: context.actorId, requestId: context.requestId,
      action: event.action, entityType: event.entityType, entityId: event.entityId, customerId: event.customerId,
      ...snapshots,
    },
    select: { id: true },
  })
}
