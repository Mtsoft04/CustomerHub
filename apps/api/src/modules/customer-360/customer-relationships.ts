import type { Prisma } from '../../generated/prisma/client.js'
import type { CustomerRelationshipKind } from '../../generated/prisma/enums.js'

export function relationshipPair(originId: string, targetId: string, kind: CustomerRelationshipKind) {
  if (kind === 'REFERS' || originId < targetId) return { originId, targetId }
  return { originId: targetId, targetId: originId }
}

export function customerRelationshipScope(workspaceId: string, customerId: string) {
  return { workspaceId, deletedAt: null, OR: [{ originId: customerId }, { targetId: customerId }] }
}

export async function transfer360Records(tx: Prisma.TransactionClient, workspaceId: string, sourceId: string, primaryId: string) {
  const links = await tx.customerRelationship.findMany({
    where: customerRelationshipScope(workspaceId, sourceId),
    select: { id: true, kind: true, originId: true, targetId: true, createdAt: true },
  })
  const transferred = links.flatMap((link) => {
    const originId = link.originId === sourceId ? primaryId : link.originId
    const targetId = link.targetId === sourceId ? primaryId : link.targetId
    return originId === targetId ? [] : [{ ...relationshipPair(originId, targetId, link.kind), workspaceId, kind: link.kind, createdAt: link.createdAt }]
  })
  if (transferred.length) {
    // A deleted duplicate can be reactivated by a live relationship from the merged profile.
    await tx.$executeRaw`
      INSERT INTO customer_relationships(workspace_id, origin_id, target_id, kind, created_at)
      SELECT ${workspaceId}::uuid, e."originId", e."targetId", e.kind::customer_relationship_kind, min(e."createdAt")
      FROM jsonb_to_recordset(${JSON.stringify(transferred)}::jsonb)
        AS e("originId" uuid, "targetId" uuid, kind text, "createdAt" timestamptz)
      GROUP BY e."originId", e."targetId", e.kind
      ON CONFLICT ON CONSTRAINT customer_relationship_pair_key DO UPDATE SET deleted_at = NULL
      WHERE customer_relationships.deleted_at IS NOT NULL
    `
  }
  if (links.length) {
    await tx.customerRelationship.updateMany({ where: customerRelationshipScope(workspaceId, sourceId), data: { deletedAt: new Date() } })
  }
  const external = await tx.customerExternalIdentity.updateMany({ where: { workspaceId, customerId: sourceId }, data: { customerId: primaryId } })
  return { relationships: transferred.length, externalIdentities: external.count }
}
