import type { Prisma } from '../../generated/prisma/client.js'
import { UserStatus, type WorkspaceRole } from '../../generated/prisma/enums.js'

export function activeMembership(userId: string, roles?: WorkspaceRole[]): Prisma.WorkspaceMemberWhereInput {
  return {
    userId,
    disabledAt: null,
    user: { status: UserStatus.ACTIVE, mustChangePassword: false },
    ...(roles ? { role: { in: roles } } : {}),
  }
}
