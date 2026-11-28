import { WorkspaceRole } from '../../generated/prisma/enums.js'
import { activeMembership } from '../workspaces/workspace-access.js'

export const writeRoles = [WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.MEMBER]
export const archiveRoles = [WorkspaceRole.OWNER, WorkspaceRole.ADMIN]

export function workspaceScope(userId: string, roles?: WorkspaceRole[]) {
  return { members: { some: activeMembership(userId, roles) } }
}

export function customerScope(userId: string, workspaceId: string, roles?: WorkspaceRole[]) {
  return { workspaceId, deletedAt: null, workspace: workspaceScope(userId, roles) }
}
