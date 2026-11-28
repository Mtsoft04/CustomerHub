import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import { UserStatus, WorkspaceRole } from '../../generated/prisma/enums.js'
import { findAccount } from './account.js'
import type { AuthenticatedSession } from './auth.context.js'
import type { RegisterRequest } from './auth.dto.js'
import { hashPassword, verifyPassword } from './password.js'

const sessionLifetimeMs = 8 * 60 * 60 * 1000

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async register(input: RegisterRequest) {
    const displayName = input.displayName.trim()
    const email = input.email.trim().toLowerCase()
    if (!displayName || displayName.includes('\0') || !input.password.trim()) throw new BadRequestException()

    const existing = await this.prisma.client.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true },
    })
    if (existing) throw new ConflictException()

    const passwordHash = await hashPassword(input.password)
    return this.prisma.transaction(async (tx) => {
      const account = await tx.user.create({
        data: { email, displayName, passwordHash },
        select: { id: true, authVersion: true, mustChangePassword: true },
      })
      const organization = await tx.organization.create({
        data: { name: displayName, slug: randomUUID() }, select: { id: true },
      })
      const workspace = await tx.workspace.create({
        data: {
          name: displayName, slug: 'personal', organizationId: organization.id,
          members: { create: { userId: account.id, role: WorkspaceRole.OWNER } },
        },
        select: { id: true },
      })
      await tx.securityEvent.create({
        data: { actorId: account.id, workspaceId: workspace.id, action: 'ACCOUNT_REGISTERED', targetId: account.id },
      })
      return this.createSession(tx, account)
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code)) {
        throw new ConflictException()
      }
      throw error
    })
  }

  async login(email: string, password: string) {
    const account = await findAccount(this.prisma.client, email)
    const valid = await verifyPassword(password, account?.passwordHash ?? null)
    if (!valid || account?.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException()
    }

    return this.prisma.transaction((tx) => this.createSession(tx, account))
  }

  private async createSession(
    tx: Prisma.TransactionClient, account: { id: string; authVersion: number; mustChangePassword: boolean },
  ) {
    const token = randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + sessionLifetimeMs)
    const session = await tx.authSession.create({
      data: { userId: account.id, authVersion: account.authVersion, tokenHash: hashToken(token), expiresAt },
      select: { id: true },
    })
    await tx.securityEvent.create({ data: { actorId: account.id, action: 'SIGN_IN', targetId: session.id } })

    return { accessToken: token, tokenType: 'Bearer' as const, expiresAt: expiresAt.toISOString(),
      mustChangePassword: account.mustChangePassword }
  }

  async authenticate(token: string): Promise<AuthenticatedSession> {
    const session = await this.prisma.client.authSession.findUnique({
      where: {
        tokenHash: hashToken(token),
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: { status: UserStatus.ACTIVE },
      },
      select: {
        id: true,
        authVersion: true,
        user: {
          select: { id: true, email: true, displayName: true, avatarUrl: true, authVersion: true, mustChangePassword: true },
        },
      },
    })
    if (!session || session.authVersion !== session.user.authVersion) {
      throw new UnauthorizedException()
    }

    const { id, email, displayName, avatarUrl, mustChangePassword } = session.user
    return { id: session.id, mustChangePassword, user: { id, email, displayName, avatarUrl } }
  }

  async revokeSession(session: AuthenticatedSession, sessionId: string, logout = false) {
    await this.prisma.transaction(async (tx) => {
      const where = { id: sessionId, userId: session.user.id }
      const result = await tx.authSession.updateMany({ where: { ...where, revokedAt: null }, data: { revokedAt: new Date() } })
      if (result.count) await tx.securityEvent.create({ data: { actorId: session.user.id, targetId: sessionId,
        action: logout ? 'SIGN_OUT' : 'SESSION_REVOKED' } })
      else if (!await tx.authSession.count({ where })) throw new NotFoundException()
    })
  }

  async changePassword(session: AuthenticatedSession, currentPassword: string, newPassword: string) {
    if (currentPassword === newPassword || !newPassword.trim()) throw new BadRequestException()
    const user = await this.prisma.client.user.findUnique({
      where: { id: session.user.id, status: 'ACTIVE' }, select: { passwordHash: true, authVersion: true },
    })
    if (!user || !await verifyPassword(currentPassword, user.passwordHash)) throw new UnauthorizedException()
    const passwordHash = await hashPassword(newPassword)
    await this.prisma.transaction(async (tx) => {
      const current = await tx.authSession.findFirst({ where: { id: session.id, revokedAt: null,
        userId: session.user.id, authVersion: user.authVersion, expiresAt: { gt: new Date() } }, select: { id: true } })
      if (!current) throw new UnauthorizedException()
      const updated = await tx.user.updateMany({
        where: { id: session.user.id, status: 'ACTIVE', authVersion: user.authVersion },
        data: { passwordHash, mustChangePassword: false, authVersion: { increment: 1 } },
      })
      if (!updated.count) throw new UnauthorizedException()
      await tx.authSession.updateMany({ where: { userId: session.user.id, revokedAt: null }, data: { revokedAt: new Date() } })
      await tx.securityEvent.create({ data: { actorId: session.user.id, action: 'PASSWORD_CHANGED' } })
    })
  }
}
