import { BadRequestException } from '@nestjs/common'
import { isUUID } from 'class-validator'
import { CustomerStatus, CustomerType, WorkflowTrigger } from '../../generated/prisma/enums.js'
import type { Prisma } from '../../generated/prisma/client.js'
import type { WorkspaceRole } from '../../generated/prisma/enums.js'
import { allows, type WorkspacePermission } from '../workspaces/workspace-permissions.js'

export const workflowActions = ['ASSIGN_OWNER', 'SET_STATUS', 'CREATE_TASK', 'REMIND'] as const
export type RuleConditions = { customerStatus?: CustomerStatus; customerType?: CustomerType; salesStage?: string }
export type RuleAction =
  | { kind: 'ASSIGN_OWNER'; membershipId: string; replace: boolean }
  | { kind: 'SET_STATUS'; status: CustomerStatus }
  | { kind: 'CREATE_TASK' | 'REMIND'; title: string; delayHours: number }
export type RuleSnapshot = { name: string; actions: RuleAction[]; trigger: WorkflowTrigger; revision: number }
export type WorkflowEvent = { trigger: WorkflowTrigger; key: string; customerId: string; type: CustomerType; status: CustomerStatus; stage?: string }

const actionPermissions: Record<RuleAction['kind'], WorkspacePermission> = {
  ASSIGN_OWNER: 'customers.assign', CREATE_TASK: 'tasks.create', SET_STATUS: 'customers.update', REMIND: 'workflows.manage',
}

export function canExecuteActions(role: WorkspaceRole, actions: RuleAction[], denied?: string[]) {
  return allows(role, 'workflows.manage', denied)
    && actions.every(({ kind }) => allows(role, actionPermissions[kind], denied))
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException()
  return value as Record<string, unknown>
}

function fields(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some((key) => !allowed.includes(key))) throw new BadRequestException()
}

function enumValue<T extends string>(value: unknown, values: T[]) {
  if (typeof value !== 'string' || !values.includes(value as T)) throw new BadRequestException()
  return value as T
}

export function parseRule(trigger: WorkflowTrigger, rawConditions: unknown, rawActions: unknown[]) {
  const source = object(rawConditions)
  fields(source, ['customerStatus', 'customerType', 'salesStage'])
  const conditions: RuleConditions = {}
  if (Object.hasOwn(source, 'customerStatus')) conditions.customerStatus = enumValue(source.customerStatus, Object.values(CustomerStatus))
  if (Object.hasOwn(source, 'customerType')) conditions.customerType = enumValue(source.customerType, Object.values(CustomerType))
  if (Object.hasOwn(source, 'salesStage')) {
    if (trigger !== WorkflowTrigger.SALES_STAGE_CHANGED || typeof source.salesStage !== 'string' || !/^[A-Z0-9_-]{1,60}$/.test(source.salesStage)) {
      throw new BadRequestException()
    }
    conditions.salesStage = source.salesStage
  }
  const actions = rawActions.map((input): RuleAction => {
    const action = object(input)
    const kind = enumValue(action.kind, [...workflowActions])
    if (kind === 'ASSIGN_OWNER') {
      fields(action, ['kind', 'membershipId', 'replace'])
      if (typeof action.membershipId !== 'string' || !isUUID(action.membershipId) || (action.replace !== undefined && typeof action.replace !== 'boolean')) {
        throw new BadRequestException()
      }
      return { kind, membershipId: action.membershipId.toLowerCase(), replace: action.replace === true }
    }
    if (kind === 'SET_STATUS') {
      fields(action, ['kind', 'status'])
      return { kind, status: enumValue(action.status, Object.values(CustomerStatus)) }
    }
    fields(action, ['kind', 'title', 'delayHours'])
    const title = typeof action.title === 'string' ? action.title.trim() : ''
    if (!title || title.length > 160 || title.includes('\0') || typeof action.delayHours !== 'number'
      || !Number.isInteger(action.delayHours) || action.delayHours < 0 || action.delayHours > 720) throw new BadRequestException()
    return { kind, title, delayHours: action.delayHours }
  })
  return { conditions, actions }
}

export function matches(conditions: RuleConditions, event: WorkflowEvent) {
  return (!conditions.customerStatus || conditions.customerStatus === event.status)
    && (!conditions.customerType || conditions.customerType === event.type)
    && (!conditions.salesStage || conditions.salesStage === event.stage)
}

export function capture(rule: { name: string; trigger: WorkflowTrigger; actions: Prisma.JsonValue; revision: number }): RuleSnapshot {
  return { name: rule.name, trigger: rule.trigger, revision: rule.revision, actions: rule.actions as RuleAction[] }
}

export async function enqueueWorkflows(tx: Prisma.TransactionClient, workspaceId: string, events: WorkflowEvent[]) {
  if (!events.length) return
  const rules = await tx.workflowRule.findMany({
    where: { workspaceId, enabled: true, trigger: { in: [...new Set(events.map(({ trigger }) => trigger))] } },
  })
  const runs = events.flatMap((event) => rules.filter((rule) => rule.trigger === event.trigger && matches(rule.conditions as RuleConditions, event))
    .map((rule) => ({
      workspaceId, actorId: rule.actorId, ruleId: rule.id, customerId: event.customerId, eventKey: event.key, snapshot: capture(rule),
    })))
  if (runs.length) await tx.workflowRun.createMany({ data: runs, skipDuplicates: true })
}
