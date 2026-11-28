import { enqueueWorkflows } from '../workflows/workflow-config.js'
import { segmentConditions } from './customer-segments.js'
import { allows } from '../workspaces/workspace-permissions.js'
import { validateFieldValue } from '../customer-settings/field-values.js'
import { recordAudit } from '../audit/audit.service.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import { randomUUID } from 'node:crypto'
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import type { WorkspaceRole } from '../../generated/prisma/enums.js'
import { archiveRoles, customerScope, workspaceScope, writeRoles } from './customer-access.js'
import type { BulkCustomersInput, ContactDuplicateInput, CreateContactInput, CreateCustomerInput, CustomerQuery, UpdateContactInput, UpdateCustomerInput } from './customers.dto.js'

const pageSize = 50

export const customerSelect = {
  id: true, code: true, name: true, type: true, status: true, email: true, phone: true, taxCode: true,
  website: true, address: true, description: true, createdAt: true, updatedAt: true, deletedAt: true, version: true,
  legalName: true, tradingName: true, registrationNumber: true, industry: true, companySize: true,
  billingAddress: true, country: true, province: true, district: true, postalCode: true,
} satisfies Prisma.CustomerSelect

const customerListSelect = {
  ...customerSelect,
  owner: { select: { user: { select: { displayName: true } } } },
  classifications: {
    where: { kind: { in: ['GROUP', 'SOURCE'] } },
    select: { classification: { select: { kind: true, name: true } } },
    orderBy: { classification: { name: 'asc' } },
  },
} satisfies Prisma.CustomerSelect

const contactSelect = {
  id: true, fullName: true, email: true, phone: true, position: true, isPrimary: true,
  department: true, secondaryPhone: true, notes: true,
  createdAt: true, updatedAt: true,
} satisfies Prisma.ContactSelect

function paginate<T extends { id: string }>(rows: T[]) {
  const items = rows.slice(0, pageSize)
  return { items, nextCursor: rows.length > pageSize ? items[pageSize - 1].id : null }
}

function contactScope(userId: string, workspaceId: string, customerId: string, roles?: WorkspaceRole[]) {
  return { customerId, deletedAt: null, customer: customerScope(userId, workspaceId, roles) }
}

async function write<T>(operation: Promise<T>): Promise<T> {
  try {
    return await operation
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') throw new NotFoundException()
      if (error.code === 'P2002' || error.code === 'P2034') throw new ConflictException()
    }
    throw error
  }
}

function dateRange(from?: string, to?: string) {
  const read = (value: string) => {
    const date = new Date(value)
    if (!Number.isFinite(date.getTime()) || (value.includes('T') && !/(Z|[+-]\d{2}:?\d{2})$/.test(value))) {
      throw new BadRequestException()
    }
    return date
  }
  const gte = from ? read(from) : undefined
  const lt = to ? read(to) : undefined
  if (gte && lt && gte >= lt) throw new BadRequestException()
  return gte || lt ? { gte, lt } : undefined
}

function foldName(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim()
}

function pattern(value: string) {
  return value.replace(/[\\%_]/g, '\\$&')
}

export function customerFilters(query: CustomerQuery): Prisma.CustomerWhereInput {
  const term = query.q ? pattern(query.q) : undefined
  const folded = query.q ? foldName(query.q) : undefined
  const normalizedName = folded ? { contains: pattern(folded) } : undefined
  const digits = query.q && /^[+() .\d-]+$/.test(query.q) ? query.q.replace(/\D/g, '') : ''
  const match = term ? { contains: term, mode: 'insensitive' as const } : undefined
  const classifications: Prisma.CustomerWhereInput[] = [
    ...(query.groupId ? [{ classifications: { some: { kind: 'GROUP' as const, classificationId: query.groupId } } }] : []),
    ...(query.sourceId ? [{ classifications: { some: { kind: 'SOURCE' as const, classificationId: query.sourceId } } }] : []),
    ...(query.tagId ? [{ classifications: { some: { kind: 'TAG' as const, classificationId: query.tagId } } }] : []),
  ]
  return {
    AND: query.segment ? [...classifications, segmentConditions(new Date())[query.segment]] : classifications,
    ownerMembershipId: query.unassigned ? null : query.ownerMembershipId,
    status: query.status,
    type: query.type,
    industry: query.industry ? { contains: pattern(query.industry), mode: 'insensitive' } : undefined,
    email: query.missingEmail === 'true' ? null : query.missingEmail === 'false' ? { not: null } : undefined,
    phone: query.missingPhone === 'true' ? null : query.missingPhone === 'false' ? { not: null } : undefined,
    createdAt: dateRange(query.createdFrom, query.createdTo),
    updatedAt: dateRange(query.updatedFrom, query.updatedTo),
    OR: match ? [
      { name: match }, { code: match }, { legalName: match }, { tradingName: match }, { email: match },
      { phone: match }, { taxCode: match }, { contacts: { some: { deletedAt: null, fullName: match } } },
      ...(normalizedName ? [{ searchName: normalizedName }, { searchLegalName: normalizedName }, { searchTradingName: normalizedName },
        { contacts: { some: { deletedAt: null, searchName: normalizedName } } }] : []),
      ...(digits.length >= 3 ? [{ searchPhone: { contains: digits } },
        { contacts: { some: { deletedAt: null, searchPhone: { contains: digits } } } }] : []),
    ] : undefined,
  }
}

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, workspaceId: string, query: CustomerQuery, trash = false, context?: WorkspaceContext) {
    const workspaceFilter = workspaceScope(userId, trash ? archiveRoles : undefined)
    const workspace = await this.prisma.client.workspace.findUnique({
      where: { id: workspaceId, ...workspaceFilter }, select: { id: true },
    })
    if (!workspace) throw new NotFoundException()

    const where = await this.filteredCustomers(userId, workspaceId, query, trash, context)
    const totalItems = await this.prisma.client.customer.count({ where })
    const paged = query.page !== undefined || query.pageSize !== undefined || query.sort !== undefined || query.direction !== undefined
    if (paged) {
      if (query.after) throw new BadRequestException()
      const size = query.pageSize ?? 25
      const totalPages = Math.ceil(totalItems / size)
      const page = Math.min(query.page ?? 1, Math.max(1, totalPages))
      const direction = query.direction ?? 'desc'
      const orderBy: Prisma.CustomerOrderByWithRelationInput = query.sort === 'owner'
        ? { owner: { user: { displayName: direction } } }
        : { [query.sort ?? 'createdAt']: direction }
      const items = await this.prisma.client.customer.findMany({
        where, orderBy: [orderBy, { id: 'asc' }], skip: (page - 1) * size, take: size, select: customerListSelect,
      })
      return { items, nextCursor: null, page, pageSize: size, totalItems, totalPages }
    }

    const rows = await this.prisma.client.customer.findMany({
      where: { ...where, id: query.after ? { gt: query.after } : undefined },
      orderBy: { id: 'asc' }, take: pageSize + 1, select: customerListSelect,
    })
    return { ...paginate(rows), totalItems }
  }

  async filteredCustomers(userId: string, workspaceId: string, query: CustomerQuery, trash = false, context?: WorkspaceContext): Promise<Prisma.CustomerWhereInput> {
    const filters = customerFilters(query)
    if (context) {
      const permitted = (permission: Parameters<typeof allows>[1]) => allows(context.role, permission, context.deniedPermissions)
      if ((query.segment === 'ENGAGED' || query.segment === 'NEEDS_FOLLOW_UP') && !permitted('activities.read')) throw new NotFoundException()
      if (query.segment === 'NEEDS_FOLLOW_UP' && !permitted('tasks.read')) throw new NotFoundException()
      if (!permitted('contacts.read')) filters.OR = filters.OR?.filter((condition) => !condition.contacts)
    }
    const custom = await this.customFieldFilter(workspaceId, query)
    return {
      AND: custom ? [filters, custom] : [filters],
      workspaceId, workspace: workspaceScope(userId, trash ? archiveRoles : undefined),
      deletedAt: trash ? { not: null } : null, mergedIntoId: null,
    }
  }

  private async customFieldFilter(workspaceId: string, query: CustomerQuery): Promise<Prisma.CustomerWhereInput | undefined> {
    if (!query.customFieldId && query.customFieldQuery === undefined) return undefined
    if (!query.customFieldId || query.customFieldQuery === undefined) throw new BadRequestException()
    const definition = await this.prisma.client.customFieldDefinition.findUnique({
      where: { id: query.customFieldId, workspaceId, archivedAt: null },
      select: { id: true, type: true, options: true, validation: true, defaultValue: true },
    })
    if (!definition) throw new NotFoundException()
    const raw = query.customFieldQuery
    if (definition.type === 'NUMBER' && raw.trim() === '') throw new BadRequestException()
    if (definition.type === 'BOOLEAN' && !['true', 'false'].includes(raw)) throw new BadRequestException()
    if (definition.type === 'MULTI_SELECT') throw new BadRequestException()
    const input = definition.type === 'NUMBER' ? Number(raw) : definition.type === 'BOOLEAN' ? raw === 'true' : raw
    const value = validateFieldValue(definition, input)
    const field = { definitionId: definition.id }
    const explicit = { customFieldValues: { some: { ...field, value: { equals: value } } } }
    return definition.defaultValue === value ? { OR: [explicit, { customFieldValues: { none: field } }] } : explicit
  }

  async get(userId: string, workspaceId: string, customerId: string, includeContacts = true) {
    const customer = await this.prisma.client.customer.findUnique({
      where: { id: customerId, ...customerScope(userId, workspaceId) },
      select: {
        ...customerSelect,
        owner: customerListSelect.owner,
        classifications: { select: { classification: { select: { id: true, name: true, kind: true } } } },
        contacts: includeContacts ? { where: { deletedAt: null, isPrimary: true }, take: 1, select: { fullName: true, email: true, phone: true } } : false,
      },
    })
    if (!customer) throw new NotFoundException()
    const { contacts, classifications, ...profile } = customer
    return { ...profile, primaryContact: contacts?.[0] ?? null, classifications: classifications.map((entry) => entry.classification) }
  }

  async overview(context: WorkspaceContext, customerId: string) {
    const read = (permission: Parameters<typeof allows>[1]) => allows(context.role, permission, context.deniedPermissions)
    const customer = await this.prisma.client.customer.findUnique({
      where: { id: customerId, ...customerScope(context.actorId, context.workspaceId) },
      select: {
        id: true,
        activities: read('activities.read') ? {
          where: { deletedAt: null }, take: 3, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          select: { id: true, subject: true, occurredAt: true },
        } : false,
        notes: read('notes.read') ? {
          where: { deletedAt: null }, take: 3, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { id: true, body: true },
        } : false,
        tasks: read('tasks.read') ? {
          where: { deletedAt: null, status: { in: ['TODO', 'IN_PROGRESS'] } }, take: 3,
          orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { id: 'desc' }],
          select: { id: true, title: true, dueAt: true },
        } : false,
      },
    })
    if (!customer) throw new NotFoundException()
    const fields = await this.prisma.client.customFieldDefinition.findMany({
      where: { workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId), archivedAt: null },
      orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }], take: 5,
      select: { id: true, name: true, defaultValue: true, values: {
        where: { customerId, customer: customerScope(context.actorId, context.workspaceId) },
        select: { value: true }, take: 1,
      } },
    })
    return {
      activities: customer.activities ?? [], notes: customer.notes ?? [], tasks: customer.tasks ?? [],
      fields: fields.map((field) => ({ id: field.id, name: field.name, value: field.values[0]?.value ?? field.defaultValue })),
    }
  }

  create(context: WorkspaceContext, input: CreateCustomerInput) {
    const { actorId, workspaceId } = context
    return write(this.prisma.transaction(async (tx) => {
      const workspace = await tx.workspace.update({
        where: { id: workspaceId, ...workspaceScope(actorId, writeRoles) },
        data: { customers: { create: { ...input, createdById: actorId, updatedById: actorId } } },
        select: { customers: { where: { code: input.code }, select: customerSelect } },
      })
      const record = workspace.customers[0]
      await recordAudit(tx, context, {
        action: 'CREATE', entityType: 'customer', entityId: record.id, customerId: record.id, before: null, after: record,
      })
      await enqueueWorkflows(tx, workspaceId, [{
        trigger: 'CUSTOMER_CREATED', key: `customer-created:${record.id}`, customerId: record.id, status: record.status, type: record.type,
      }])
      return record
    }))
  }

  update(context: WorkspaceContext, customerId: string, input: UpdateCustomerInput) {
    const where = { id: customerId, ...customerScope(context.actorId, context.workspaceId, writeRoles) }
    return write(this.prisma.transaction(async (tx) => {
      const before = await tx.customer.findUniqueOrThrow({ where, select: customerSelect })
      const { version, ...changes } = input
      if (version !== undefined && version !== before.version) throw new ConflictException()
      const after = await tx.customer.update({
        where: { ...where, version: before.version },
        data: { ...changes, updatedById: context.actorId, version: { increment: 1 } },
        select: customerSelect,
      })
      await recordAudit(tx, context, {
        action: before.status !== after.status ? 'STATUS_CHANGE' : 'UPDATE',
        entityType: 'customer', entityId: customerId, customerId, before, after,
      })
      if (before.status !== after.status) await enqueueWorkflows(tx, context.workspaceId, [{
        trigger: 'CUSTOMER_STATUS_CHANGED', key: `customer-status:${customerId}:${after.version}`,
        customerId, status: after.status, type: after.type,
      }])
      return after
    }))
  }

  async archive(context: WorkspaceContext, customerId: string) {
    await write(this.prisma.transaction(async (tx) => {
      const after = await tx.customer.update({
        where: { id: customerId, ...customerScope(context.actorId, context.workspaceId, archiveRoles) },
        data: { deletedAt: new Date(), deletedById: context.actorId, updatedById: context.actorId, version: { increment: 1 } },
        select: { deletedAt: true },
      })
      await recordAudit(tx, context, {
        action: 'SOFT_DELETE', entityType: 'customer', entityId: customerId, customerId, before: null, after,
      })
    }))
  }

  async restore(context: WorkspaceContext, customerId: string) {
    await this.bulk(context, { ids: [customerId], action: 'RESTORE' })
  }

  bulk(context: WorkspaceContext, input: BulkCustomersInput) {
    if (input.action === 'STATUS' && !input.status) throw new BadRequestException()
    const where = {
      id: { in: input.ids },
      workspaceId: context.workspaceId,
      workspace: workspaceScope(context.actorId, archiveRoles),
      deletedAt: input.action === 'RESTORE' ? { not: null } : null,
      mergedIntoId: null,
    } satisfies Prisma.CustomerWhereInput

    return write(this.prisma.transaction(async (tx) => {
      const records = await tx.customer.findMany({
        where, select: { id: true, status: true, type: true, deletedAt: true, version: true },
      })
      if (records.length !== input.ids.length) throw new NotFoundException()

      const changes = input.action === 'STATUS'
        ? { status: input.status }
        : input.action === 'RESTORE'
          ? { deletedAt: null, deletedById: null }
          : { deletedAt: new Date(), deletedById: context.actorId }

      const updated = await tx.customer.updateMany({
        where, data: { ...changes, updatedById: context.actorId, version: { increment: 1 } },
      })
      if (updated.count !== records.length) throw new ConflictException()

      for (const { id, ...before } of records) {
        await recordAudit(tx, context, {
          action: input.action === 'RESTORE' ? 'RESTORE' : input.action === 'DELETE' ? 'SOFT_DELETE' : 'BULK_UPDATE',
          entityType: 'customer', entityId: id, customerId: id, before,
          after: { ...before, ...changes, version: before.version + 1 },
        })
      }
      if (input.action === 'STATUS' && input.status) {
        const status = input.status
        await enqueueWorkflows(tx, context.workspaceId, records.filter((row) => row.status !== status).map((row) => ({
          trigger: 'CUSTOMER_STATUS_CHANGED', key: `customer-status:${row.id}:${row.version + 1}`,
          customerId: row.id, type: row.type, status,
        })))
      }
      return { processed: updated.count }
    }))
  }

  async listContacts(userId: string, workspaceId: string, customerId: string, after?: string, trash = false) {
    const customer = await this.prisma.client.customer.findUnique({
      where: { id: customerId, ...customerScope(userId, workspaceId, trash ? archiveRoles : undefined) },
      select: {
        contacts: {
          where: { deletedAt: trash ? { not: null } : null, id: after ? { gt: after } : undefined },
          orderBy: { id: 'asc' },
          take: pageSize + 1,
          select: contactSelect,
        },
      },
    })
    if (!customer) throw new NotFoundException()
    return paginate(customer.contacts)
  }

  async getContact(userId: string, workspaceId: string, customerId: string, contactId: string) {
    const contact = await this.prisma.client.contact.findUnique({
      where: { id: contactId, ...contactScope(userId, workspaceId, customerId) },
      select: contactSelect,
    })
    if (!contact) throw new NotFoundException()
    return contact
  }

  createContact(context: WorkspaceContext, customerId: string, input: CreateContactInput) {
    const id = randomUUID()
    return write(this.prisma.transaction(async (tx) => {
      const customer = await tx.customer.update({
        where: { id: customerId, ...customerScope(context.actorId, context.workspaceId, writeRoles) },
        data: { contacts: { create: { ...input, id } } },
        select: { contacts: { where: { id }, select: contactSelect } },
      })
      const record = customer.contacts[0]
      await recordAudit(tx, context, {
        action: 'CREATE', entityType: 'contact', entityId: id, customerId, before: null, after: record,
      })
      return record
    }))
  }

  updateContact(context: WorkspaceContext, customerId: string, contactId: string, input: UpdateContactInput) {
    const where = { id: contactId, ...contactScope(context.actorId, context.workspaceId, customerId, writeRoles) }
    return write(this.prisma.transaction(async (tx) => {
      const before = await tx.contact.findUniqueOrThrow({ where, select: contactSelect })
      const after = await tx.contact.update({ where, data: input, select: contactSelect })
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'contact', entityId: contactId, customerId, before, after })
      return after
    }))
  }

  async contactDuplicates(context: WorkspaceContext, customerId: string, input: ContactDuplicateInput) {
    const scope = customerScope(context.actorId, context.workspaceId)
    const customer = await this.prisma.client.customer.findUnique({
      where: { id: customerId, ...scope }, select: { id: true },
    })
    if (!customer) throw new NotFoundException()
    const name = input.fullName ? foldName(input.fullName) : ''
    const phone = input.phone?.replace(/\D/g, '') ?? ''
    const where = {
      id: { not: input.excludeId }, ...contactScope(context.actorId, context.workspaceId, customerId),
      OR: [
        ...(name ? [{ searchName: name }] : []),
        ...(input.email ? [{ email: { equals: input.email, mode: 'insensitive' as const } }] : []),
        ...(phone.length >= 5 ? [{ searchPhone: phone }] : []),
      ],
    }
    return this.prisma.client.contact.findMany({ where, select: { id: true, fullName: true }, take: 10 })
  }

  async restoreContact(context: WorkspaceContext, customerId: string, contactId: string) {
    await write(this.prisma.transaction(async (tx) => {
      const scope = { customerId, customer: customerScope(context.actorId, context.workspaceId, archiveRoles) }
      const where = { id: contactId, ...scope, deletedAt: { not: null } }
      const before = await tx.contact.findUniqueOrThrow({ where, select: { isPrimary: true, deletedAt: true } })
      const hasPrimary = before.isPrimary && await tx.contact.count({ where: { ...scope, deletedAt: null, isPrimary: true } }) > 0
      const after = await tx.contact.update({
        where, data: { deletedAt: null, isPrimary: before.isPrimary && !hasPrimary },
        select: { isPrimary: true, deletedAt: true },
      })
      await recordAudit(tx, context, { action: 'RESTORE', entityType: 'contact', entityId: contactId, customerId, before, after })
    }))
  }

  async archiveContact(context: WorkspaceContext, customerId: string, contactId: string) {
    await write(this.prisma.transaction(async (tx) => {
      const after = await tx.contact.update({
        where: { id: contactId, ...contactScope(context.actorId, context.workspaceId, customerId, archiveRoles) },
        data: { deletedAt: new Date() },
        select: { deletedAt: true },
      })
      await recordAudit(tx, context, {
        action: 'SOFT_DELETE', entityType: 'contact', entityId: contactId, customerId, before: null, after,
      })
    }))
  }
}
