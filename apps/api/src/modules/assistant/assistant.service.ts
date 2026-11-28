import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import { AuthService } from '../auth/auth.service.js'
import { resolveWorkspaceContext, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { allows, type WorkspacePermission } from '../workspaces/workspace-permissions.js'
import type { AskAssistantInput } from './assistant.dto.js'
import { localPlan, toolNames, toolPermissions, type AssistantPlan, type ToolName } from './assistant-plan.js'
import { proposeTool, providerSettings } from './assistant-provider.js'
import { AssistantTools } from './assistant-tools.js'

const auditAction = 'AI_ASSISTANT'
const minute = 60_000
const day = 24 * 60 * minute
const referenceCommands: Partial<Record<ToolName, string>> = {
  summarize_customer: 'Tóm tắt hồ sơ', analyze_interactions: 'Phân tích tương tác',
  suggest_followup: 'Gợi ý chăm sóc', check_duplicates: 'Kiểm tra trùng',
}

function allowed(context: WorkspaceContext, permissions: WorkspacePermission[]) {
  return permissions.every((permission) => allows(context.role, permission, context.deniedPermissions))
}

function planPermissions(plan: AssistantPlan): WorkspacePermission[] {
  if (plan.tool === 'search_customers') {
    const base = toolPermissions(plan.tool)
    if (plan.args.segment === 'NEEDS_FOLLOW_UP') return [...base, 'activities.read', 'tasks.read']
    if (plan.args.segment === 'ENGAGED') return [...base, 'activities.read']
  }
  if (plan.tool === 'create_report' && plan.args.dimension === 'staff') return [...toolPermissions(plan.tool), 'analytics.staff']
  return toolPermissions(plan.tool)
}

function limited() { return new HttpException('Too many assistant requests', HttpStatus.TOO_MANY_REQUESTS) }

@Injectable()
export class AssistantService {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService, private readonly tools: AssistantTools) {}

  private async provider(context: WorkspaceContext) {
    const settings = providerSettings()
    if (!settings) return null
    const row = await this.prisma.client.workspaceAdminSettings.findUnique({ where: { workspaceId: context.workspaceId },
      select: { aiProviderAllowed: true } })
    return row?.aiProviderAllowed ? settings : null
  }

  async capabilities(context: WorkspaceContext) {
    return {
      providerAvailable: Boolean(await this.provider(context)),
      tools: toolNames.filter((name) => allowed(context, toolPermissions(name))),
    }
  }

  private async reserve(context: WorkspaceContext, mode: 'LOCAL' | 'OPENAI') {
    const now = Date.now()
    const scope = { action: auditAction, workspaceId: context.workspaceId, actorId: context.actorId }
    try {
      await this.prisma.transaction(async (tx) => {
        if (await tx.securityEvent.count({ where: { ...scope, createdAt: { gte: new Date(now - minute) } } }) >= 12) throw limited()
        if (mode === 'OPENAI' && await tx.securityEvent.count({
          where: { ...scope, createdAt: { gte: new Date(now - day) }, detail: { path: ['mode'], equals: 'OPENAI' } },
        }) >= 40) throw limited()
        await tx.securityEvent.create({ data: { ...scope, id: context.requestId, detail: { mode, outcome: 'REQUESTED' } } })
      })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') throw limited()
      throw error
    }
  }

  async ask(context: WorkspaceContext, input: AskAssistantInput, authorization?: string) {
    const question = input.question.trim()
    if (!question || question.includes('\0')) throw new BadRequestException()
    const provider = input.useProvider ? await this.provider(context) : null
    const mode = provider ? 'OPENAI' : 'LOCAL'
    await this.reserve(context, mode)

    let source: 'LOCAL' | 'OPENAI' | 'LOCAL_FALLBACK' = input.useProvider ? 'LOCAL_FALLBACK' : 'LOCAL'
    let plan: AssistantPlan | undefined
    let outcome = 'FAILED'
    try {
      if (provider) {
        const names = toolNames.filter((name) => allowed(context, toolPermissions(name)))
        const proposal = names.length ? await proposeTool(provider, question, names) : { kind: 'unsupported' as const }
        if (proposal.kind === 'selected') {
          source = 'OPENAI'
          plan = proposal.plan
        } else if (proposal.kind === 'invalid') {
          source = 'OPENAI'
          outcome = 'DENIED'
          throw new NotFoundException()
        } else if (proposal.kind === 'unsupported') {
          source = 'OPENAI'
        }
      }
      if (source !== 'OPENAI') plan = localPlan(question)

      // Recheck the session after an external request and authorize with the membership's current role.
      if (provider) {
        const token = authorization?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i)?.[1]
        if (!token) throw new UnauthorizedException()
        const live = await this.auth.authenticate(token)
        if (live.user.id !== context.actorId || live.mustChangePassword) throw new UnauthorizedException()
      }
      const fresh = await resolveWorkspaceContext(this.prisma.client, context.actorId, context.workspaceId, context.requestId)
      if (!fresh || !allowed(fresh, ['assistant.use']) || (plan && !allowed(fresh, planPermissions(plan)))) {
        outcome = 'DENIED'
        throw new NotFoundException()
      }
      if (!plan) {
        outcome = 'UNSUPPORTED'
        return { source, tool: null, text: 'Mình có thể tìm khách hàng, tóm tắt hồ sơ, phân tích tương tác, gợi ý chăm sóc, đối chiếu trùng và lập báo cáo. Hãy thử chọn một câu hỏi mẫu.' }
      }
      const result = await this.tools.execute(fresh, plan, input.customerId)
      outcome = result.selectCustomer ? 'NEEDS_SELECTION' : 'SUCCESS'
      return { ...result, source, tool: plan.tool,
        selectionQuestion: result.selectCustomer ? referenceCommands[plan.tool] : undefined }
    } catch (error) {
      if (outcome !== 'DENIED' && (error instanceof NotFoundException || error instanceof UnauthorizedException)) outcome = 'DENIED'
      throw error
    } finally {
      await this.prisma.client.securityEvent.update({
        where: { id: context.requestId }, data: { detail: { mode, source, tool: plan?.tool ?? null, outcome } },
      })
    }
  }
}
