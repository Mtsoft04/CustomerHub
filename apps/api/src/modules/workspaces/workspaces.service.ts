import { Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { WorkspaceRole } from '../../generated/prisma/enums.js'
import { activeMembership } from './workspace-access.js'
import type { WorkspaceMemberPage, WorkspacePage, WorkspaceSummary } from './workspaces.dto.js'

const pageSize = 50
const workspaceSummary = { id: true, name: true, slug: true, organizationId: true } as const

function paginate<T extends { id: string }>(rows: T[]): { items: T[]; nextCursor: string | null } {
  const items = rows.slice(0, pageSize)
  return { items, nextCursor: rows.length > pageSize ? items[pageSize - 1].id : null }
}

@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, after?: string): Promise<WorkspacePage> {
    const memberships = await this.prisma.client.workspaceMember.findMany({
      where: {
        ...activeMembership(userId),
        ...(after ? { workspaceId: { gt: after } } : {}),
      },
      select: { role: true, workspace: { select: workspaceSummary } },
      orderBy: { workspaceId: 'asc' },
      take: pageSize + 1,
    })

    return paginate(memberships.map(({ role, workspace }) => ({ ...workspace, role })))
  }

  async get(userId: string, workspaceId: string): Promise<WorkspaceSummary> {
    const membership = await this.prisma.client.workspaceMember.findFirst({
      where: { ...activeMembership(userId), workspaceId },
      select: { role: true, workspace: { select: workspaceSummary } },
    })
    if (!membership) throw new NotFoundException()

    return { ...membership.workspace, role: membership.role }
  }

  async listMembers(userId: string, workspaceId: string, after?: string): Promise<WorkspaceMemberPage> {
    // Authorize and read in the same SQL statement, even if membership changes concurrently.
    const where = {
      workspaceId,
      workspace: { members: { some: activeMembership(userId, [WorkspaceRole.OWNER, WorkspaceRole.ADMIN]) } },
      disabledAt: null,
    }
    const members = await this.prisma.client.workspaceMember.findMany({
      where: { ...where, ...(after ? { id: { gt: after } } : {}) },
      select: { id: true, userId: true, role: true, user: { select: { displayName: true } } },
      orderBy: { id: 'asc' },
      take: pageSize + 1,
    })
    if (
      members.length === 0 &&
      (!after || !await this.prisma.client.workspaceMember.findFirst({ where, select: { id: true } }))
    ) {
      throw new NotFoundException()
    }

    return paginate(members.map(({ id, userId: memberId, role, user }) => ({
      id, userId: memberId, role, displayName: user.displayName,
    })))
  }
}
