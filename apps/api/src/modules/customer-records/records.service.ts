import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import { CustomerTaskStatus, WorkspaceRole } from '../../generated/prisma/enums.js'
import { recordAudit } from '../audit/audit.service.js'
import { archiveRoles, customerScope, workspaceScope, writeRoles } from '../customers/customer-access.js'
import { activeMembership } from '../workspaces/workspace-access.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import type { CreateNoteInput, CreateTaskInput, TaskQuery, UpdateNoteInput, UpdateTaskInput } from './records.dto.js'

const pageSize = 25
const noteSelect = {
  id: true, body: true, isPinned: true, createdAt: true, updatedAt: true,
  author: { select: { id: true, displayName: true } },
} satisfies Prisma.CustomerNoteSelect
const taskSelect = {
  id: true, title: true, description: true, status: true, priority: true, dueAt: true, completedAt: true,
  createdAt: true, updatedAt: true,
  creator: { select: { id: true, displayName: true } },
  contact: { select: { id: true, fullName: true, deletedAt: true } },
  assignee: { select: { id: true, user: { select: { id: true, displayName: true } } } },
} satisfies Prisma.CustomerTaskSelect

function page<T extends { id: string }>(rows: T[]) {
  return { items: rows.slice(0, pageSize), nextCursor: rows.length > pageSize ? rows[pageSize - 1].id : null }
}

async function mutation<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') throw new NotFoundException()
      if (['P2003', 'P2034'].includes(error.code)) throw new ConflictException()
    }
    throw error
  }
}

function scoped(context: WorkspaceContext, customerId: string, roles?: WorkspaceRole[]) {
  return { id: customerId, ...customerScope(context.actorId, context.workspaceId, roles) }
}
function isAdmin(context: WorkspaceContext) {
  return context.role === WorkspaceRole.OWNER || context.role === WorkspaceRole.ADMIN
}

function taskResponse<T extends { contact: { id: string; fullName: string; deletedAt: Date | null } | null }>(task: T) {
  const { contact, ...data } = task
  return {
    ...data,
    contact: contact && !contact.deletedAt ? { id: contact.id, fullName: contact.fullName } : null,
  }
}

@Injectable()
export class CustomerRecordsService {
  constructor(private readonly prisma: PrismaService) {}

  private async checkCustomer(db: Prisma.TransactionClient, context: WorkspaceContext, customerId: string, roles?: WorkspaceRole[]) {
    const record = await db.customer.findUnique({ where: scoped(context, customerId, roles), select: { id: true } })
    if (!record) throw new NotFoundException()
  }

  async notes(context: WorkspaceContext, customerId: string, after?: string) {
    const db = this.prisma.client
    await this.checkCustomer(db, context, customerId)
    const where = { customerId, deletedAt: null, customer: scoped(context, customerId) }
    const anchor = after ? await db.customerNote.findUnique({ where: { id: after, ...where }, select: { isPinned: true, id: true } }) : null
    if (after && !anchor) throw new NotFoundException()
    return page(await db.customerNote.findMany({
      where: {
        ...where,
        OR: anchor ? [
          { isPinned: anchor.isPinned, id: { gt: anchor.id } },
          ...(anchor.isPinned ? [{ isPinned: false }] : []),
        ] : undefined,
      },
      orderBy: [{ isPinned: 'desc' }, { id: 'asc' }], take: pageSize + 1, select: noteSelect,
    }))
  }

  createNote(context: WorkspaceContext, customerId: string, input: CreateNoteInput) {
    return mutation(this.prisma.transaction(async (tx) => {
      await this.checkCustomer(tx, context, customerId, writeRoles)
      const after = await tx.customerNote.create({
        data: { ...input, customerId, authorId: context.actorId }, select: noteSelect,
      })
      await recordAudit(tx, context, { action: 'CREATE', entityType: 'note', entityId: after.id, customerId, before: null, after })
      return after
    }))
  }

  updateNote(context: WorkspaceContext, customerId: string, id: string, input: UpdateNoteInput) {
    return mutation(this.prisma.transaction(async (tx) => {
      const where = {
        id, customerId, deletedAt: null,
        OR: [
          { customer: scoped(context, customerId, archiveRoles) },
          { authorId: context.actorId, customer: scoped(context, customerId, [WorkspaceRole.MEMBER]) },
        ],
      }
      const before = await tx.customerNote.findUniqueOrThrow({ where, select: noteSelect })
      const after = await tx.customerNote.update({ where, data: input, select: noteSelect })
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'note', entityId: id, customerId, before, after })
      return after
    }))
  }

  async tasks(context: WorkspaceContext, customerId: string, query: TaskQuery) {
    const db = this.prisma.client
    await this.checkCustomer(db, context, customerId)
    const rows = await db.customerTask.findMany({
      where: {
        customerId, workspaceId: context.workspaceId, deletedAt: null, customer: scoped(context, customerId),
        id: query.after ? { gt: query.after } : undefined, status: query.status,
      },
      select: taskSelect, orderBy: { id: 'asc' }, take: pageSize + 1,
    })
    return page(rows.map(taskResponse))
  }

  async assignees(context: WorkspaceContext, customerId: string, after?: string) {
    await this.checkCustomer(this.prisma.client, context, customerId)
    return page(await this.prisma.client.workspaceMember.findMany({
      where: {
        workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId),
        id: after ? { gt: after } : undefined,
        userId: isAdmin(context) ? undefined : context.actorId,
        disabledAt: null, user: { status: 'ACTIVE' },
      },
      select: { id: true, user: { select: { id: true, displayName: true } } }, orderBy: { id: 'asc' }, take: pageSize + 1,
    }))
  }

  private async taskChanges(tx: Prisma.TransactionClient, context: WorkspaceContext, customerId: string, input: UpdateTaskInput,
    before?: { status: CustomerTaskStatus; completedAt: Date | null }) {
    if (input.assigneeId) {
      const membership = await tx.workspaceMember.findFirst({
        where: {
          id: input.assigneeId, workspaceId: context.workspaceId,
          disabledAt: null, user: { status: 'ACTIVE' },
        },
        select: { userId: true },
      })
      if (!membership) throw new NotFoundException()
      if (membership.userId !== context.actorId) await this.checkCustomer(tx, context, customerId, archiveRoles)
    }
    if (input.contactId) {
      const contact = await tx.contact.findFirst({
        where: { id: input.contactId, customerId, deletedAt: null, customer: scoped(context, customerId) },
        select: { id: true },
      })
      if (!contact) throw new NotFoundException()
    }

    const dueAt = input.dueAt ? new Date(input.dueAt) : input.dueAt
    if (dueAt instanceof Date && !Number.isFinite(dueAt.getTime())) throw new BadRequestException()
    const completedAt = input.status === undefined ? undefined
      : input.status !== CustomerTaskStatus.COMPLETED ? null : before?.completedAt ?? new Date()
    return { ...input, dueAt, completedAt }
  }

  createTask(context: WorkspaceContext, customerId: string, input: CreateTaskInput) {
    return mutation(this.prisma.transaction(async (tx) => {
      await this.checkCustomer(tx, context, customerId, writeRoles)
      const changes = await this.taskChanges(tx, context, customerId, input)
      const after = await tx.customerTask.create({
        data: {
          ...changes, title: input.title, customerId, workspaceId: context.workspaceId, creatorId: context.actorId,
        },
        select: taskSelect,
      })
      await recordAudit(tx, context, { action: 'CREATE', entityType: 'task', entityId: after.id, customerId, before: null, after })
      return taskResponse(after)
    }))
  }

  updateTask(context: WorkspaceContext, customerId: string, id: string, input: UpdateTaskInput) {
    return mutation(this.prisma.transaction(async (tx) => {
      const where = {
        id, customerId, workspaceId: context.workspaceId, deletedAt: null,
        OR: [
          { customer: scoped(context, customerId, archiveRoles) },
          { creatorId: context.actorId, customer: scoped(context, customerId, [WorkspaceRole.MEMBER]) },
          { assignee: activeMembership(context.actorId), customer: scoped(context, customerId, [WorkspaceRole.MEMBER]) },
        ],
      }
      const before = await tx.customerTask.findUniqueOrThrow({ where, select: taskSelect })
      const changes = await this.taskChanges(tx, context, customerId, input, before)
      const after = await tx.customerTask.update({ where, data: changes, select: taskSelect })
      await recordAudit(tx, context, {
        action: before.status !== after.status ? 'STATUS_CHANGE' : before.assignee?.id !== after.assignee?.id ? 'ASSIGN' : 'UPDATE',
        entityType: 'task', entityId: id, customerId, before, after,
      })
      return taskResponse(after)
    }))
  }

  async archive(context: WorkspaceContext, customerId: string, id: string, type: 'note' | 'task') {
    await mutation(this.prisma.transaction(async (tx) => {
      const where = { id, customerId, deletedAt: null, customer: scoped(context, customerId, archiveRoles) }
      const data = { deletedAt: new Date() }
      if (type === 'note') await tx.customerNote.update({ where, data, select: { id: true } })
      else await tx.customerTask.update({ where, data, select: { id: true } })
      await recordAudit(tx, context, { action: 'SOFT_DELETE', entityType: type, entityId: id, customerId, before: null, after: data })
    }))
  }
}
