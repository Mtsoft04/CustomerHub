import { notifyAssignment } from '../notifications/notification-events.js'
import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { recordAudit } from '../audit/audit.service.js'
import { archiveRoles } from '../customers/customer-access.js'
import { activeMembership } from '../workspaces/workspace-access.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import { canExecuteActions, type RuleSnapshot } from './workflow-config.js'

const interval = 3000

@Injectable()
export class WorkflowWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer?: ReturnType<typeof setInterval>
  private ticking = false
  private readonly logger = new Logger(WorkflowWorker.name)
  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return
    this.timer = setInterval(() => { void this.tick().catch(() => this.logger.error('Workflow queue unavailable')) }, interval)
    this.timer.unref()
  }

  onApplicationShutdown() { clearInterval(this.timer) }

  async tick() {
    if (this.ticking) return
    this.ticking = true
    try {
      const candidates = await this.prisma.client.workflowRun.findMany({
        where: { state: 'QUEUED', nextAttemptAt: { lte: new Date() } },
        orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }], take: 25,
      })
      for (const run of candidates) {
        try {
          await this.prisma.transaction(async (tx) => {
            const now = new Date()
            const lock = await tx.workflowRun.updateMany({
              where: { id: run.id, state: 'QUEUED', attempts: run.attempts, nextAttemptAt: { lte: now } },
              data: { attempts: { increment: 1 } },
            })
            if (!lock.count) return
            const finish = (state: 'SUCCEEDED' | 'FAILED' | 'SKIPPED', outcome: string | null = null) =>
              tx.workflowRun.update({ where: { id: run.id }, data: { state, outcome, finishedAt: new Date() } })
            const { workspaceId, actorId, customerId } = run
            const rule = await tx.workflowRule.findUnique({
              where: { id: run.ruleId, workspaceId }, select: { enabled: true },
            })
            if (!rule?.enabled) return finish('SKIPPED', 'RULE_DISABLED')
            const member = await tx.workspaceMember.findFirst({
              where: { workspaceId, ...activeMembership(actorId, archiveRoles) }, select: { id: true, role: true },
            })
            if (!member) return finish('FAILED', 'RULE_ACTOR_UNAVAILABLE')
            const { actions } = run.snapshot as RuleSnapshot
            const denied = member.role === 'OWNER' ? undefined : (await tx.workspaceRolePolicy.findUnique({
              where: { workspaceId_role: { workspaceId, role: member.role } }, select: { denied: true },
            }))?.denied
            if (!canExecuteActions(member.role, actions, denied)) return finish('FAILED', 'RULE_ACTOR_UNAVAILABLE')
            const context: WorkspaceContext = { workspaceId, actorId, membershipId: member.id, role: member.role, requestId: run.id }
            const where = { id: customerId, workspaceId, deletedAt: null, mergedIntoId: null }
            const customer = await tx.customer.findUnique({ where, select: { name: true, ownerMembershipId: true, status: true, version: true } })
            if (!customer) return finish('SKIPPED', 'CUSTOMER_UNAVAILABLE')

            const assigned = [...new Set(actions.flatMap((step) => step.kind === 'ASSIGN_OWNER' ? [step.membershipId] : []))]
            const count = assigned.length ? await tx.workspaceMember.count({
              where: { id: { in: assigned }, workspaceId, role: { not: 'VIEWER' }, disabledAt: null, user: { status: 'ACTIVE' } },
            }) : 0
            if (count !== assigned.length) return finish('FAILED', 'ASSIGNEE_UNAVAILABLE')

            let changed = 0
            for (const [step, action] of actions.entries()) {
              if (action.kind === 'ASSIGN_OWNER' && customer.ownerMembershipId !== action.membershipId
                && (action.replace || !customer.ownerMembershipId)) {
                await tx.customer.update({ where: { ...where, version: customer.version },
                  data: { ownerMembershipId: action.membershipId, updatedById: actorId, version: { increment: 1 } } })
                await recordAudit(tx, context, { action: 'ASSIGN', entityType: 'customer', entityId: customerId, customerId,
                  before: { ownerMembershipId: customer.ownerMembershipId }, after: { ownerMembershipId: action.membershipId } })
                customer.ownerMembershipId = action.membershipId
                customer.version++
                await notifyAssignment(tx, { workspaceId, customerId, membershipId: action.membershipId,
                  title: customer.name, version: customer.version })
                changed++
              }
              if (action.kind === 'SET_STATUS' && customer.status !== action.status) {
                await tx.customer.update({ where: { ...where, version: customer.version },
                  data: { status: action.status, updatedById: actorId, version: { increment: 1 } } })
                await recordAudit(tx, context, { action: 'STATUS_CHANGE', entityType: 'customer', entityId: customerId, customerId,
                  before: { status: customer.status }, after: { status: action.status } })
                customer.status = action.status
                customer.version++
                changed++
              }
              if (action.kind === 'CREATE_TASK' || action.kind === 'REMIND') {
                const dueAt = new Date(now.getTime() + action.delayHours * 3600_000)
                if (action.kind === 'CREATE_TASK') {
                  const assignee = customer.ownerMembershipId ? await tx.workspaceMember.findFirst({
                    where: { id: customer.ownerMembershipId, workspaceId, role: { not: 'VIEWER' }, disabledAt: null, user: { status: 'ACTIVE' } },
                    select: { id: true },
                  }) : null
                  const task = await tx.customerTask.create({
                    data: { workspaceId, customerId, creatorId: actorId, assigneeId: assignee?.id ?? null, title: action.title, dueAt },
                    select: { id: true },
                  })
                  await recordAudit(tx, context, { action: 'CREATE', entityType: 'task', entityId: task.id, customerId, before: null,
                    after: { title: action.title, dueAt } })
                } else {
                  await tx.workflowReminder.create({ data: { workspaceId, customerId, runId: run.id, step, title: action.title, dueAt } })
                }
                changed++
              }
            }
            return finish('SUCCEEDED', changed ? null : 'NO_CHANGE')
          })
        } catch {
          // The action transaction rolled back. The attempt predicate avoids overwriting another worker's result.
          const attempts = run.attempts + 1
          const retry = attempts < 3
          await this.prisma.client.workflowRun.updateMany({
            where: { id: run.id, state: 'QUEUED', attempts: run.attempts },
            data: { attempts, state: retry ? 'QUEUED' : 'FAILED', outcome: 'EXECUTION_ERROR',
              nextAttemptAt: new Date(Date.now() + 30_000 * attempts), finishedAt: retry ? null : new Date() },
          })
        }
      }
    } finally {
      this.ticking = false
    }
  }
}
