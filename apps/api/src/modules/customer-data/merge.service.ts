import { notifyAssignment } from '../notifications/notification-events.js'
import { customerRelationshipScope, transfer360Records } from '../customer-360/customer-relationships.js'
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import { recordAudit } from '../audit/audit.service.js'
import { archiveRoles, customerScope, workspaceScope } from '../customers/customer-access.js'
import { customerSelect } from '../customers/customers.service.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import type { MergeCustomersInput, MergePreviewInput } from './data.dto.js'
import { columns } from './spreadsheets.js'

const mergeFields = columns.filter((field) => field !== 'code')
const mergeSelect = { ...customerSelect, ownerMembershipId: true } as const
type MergeCustomer = Prisma.CustomerGetPayload<{ select: typeof mergeSelect }>

function activeCustomers(context: WorkspaceContext) {
  return { ...customerScope(context.actorId, context.workspaceId, archiveRoles), mergedIntoId: null }
}

async function loadPair(tx: Prisma.TransactionClient, context: WorkspaceContext, input: MergePreviewInput) {
  if (input.primaryId === input.sourceId) throw new BadRequestException()
  const rows = await tx.customer.findMany({
    where: { ...activeCustomers(context), id: { in: [input.primaryId, input.sourceId] } }, select: mergeSelect,
  })
  const primary = rows.find((row) => row.id === input.primaryId)
  const source = rows.find((row) => row.id === input.sourceId)
  if (!primary || !source) throw new NotFoundException()
  return { primary, source }
}

function movedDetails(primary: MergeCustomer, source: MergeCustomer) {
  return mergeFields.filter((field) => source[field] !== null && source[field] !== primary[field])
    .map((field) => ({ field, primary: primary[field], source: source[field], useSource: primary[field] === null }))
}

@Injectable()
export class CustomerMergeService {
  constructor(private readonly prisma: PrismaService) {}

  preview(context: WorkspaceContext, input: MergePreviewInput) {
    return this.prisma.transaction(async (tx) => {
      const { primary, source } = await loadPair(tx, context, input)
      const related = { customerId: source.id }
      const counts = {
        contacts: await tx.contact.count({ where: related }),
        activities: await tx.customerActivity.count({ where: related }),
        notes: await tx.customerNote.count({ where: related }),
        tasks: await tx.customerTask.count({ where: related }),
        attachments: await tx.customerAttachment.count({ where: related }),
        classifications: await tx.customerClassificationAssignment.count({ where: related }),
        customFields: await tx.customFieldValue.count({ where: related }),
        reminders: await tx.workflowReminder.count({ where: { ...related, workspaceId: context.workspaceId } }),
        opportunities: await tx.salesOpportunity.count({ where: { ...related, workspaceId: context.workspaceId } }),
        relationships: await tx.customerRelationship.count({ where: customerRelationshipScope(context.workspaceId, source.id) }),
        externalIdentities: await tx.customerExternalIdentity.count({ where: { workspaceId: context.workspaceId, customerId: source.id } }),
      }
      return { primary, source, counts, differences: movedDetails(primary, source),
        copiesOwnerWhenUnassigned: !primary.ownerMembershipId && Boolean(source.ownerMembershipId),
      }
    })
  }

  async execute(context: WorkspaceContext, input: MergeCustomersInput) {
    if (input.primaryId === input.sourceId || input.useSourceFields?.includes('code')) throw new BadRequestException()
    try {
      return await this.prisma.transaction(async (tx) => {
        const { actorId, workspaceId } = context
        const existing = await tx.customerMergeRecord.findUnique({
          where: { sourceId: input.sourceId, workspaceId, workspace: workspaceScope(actorId, archiveRoles) },
          select: { primaryId: true, result: true },
        })
        if (existing) {
          if (existing.primaryId !== input.primaryId) throw new ConflictException()
          return existing.result
        }

        const { primary, source } = await loadPair(tx, context, input)
        if (primary.version !== input.primaryVersion || source.version !== input.sourceVersion) throw new ConflictException()
        const differences = movedDetails(primary, source)
        const useSource = new Set(input.useSourceFields ?? differences.filter((change) => change.useSource).map((change) => change.field))
        const copied = differences.filter(({ field }) => useSource.has(field))
        if (copied.length !== useSource.size) throw new BadRequestException()
        const fields = Object.fromEntries(copied.map(({ field, source }) => [field, source]))

        const owner = !primary.ownerMembershipId && source.ownerMembershipId ? await tx.workspaceMember.findUnique({
          where: { id: source.ownerMembershipId, workspaceId, disabledAt: null, user: { status: 'ACTIVE' } }, select: { id: true },
        }) : null
        const current = await tx.customer.update({
          where: { ...activeCustomers(context), id: primary.id, version: primary.version },
          data: { ...fields, ownerMembershipId: owner?.id, updatedById: actorId, version: { increment: 1 } }, select: mergeSelect,
        })
        if (owner) await notifyAssignment(tx, { workspaceId, customerId: current.id, membershipId: owner.id,
          title: current.name, version: current.version })
        const related = { customerId: source.id }
        const destination = { customerId: primary.id }
        await tx.notification.updateMany({ where: { ...related, workspaceId }, data: destination })
        const taskLinks = await tx.customerTask.findMany({
          where: { ...related, workspaceId, contactId: { not: null } }, select: { id: true, contactId: true },
        })
        if (taskLinks.length) {
          await tx.customerTask.updateMany({ where: { ...related, workspaceId, contactId: { not: null } }, data: { contactId: null } })
        }
        if (await tx.contact.findFirst({ where: { ...destination, deletedAt: null, isPrimary: true }, select: { id: true } })) {
          await tx.contact.updateMany({ where: { ...related, deletedAt: null, isPrimary: true }, data: { isPrimary: false } })
        }
        const counts = {
          contacts: (await tx.contact.updateMany({ where: related, data: destination })).count,
          activities: (await tx.customerActivity.updateMany({ where: related, data: destination })).count,
          notes: (await tx.customerNote.updateMany({ where: related, data: destination })).count,
          tasks: (await tx.customerTask.updateMany({ where: { ...related, workspaceId }, data: destination })).count,
          attachments: (await tx.customerAttachment.updateMany({ where: related, data: destination })).count,
        }
        if (taskLinks.length) {
          await tx.$executeRaw`
            UPDATE customer_tasks AS task SET contact_id = links."contactId"
            FROM jsonb_to_recordset(${JSON.stringify(taskLinks)}::jsonb) AS links(id uuid, "contactId" uuid)
            WHERE task.id = links.id AND task.workspace_id = ${workspaceId}::uuid AND task.customer_id = ${primary.id}::uuid
          `
        }
        const existingSource = await tx.customerClassificationAssignment.findFirst({
          where: { ...destination, workspaceId, kind: 'SOURCE' }, select: { classificationId: true },
        })
        const classifications = await tx.customerClassificationAssignment.findMany({
          where: { ...related, workspaceId }, select: { classificationId: true, kind: true },
        })
        const transferred = await tx.customerClassificationAssignment.createMany({
          data: classifications.filter((item) => item.kind !== 'SOURCE' || !existingSource)
            .map((item) => ({ ...item, ...destination, workspaceId })),
          skipDuplicates: true,
        })
        const values = await tx.customFieldValue.findMany({ where: { ...related, workspaceId } })
        const customFields = await tx.customFieldValue.createMany({
          data: values.map(({ definitionId, value }) => ({ definitionId, value: value ?? Prisma.JsonNull, ...destination, workspaceId })),
          skipDuplicates: true,
        })

        const reminders = await tx.workflowReminder.updateMany({ where: { ...related, workspaceId }, data: destination })
        const opportunities = await tx.salesOpportunity.updateMany({
          where: { ...related, workspaceId }, data: { ...destination, version: { increment: 1 } },
        })
        const extended = await transfer360Records(tx, workspaceId, source.id, primary.id)
        const archived = await tx.customer.update({
          where: { ...activeCustomers(context), id: source.id, version: source.version },
          data: { deletedAt: new Date(), deletedById: actorId, updatedById: actorId, mergedIntoId: primary.id, version: { increment: 1 } },
          select: { ...customerSelect, mergedIntoId: true },
        })
        const result = { primaryId: primary.id, sourceId: source.id, counts: { ...counts, ...extended, reminders: reminders.count, opportunities: opportunities.count, classifications: transferred.count, customFields: customFields.count }, copiedFields: copied.map(({ field }) => field), copiedOwner: Boolean(owner) }
        await tx.customerMergeRecord.create({ data: { primaryId: primary.id, sourceId: source.id, actorId, workspaceId, result } })
        await recordAudit(tx, context, { action: 'MERGE', entityType: 'customer', entityId: primary.id, customerId: primary.id, before: primary, after: { ...current, sourceId: source.id } })
        await recordAudit(tx, context, { action: 'MERGE', entityType: 'customer', entityId: source.id, customerId: source.id, before: source, after: archived })
        return result
      }, 60_000)
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') throw new NotFoundException()
        if (['P2002', 'P2003', 'P2034'].includes(error.code)) throw new ConflictException()
      }
      throw error
    }
  }
}
