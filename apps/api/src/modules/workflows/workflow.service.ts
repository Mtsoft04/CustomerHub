import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '../../generated/prisma/client.js'
import { PrismaService } from '../../database/prisma.service.js'
import { defaultStages } from '../sales/sales-stages.js'
import { recordAudit } from '../audit/audit.service.js'
import { archiveRoles, customerScope, workspaceScope, writeRoles } from '../customers/customer-access.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import { canExecuteActions, capture, matches, parseRule, type RuleConditions } from './workflow-config.js'
import type { EditRuleInput, RemindersQuery, RuleInput, RuleStateInput, RunInput } from './workflow.dto.js'

const ruleSelect = { id: true, name: true, trigger: true, conditions: true, actions: true, enabled: true, revision: true } as const
const size = 20
const active = { deletedAt: null, mergedIntoId: null }

function adminScope(context: WorkspaceContext) {
  return { workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId, archiveRoles) }
}

function conflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2025', 'P2034'].includes(error.code)) {
    throw new ConflictException()
  }
  throw error
}

function page<T extends { id: string }>(rows: T[]) {
  return { items: rows.slice(0, size), nextCursor: rows.length > size ? rows[size - 1].id : null }
}

@Injectable()
export class WorkflowService {
  constructor(private readonly prisma: PrismaService) {}

  rules(context: WorkspaceContext) {
    return this.prisma.client.workflowRule.findMany({ where: adminScope(context), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 25, select: ruleSelect })
  }

  async options(context: WorkspaceContext) {
    const members = await this.prisma.client.workspaceMember.findMany({
      where: { ...adminScope(context), disabledAt: null, user: { status: 'ACTIVE' }, role: { not: 'VIEWER' } },
      orderBy: [{ user: { displayName: 'asc' } }, { id: 'asc' }],
      select: { id: true, user: { select: { displayName: true } } },
    })
    const stageRows = await this.prisma.client.salesStage.findMany({
      where: adminScope(context), orderBy: [{ position: 'asc' }, { key: 'asc' }], select: { key: true, name: true },
    })
    return { members, stages: stageRows.length ? stageRows : defaultStages.map(({ key, name }) => ({ key, name })) }
  }

  save(context: WorkspaceContext, input: RuleInput | EditRuleInput, id?: string) {
    return this.prisma.transaction(async (tx) => {
      const where = adminScope(context)
      const before = id ? await tx.workflowRule.findFirst({ where: { id, ...where } }) : null
      if (id && !before) throw new NotFoundException()
      if (before && (!('revision' in input) || before.revision !== input.revision)) throw new ConflictException()
      if (!before) {
        const workspace = await tx.workspace.findFirst({ where: { id: where.workspaceId, ...where.workspace }, select: { id: true } })
        if (!workspace) throw new NotFoundException()
        if (await tx.workflowRule.count({ where: { workspaceId: where.workspaceId } }) >= 25) throw new BadRequestException()
      }
      const name = (input.name ?? before?.name ?? '').trim()
      const trigger = input.trigger ?? before?.trigger
      if (!name || name.includes('\0') || !trigger) throw new BadRequestException()
      const { conditions, actions } = parseRule(trigger, input.conditions ?? before?.conditions ?? {},
        input.actions ?? (before?.actions as unknown[] | undefined) ?? [])
      if (!canExecuteActions(context.role, actions, context.deniedPermissions)) throw new NotFoundException()
      const assignees = [...new Set(actions.flatMap((action) => action.kind === 'ASSIGN_OWNER' ? [action.membershipId] : []))]
      if (assignees.length && await tx.workspaceMember.count({
        where: { workspaceId: where.workspaceId, id: { in: assignees }, role: { not: 'VIEWER' }, disabledAt: null, user: { status: 'ACTIVE' } },
      }) !== assignees.length) throw new BadRequestException()
      if (conditions.salesStage && !defaultStages.some(({ key }) => key === conditions.salesStage) && !await tx.salesStage.findUnique({
        where: { workspaceId_key: { workspaceId: where.workspaceId, key: conditions.salesStage } }, select: { key: true },
      })) throw new BadRequestException()
      const values = { name, trigger, conditions, actions, actorId: context.actorId }
      const result = before ? await tx.workflowRule.update({ where: { id: before.id, ...where, revision: before.revision },
        data: { ...values, revision: { increment: 1 } }, select: ruleSelect })
        : await tx.workflowRule.create({ data: { ...values, workspaceId: where.workspaceId,
          enabled: 'enabled' in input ? input.enabled : undefined }, select: ruleSelect })
      await recordAudit(tx, context, { action: before ? 'UPDATE' : 'CREATE', entityType: 'workflow_rule', entityId: result.id,
        customerId: null, before: before ? { name: before.name, type: before.trigger } : null, after: { name, type: trigger } })
      return result
    }).catch(conflict)
  }

  state(context: WorkspaceContext, id: string, input: RuleStateInput) {
    return this.prisma.transaction(async (tx) => {
      const where = { id, ...adminScope(context) }
      const rule = await tx.workflowRule.findFirst({ where, select: { revision: true, enabled: true, actorId: true } })
      if (!rule) throw new NotFoundException()
      if (rule.revision !== input.revision) throw new ConflictException()
      const result = await tx.workflowRule.update({ where: { ...where, revision: input.revision },
        data: { enabled: input.enabled, revision: { increment: 1 }, ...(input.enabled ? { actorId: context.actorId } : {}) }, select: ruleSelect })
      if (!input.enabled) await tx.workflowRun.updateMany({
        where: { workspaceId: context.workspaceId, ruleId: id, state: 'QUEUED' },
        data: { state: 'SKIPPED', outcome: 'RULE_DISABLED', finishedAt: new Date() },
      })
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'workflow_rule', entityId: id, customerId: null,
        before: { enabled: rule.enabled }, after: { enabled: input.enabled } })
      return result
    }).catch(conflict)
  }

  manual(context: WorkspaceContext, id: string, input: RunInput) {
    const code = input.customerCode?.trim()
    if ((input.customerId === undefined) === (input.customerCode === undefined) || (input.customerCode !== undefined && (!code || code.includes('\0')))) {
      throw new BadRequestException()
    }
    const lookup = input.customerId ? { id: input.customerId } : { code }
    return this.prisma.transaction(async (tx) => {
      const rule = await tx.workflowRule.findFirst({ where: { id, ...adminScope(context), trigger: 'MANUAL', enabled: true } })
      const customer = await tx.customer.findFirst({
        where: { ...lookup, ...customerScope(context.actorId, context.workspaceId, archiveRoles), mergedIntoId: null },
        select: { id: true, status: true, type: true },
      })
      if (!rule || !customer || !canExecuteActions(context.role, capture(rule).actions, context.deniedPermissions)) throw new NotFoundException()
      const event = { key: 'manual:' + context.requestId, customerId: customer.id, trigger: rule.trigger, type: customer.type, status: customer.status }
      const eligible = matches(rule.conditions as RuleConditions, event)
      return tx.workflowRun.create({ data: { workspaceId: context.workspaceId, ruleId: rule.id, actorId: rule.actorId,
        customerId: customer.id, eventKey: event.key, snapshot: capture(rule), state: eligible ? 'QUEUED' : 'SKIPPED',
        outcome: eligible ? null : 'CONDITION_NOT_MET', finishedAt: eligible ? null : new Date() },
      select: { id: true, state: true } })
    }).catch(conflict)
  }

  async history(context: WorkspaceContext, after?: string) {
    const where = { workspaceId: context.workspaceId, rule: adminScope(context) }
    const anchor = after ? await this.prisma.client.workflowRun.findFirst({ where: { ...where, id: after }, select: { id: true, createdAt: true } }) : null
    if (after && !anchor) throw new NotFoundException()
    const rows = await this.prisma.client.workflowRun.findMany({
      where: { ...where,
        ...(anchor ? { OR: [{ createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } }] } : {}) },
      take: size + 1, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, snapshot: true, state: true, attempts: true, outcome: true, createdAt: true, finishedAt: true, nextAttemptAt: true,
        customer: { select: { id: true, code: true, name: true, deletedAt: true } } },
    })
    return page(rows.map(({ snapshot, ...row }) => {
      const rule = snapshot as { name: string; trigger: string; revision: number }
      return { ...row, rule: { name: rule.name, trigger: rule.trigger, revision: rule.revision } }
    }))
  }

  retry(context: WorkspaceContext, id: string) {
    return this.prisma.transaction(async (tx) => {
      const where = { id, workspaceId: context.workspaceId, rule: adminScope(context) }
      const run = await tx.workflowRun.findFirst({ where, select: { state: true, rule: { select: { enabled: true } } } })
      if (!run) throw new NotFoundException()
      if (run.state !== 'FAILED' || !run.rule.enabled) throw new ConflictException()
      await tx.workflowRun.update({ where: { ...where, state: 'FAILED' },
        data: { state: 'QUEUED', actorId: context.actorId, outcome: null, nextAttemptAt: new Date(), finishedAt: null } })
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'workflow_run', entityId: id, customerId: null,
        before: { status: 'FAILED' }, after: { status: 'QUEUED' } })
    }).catch(conflict)
  }

  async reminders(context: WorkspaceContext, query: RemindersQuery) {
    const where = { workspaceId: context.workspaceId,
      customer: { ...active, workspace: workspaceScope(context.actorId) },
      completedAt: query.status === 'DONE' ? { not: null } : null, dueAt: query.status === 'DUE' ? { lte: new Date() } : undefined,
    }
    const anchor = query.after ? await this.prisma.client.workflowReminder.findFirst({
      where: { ...where, id: query.after }, select: { id: true, dueAt: true },
    }) : null
    if (query.after && !anchor) throw new NotFoundException()
    const now = new Date()
    const rows = await this.prisma.client.workflowReminder.findMany({
      where: { ...where, ...(anchor ? { OR: [{ dueAt: { gt: anchor.dueAt } }, { dueAt: anchor.dueAt, id: { gt: anchor.id } }] } : {}) },
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], take: size + 1,
      select: { id: true, title: true, dueAt: true, completedAt: true, customer: { select: { id: true, name: true, code: true } } },
    })
    return page(rows.map((row) => ({ ...row, due: row.completedAt === null && row.dueAt <= now })))
  }

  async complete(context: WorkspaceContext, id: string) {
    await this.prisma.transaction(async (tx) => {
      const where = { id, workspaceId: context.workspaceId, customer: { ...active, workspace: workspaceScope(context.actorId, writeRoles) } }
      const reminder = await tx.workflowReminder.findFirst({ where, select: { customerId: true, completedAt: true } })
      if (!reminder) throw new NotFoundException()
      if (reminder.completedAt) return
      const completedAt = new Date()
      await tx.workflowReminder.update({ where: { ...where, completedAt: null }, data: { completedAt } })
      await recordAudit(tx, context, { action: 'UPDATE', entityType: 'workflow_reminder', entityId: id, customerId: reminder.customerId,
        before: { completedAt: null }, after: { completedAt } })
    }).catch(conflict)
  }
}
