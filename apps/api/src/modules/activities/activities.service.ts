import { recordAudit } from '../audit/audit.service.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import { randomUUID } from 'node:crypto'
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { isUUID } from 'class-validator'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import { WorkspaceRole } from '../../generated/prisma/enums.js'
import { archiveRoles, customerScope, writeRoles } from '../customers/customer-access.js'
import type { ActivityQuery, CreateActivityInput, UpdateActivityInput } from './activities.dto.js'

const pageSize = 25

const activitySelect = {
  id: true, type: true, subject: true, notes: true, occurredAt: true, updatedAt: true, createdAt: true, contactId: true, responsibleId: true,
  contact: { select: { id: true, fullName: true } },
  responsible: { select: { id: true, user: { select: { displayName: true } } } },
  author: { select: { id: true, displayName: true } },
} satisfies Prisma.CustomerActivitySelect

function parseDate(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) {
    throw new BadRequestException()
  }
  return date
}

function cursorFilter(cursor?: string): Prisma.CustomerActivityWhereInput | undefined {
  if (!cursor) return undefined

  const [value, id, extra] = cursor.split('~')
  if (!value || !id || extra !== undefined || !isUUID(id)) throw new BadRequestException()
  const occurredAt = parseDate(value)
  if (occurredAt.toISOString() !== value) throw new BadRequestException()

  return { OR: [{ occurredAt: { lt: occurredAt } }, { occurredAt, id: { lt: id } }] }
}

async function write<T>(operation: Promise<T>): Promise<T> {
  try {
    return await operation
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      throw new NotFoundException()
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2034', 'P2003'].includes(error.code)) throw new ConflictException()
    throw error
  }
}

@Injectable()
export class ActivitiesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, workspaceId: string, customerId: string, query: ActivityQuery) {
    const from = query.from ? parseDate(query.from) : undefined
    const to = query.to ? parseDate(query.to) : undefined
    if (from && to && from >= to) throw new BadRequestException()
    const customer = await this.prisma.client.customer.findUnique({
      where: { id: customerId, ...customerScope(userId, workspaceId) },
      select: {
        activities: {
          where: { deletedAt: null, type: query.type, AND: [{ occurredAt: { gte: from, lt: to } }, cursorFilter(query.after) ?? {}] },
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          take: pageSize + 1,
          select: activitySelect,
        },
      },
    })
    if (!customer) throw new NotFoundException()

    const items = customer.activities.slice(0, pageSize)
    const last = items.at(-1)
    return {
      items,
      nextCursor: last && customer.activities.length > pageSize ? `${last.occurredAt.toISOString()}~${last.id}` : null,
    }
  }

  create(context: WorkspaceContext, customerId: string, input: CreateActivityInput) {
    const id = randomUUID()
    return write(this.prisma.transaction(async (tx) => {
      await tx.customer.findUniqueOrThrow({
        where: { id: customerId, ...customerScope(context.actorId, context.workspaceId, writeRoles) }, select: { id: true },
      })
      await this.checkLinks(tx, context, customerId, input)
      const record = await tx.customerActivity.create({
        data: {
          id, customerId, workspaceId: context.workspaceId, authorId: context.actorId, type: input.type,
          subject: input.subject, notes: input.notes || null, occurredAt: parseDate(input.occurredAt),
          contactId: input.contactId, responsibleId: input.responsibleId,
        },
        select: activitySelect,
      })
      await recordAudit(tx, context, { action: 'CREATE', entityType: 'activity', entityId: id, customerId, before: null, after: record })
      return record
    }))
  }

  update(context: WorkspaceContext, customerId: string, id: string, input: UpdateActivityInput) {
    const { actorId, workspaceId } = context
    const where = {
      id,
      customerId,
      deletedAt: null,
      OR: [
        { customer: customerScope(actorId, workspaceId, archiveRoles) },
        { authorId: actorId, customer: customerScope(actorId, workspaceId, [WorkspaceRole.MEMBER]) },
      ],
    }
    return write(this.prisma.transaction(async (tx) => {
      const before = await tx.customerActivity.findUniqueOrThrow({ where, select: activitySelect })
      await this.checkLinks(tx, context, customerId, input)
      const after = await tx.customerActivity.update({
        where,
        data: {
          workspaceId, contactId: input.contactId, responsibleId: input.responsibleId,
          type: input.type,
          subject: input.subject,
          notes: input.notes === undefined ? undefined : input.notes || null,
          occurredAt: input.occurredAt === undefined ? undefined : parseDate(input.occurredAt),
        },
        select: activitySelect,
      })
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'activity', entityId: id, customerId, before, after })
      return after
    }))
  }

  private async checkLinks(tx: Prisma.TransactionClient, context: WorkspaceContext, customerId: string, input: UpdateActivityInput) {
    if (input.contactId && !await tx.contact.findFirst({
      where: { id: input.contactId, customerId, deletedAt: null }, select: { id: true },
    })) throw new NotFoundException()
    if (input.responsibleId && !await tx.workspaceMember.findFirst({
      where: {
        id: input.responsibleId, workspaceId: context.workspaceId, disabledAt: null, user: { status: 'ACTIVE' },
        userId: context.role === 'MEMBER' ? context.actorId : undefined,
      }, select: { id: true },
    })) throw new NotFoundException()
  }

  async archive(context: WorkspaceContext, customerId: string, id: string) {
    await write(this.prisma.transaction(async (tx) => {
      const after = await tx.customerActivity.update({
        where: { id, customerId, deletedAt: null, customer: customerScope(context.actorId, context.workspaceId, archiveRoles) },
        data: { deletedAt: new Date() },
        select: { deletedAt: true },
      })
      await recordAudit(tx, context, { action: 'SOFT_DELETE', entityType: 'activity', entityId: id, customerId, before: null, after })
    }))
  }
}
