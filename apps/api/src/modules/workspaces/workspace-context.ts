import { randomUUID } from 'node:crypto'
import {
  BadRequestException, createParamDecorator, Injectable, NotFoundException, SetMetadata, UnauthorizedException,
  type CanActivate, type ExecutionContext,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { isUUID } from 'class-validator'
import { PrismaService } from '../../database/prisma.service.js'
import type { Prisma } from '../../generated/prisma/client.js'
import type { WorkspaceRole } from '../../generated/prisma/enums.js'
import type { AuthenticatedRequest } from '../auth/auth.context.js'
import { activeMembership } from './workspace-access.js'
import { allows, type WorkspacePermission } from './workspace-permissions.js'

const permissionKey = Symbol('workspacePermission')

export interface WorkspaceContext {
  workspaceId: string
  actorId: string
  membershipId: string
  role: WorkspaceRole
  requestId: string
  deniedPermissions?: string[]
}

interface WorkspaceRequest extends AuthenticatedRequest {
  params: { workspaceId?: string }
  workspaceContext?: WorkspaceContext
}

export async function resolveWorkspaceContext(client: Prisma.TransactionClient, actorId: string, workspaceId: string, requestId: string = randomUUID()) {
  const membership = await client.workspaceMember.findFirst({
    where: { ...activeMembership(actorId), workspaceId },
    select: { id: true, role: true, workspaceId: true, workspace: { select: {
      rolePolicies: { select: { role: true, denied: true } },
    } } },
  })
  if (!membership) return null
  return {
    actorId, workspaceId: membership.workspaceId, membershipId: membership.id, role: membership.role, requestId,
    deniedPermissions: membership.workspace.rolePolicies.find(({ role }) => role === membership.role)?.denied,
  } satisfies WorkspaceContext
}

export const RequirePermission = (permission: WorkspacePermission) => SetMetadata(permissionKey, permission)

export const CurrentWorkspace = createParamDecorator(
  (_data: unknown, context: ExecutionContext): WorkspaceContext => {
    const workspace = context.switchToHttp().getRequest<WorkspaceRequest>().workspaceContext
    if (!workspace) throw new NotFoundException()
    return workspace
  },
)

@Injectable()
export class WorkspaceContextGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<WorkspaceRequest>()
    const actorId = request.session?.user.id
    if (!actorId) throw new UnauthorizedException()

    const workspaceId = request.params.workspaceId
    if (!workspaceId || !isUUID(workspaceId)) throw new BadRequestException()

    const permission = this.reflector.get<WorkspacePermission>(permissionKey, context.getHandler())
    if (!permission) throw new NotFoundException()

    const workspace = await resolveWorkspaceContext(this.prisma.client, actorId, workspaceId)
    if (!workspace || !allows(workspace.role, permission, workspace.deniedPermissions)) throw new NotFoundException()
    request.workspaceContext = workspace
    return true
  }
}
