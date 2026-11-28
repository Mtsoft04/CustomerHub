import { notifyAssignment } from '../notifications/notification-events.js'
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import { archiveRoles, customerScope, workspaceScope, writeRoles } from '../customers/customer-access.js'
import { recordAudit } from '../audit/audit.service.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import { validateFieldValue } from './field-values.js'
import type {
  AssignCustomerInput, ClassificationInput, EditFieldDefinitionInput, FieldDefinitionInput, FieldValidationConfig,
  SaveFieldValuesInput, UpdateClassificationInput,
} from './settings.dto.js'

const classificationSelect = { id: true, kind: true, key: true, name: true, description: true, color: true, archivedAt: true } as const
const definitionSelect = {
  id: true, key: true, name: true, description: true, type: true, required: true, defaultValue: true,
  options: true, validation: true, displayOrder: true, archivedAt: true,
} as const
const ownerSelect = { id: true, user: { select: { displayName: true } } } as const

async function write<T>(operation: Promise<T>): Promise<T> {
  try {
    return await operation
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') throw new NotFoundException()
      if (['P2002', 'P2003', 'P2034'].includes(error.code)) throw new ConflictException()
    }
    throw error
  }
}

function paged<T extends { id: string }>(rows: T[]) {
  return { items: rows.slice(0, 50), nextCursor: rows.length > 50 ? rows[49].id : null }
}

@Injectable()
export class CustomerSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async classifications(context: WorkspaceContext, after?: string) {
    return paged(await this.prisma.client.customerClassification.findMany({
      where: {
        workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId),
        id: after ? { gt: after } : undefined,
      },
      select: classificationSelect, orderBy: { id: 'asc' }, take: 51,
    }))
  }

  createClassification(context: WorkspaceContext, { archived, ...input }: ClassificationInput) {
    return write(this.prisma.transaction(async (tx) => {
      await tx.workspace.findUniqueOrThrow({
        where: { id: context.workspaceId, ...workspaceScope(context.actorId, archiveRoles) }, select: { id: true },
      })
      const current = await tx.customerClassification.create({
        data: { ...input, workspaceId: context.workspaceId, archivedAt: archived ? new Date() : null },
        select: classificationSelect,
      })
      await recordAudit(tx, context, { action: 'CREATE', entityType: 'customer_classification', entityId: current.id, customerId: null, before: null, after: current })
      return current
    }))
  }

  updateClassification(context: WorkspaceContext, id: string, { archived, ...input }: UpdateClassificationInput) {
    return write(this.prisma.transaction(async (tx) => {
      const where = { id, workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId, archiveRoles) }
      const before = await tx.customerClassification.findUniqueOrThrow({ where, select: classificationSelect })
      const current = await tx.customerClassification.update({
        where, data: { ...input, archivedAt: archived === undefined ? undefined : archived ? new Date() : null }, select: classificationSelect,
      })
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'customer_classification', entityId: id, customerId: null, before, after: current })
      return current
    }))
  }

  async owners(context: WorkspaceContext, after?: string) {
    return paged(await this.prisma.client.workspaceMember.findMany({
      where: {
        workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId, archiveRoles),
        disabledAt: null, user: { status: 'ACTIVE' }, id: after ? { gt: after } : undefined,
      },
      select: ownerSelect, orderBy: { id: 'asc' }, take: 51,
    }))
  }

  async getClassification(context: WorkspaceContext, customerId: string) {
    const result = await this.prisma.client.customer.findUnique({
      where: { id: customerId, ...customerScope(context.actorId, context.workspaceId) },
      select: { owner: { select: ownerSelect }, classifications: { select: { classification: { select: classificationSelect } } } },
    })
    if (!result) throw new NotFoundException()
    return { owner: result.owner, items: result.classifications.map((entry) => entry.classification) }
  }

  assign(context: WorkspaceContext, ids: string[], input: AssignCustomerInput) {
    const { workspaceId, actorId } = context
    if (input.classificationIds == null && input.ownerMembershipId === undefined) throw new BadRequestException()
    return write(this.prisma.transaction(async (tx) => {
      const customers = await tx.customer.findMany({
        where: { id: { in: ids }, ...customerScope(actorId, workspaceId, archiveRoles) },
        select: { id: true, ownerMembershipId: true, classifications: { select: { classificationId: true } } },
      })
      if (customers.length !== ids.length) throw new NotFoundException()

      if (input.ownerMembershipId) {
        const owner = await tx.workspaceMember.findFirst({
          where: { id: input.ownerMembershipId, workspaceId, disabledAt: null, user: { status: 'ACTIVE' } }, select: { id: true },
        })
        if (!owner) throw new NotFoundException()
      }

      const chosen = input.classificationIds ? await tx.customerClassification.findMany({
        where: { id: { in: input.classificationIds }, workspaceId }, select: { id: true, kind: true, archivedAt: true },
      }) : null
      if (chosen && chosen.length !== input.classificationIds?.length) throw new NotFoundException()
      if (chosen && chosen.filter((item) => item.kind === 'SOURCE').length > 1) throw new BadRequestException()

      for (const customer of customers) {
        const previous = customer.classifications.map((item) => item.classificationId).sort()
        const next = chosen?.map((item) => item.id).sort() ?? previous
        if (chosen) {
          if (chosen.some((item) => item.archivedAt && !previous.includes(item.id))) throw new NotFoundException()
          await tx.customerClassificationAssignment.deleteMany({
            where: { customerId: customer.id, workspaceId, classificationId: { notIn: next } },
          })
          const added = chosen.filter((item) => !previous.includes(item.id))
          if (added.length) await tx.customerClassificationAssignment.createMany({
            data: added.map((item) => ({ customerId: customer.id, workspaceId, classificationId: item.id, kind: item.kind })),
          })
        }

        const current = await tx.customer.update({
          where: { id: customer.id, ...customerScope(actorId, workspaceId, archiveRoles) },
          data: { ownerMembershipId: input.ownerMembershipId, updatedById: actorId, version: { increment: 1 } },
          select: { id: true, name: true, version: true },
        })
        if (input.ownerMembershipId && input.ownerMembershipId !== customer.ownerMembershipId) {
          await notifyAssignment(tx, { workspaceId, customerId: current.id, membershipId: input.ownerMembershipId,
            title: current.name, version: current.version })
        }
        await recordAudit(tx, context, {
          action: 'ASSIGN', entityType: 'customer', entityId: customer.id, customerId: customer.id,
          before: { ownerMembershipId: customer.ownerMembershipId, classificationIds: previous },
          after: { ownerMembershipId: input.ownerMembershipId === undefined ? customer.ownerMembershipId : input.ownerMembershipId, classificationIds: next },
        })
      }
      return { processed: customers.length }
    }))
  }

  async definitions(context: WorkspaceContext, after?: string) {
    return paged(await this.prisma.client.customFieldDefinition.findMany({
      where: { workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId), id: after ? { gt: after } : undefined },
      select: definitionSelect, orderBy: { id: 'asc' }, take: 51,
    }))
  }

  private definitionConfig(type: FieldDefinitionInput['type'], options: string[], required: boolean, value: unknown, validation?: FieldValidationConfig | null) {
    const normalized = options.map((option) => option.trim())
    if (normalized.some((option) => !option) || new Set(normalized).size !== normalized.length) throw new BadRequestException()
    const select = ['SINGLE_SELECT', 'MULTI_SELECT'].includes(type)
    if (select !== Boolean(normalized.length)) throw new BadRequestException()
    if (required && (value == null || value === '' || (Array.isArray(value) && value.length === 0))) throw new BadRequestException()
    const { min, max, maxLength } = validation ?? {}
    const textLimit = type === 'TEXT' ? 250 : type === 'LONG_TEXT' ? 4000 : 0
    if ((min != null || max != null) && type !== 'NUMBER' || min != null && max != null && min > max
      || maxLength != null && (!textLimit || maxLength > textLimit)) throw new BadRequestException()
    const rules = { ...(min != null ? { min } : {}), ...(max != null ? { max } : {}), ...(maxLength != null ? { maxLength } : {}) }
    return {
      options: normalized, required, validation: Object.keys(rules).length ? rules : Prisma.DbNull,
      defaultValue: value == null ? Prisma.DbNull : validateFieldValue({ type, options: normalized, validation: rules }, value),
    }
  }

  createDefinition(context: WorkspaceContext, input: FieldDefinitionInput) {
    return write(this.prisma.transaction(async (tx) => {
      await tx.workspace.findUniqueOrThrow({
        where: { id: context.workspaceId, ...workspaceScope(context.actorId, archiveRoles) }, select: { id: true },
      })
      const { key, name, description, type, displayOrder, archived } = input
      const config = this.definitionConfig(type, input.options ?? [], input.required ?? false, input.defaultValue, input.validation)
      const current = await tx.customFieldDefinition.create({
        data: { workspaceId: context.workspaceId, key, name, description, type, displayOrder, archivedAt: archived ? new Date() : null, ...config },
        select: definitionSelect,
      })
      await recordAudit(tx, context, { action: 'CREATE', entityType: 'custom_field', entityId: current.id, customerId: null, before: null, after: current })
      return current
    }))
  }

  updateDefinition(context: WorkspaceContext, id: string, input: EditFieldDefinitionInput) {
    return write(this.prisma.transaction(async (tx) => {
      const where = { id, workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId, archiveRoles) }
      const before = await tx.customFieldDefinition.findUniqueOrThrow({ where, select: definitionSelect })
      const config = this.definitionConfig(before.type, input.options ?? before.options, input.required ?? before.required,
        input.defaultValue === undefined ? before.defaultValue : input.defaultValue,
        input.validation === undefined ? before.validation as FieldValidationConfig | null : input.validation)
      if (before.options.some((value) => !config.options.includes(value)) &&
        await tx.customFieldValue.count({ where: { workspaceId: context.workspaceId, definitionId: id } })) {
        throw new ConflictException()
      }
      if (input.validation) {
        const { min, max, maxLength } = input.validation
        const incompatible = await tx.$queryRaw<{ exists: boolean }[]>`
          SELECT EXISTS (
            SELECT 1 FROM custom_field_values
            WHERE workspace_id = ${context.workspaceId}::uuid AND definition_id = ${id}::uuid
              AND CASE jsonb_typeof(value)
                WHEN 'number' THEN
                  (value #>> '{}')::numeric < ${min ?? null}::numeric OR (value #>> '{}')::numeric > ${max ?? null}::numeric
                WHEN 'string' THEN length(value #>> '{}') > ${maxLength ?? null}::integer
                ELSE false
              END
          )
        `
        if (incompatible[0]?.exists) throw new ConflictException()
      }
      const { name, description, displayOrder, archived } = input
      const current = await tx.customFieldDefinition.update({
        where, data: { name, description, displayOrder, archivedAt: archived === undefined ? undefined : archived ? new Date() : null, ...config },
        select: definitionSelect,
      })
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'custom_field', entityId: id, customerId: null, before, after: current })
      return current
    }))
  }

  async values(context: WorkspaceContext, customerId: string) {
    const result = await this.prisma.client.customer.findUnique({
      where: { id: customerId, ...customerScope(context.actorId, context.workspaceId) },
      select: { customFieldValues: { select: { definitionId: true, value: true } } },
    })
    if (!result) throw new NotFoundException()
    return result.customFieldValues
  }

  saveValues(context: WorkspaceContext, customerId: string, input: SaveFieldValuesInput) {
    const { workspaceId, actorId } = context
    return write(this.prisma.transaction(async (tx) => {
      await tx.customer.findUniqueOrThrow({ where: { id: customerId, ...customerScope(actorId, workspaceId, writeRoles) }, select: { id: true } })
      const definitions = await tx.customFieldDefinition.findMany({
        where: { workspaceId, id: { in: input.fields.map(({ definitionId }) => definitionId) }, archivedAt: null },
        select: definitionSelect,
      })
      if (definitions.length !== input.fields.length) throw new NotFoundException()
      for (const { definitionId, value } of input.fields) {
        const field = definitions.find(({ id }) => id === definitionId)!
        if (value === null) {
          await tx.customFieldValue.deleteMany({ where: { workspaceId, customerId, definitionId } })
          continue
        }
        const validated = validateFieldValue(field, value)
        if (field.required && (validated === '' || (Array.isArray(validated) && !validated.length))) throw new BadRequestException()
        await tx.customFieldValue.upsert({
          where: { customerId_definitionId: { customerId, definitionId } },
          create: { workspaceId, customerId, definitionId, value: validated }, update: { value: validated },
        })
      }
      await recordAudit(tx, context, {
        action: 'UPDATE', entityType: 'customer', entityId: customerId, customerId,
        before: null, after: { customFieldValues: input.fields.map(({ definitionId }) => definitionId) },
      })
    }))
  }
}
