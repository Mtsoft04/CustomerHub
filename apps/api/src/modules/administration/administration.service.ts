import { randomBytes } from 'node:crypto'
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import { WorkspaceRole } from '../../generated/prisma/enums.js'
import { hashToken } from '../auth/auth.service.js'
import { hashPassword } from '../auth/password.js'
import { activeMembership } from '../workspaces/workspace-access.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import { editablePermissions, permits } from '../workspaces/workspace-permissions.js'
import { apiKeyScopes, type CreateKeyInput, type EditMemberInput, type MemberInput, type NamedResource, type OrganizationInput,
  type ProvisionMemberInput, type SettingsInput } from './administration.dto.js'

const size = 25
const ownerRoles = [WorkspaceRole.OWNER]
const adminRoles = [WorkspaceRole.OWNER, WorkspaceRole.ADMIN]
const defaultSettings = { timeZone: 'Asia/Ho_Chi_Minh', apiKeysEnabled: true, aiProviderAllowed: false, securityRetentionDays: null, notificationRetentionDays: null }
const memberSelect = { id: true, role: true, disabledAt: true, user: { select: {
  id: true, displayName: true, email: true, status: true, mustChangePassword: true,
} } } satisfies Prisma.WorkspaceMemberSelect
const keySelect = { id: true, name: true, prefix: true, scopes: true, createdAt: true, expiresAt: true, revokedAt: true, lastUsedAt: true } as const

function page<T extends { id: string }>(rows: T[]) {
  return { items: rows.slice(0, size), nextCursor: rows.length > size ? rows[size - 1].id : null }
}

function handleWrite(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2034'].includes(error.code)) throw new ConflictException()
    if (error.code === 'P2025') throw new NotFoundException()
  }
  throw error
}

function cleanName(name: string) {
  const value = name.trim()
  if (!value || value.includes('\0')) throw new BadRequestException()
  return value
}

function workspaceScope(context: WorkspaceContext, roles = adminRoles) {
  return { id: context.workspaceId, members: { some: activeMembership(context.actorId, roles) } }
}

function organizationScope(actorId: string) {
  const owns = { members: { some: activeMembership(actorId, ownerRoles) } }
  return { workspaces: { some: owns, every: owns } }
}

async function ensureOwner(tx: Prisma.TransactionClient, context: WorkspaceContext) {
  const workspace = await tx.workspace.findFirst({ where: workspaceScope(context, ownerRoles), select: { id: true } })
  if (!workspace) throw new NotFoundException()
}

async function securityEvent(tx: Prisma.TransactionClient, workspaceId: string, actorId: string, action: string, targetId: string,
  detail?: Prisma.InputJsonObject) {
  await tx.securityEvent.create({ data: { workspaceId, actorId, action, targetId, detail } })
}

@Injectable()
export class AdministrationService {
  constructor(private readonly prisma: PrismaService) {}

  async workspace(context: WorkspaceContext) {
    const row = await this.prisma.client.workspace.findFirst({
      where: workspaceScope(context), select: { id: true, name: true, slug: true, organization: { select: { id: true, name: true, slug: true } },
        adminSettings: { select: { timeZone: true, apiKeysEnabled: true, aiProviderAllowed: true, securityRetentionDays: true, notificationRetentionDays: true } } },
    })
    if (!row) throw new NotFoundException()
    const { adminSettings, ...workspace } = row
    return { ...workspace, settings: adminSettings ?? defaultSettings }
  }

  renameWorkspace(context: WorkspaceContext, input: NamedResource) {
    return this.prisma.transaction(async (tx) => {
      const row = await tx.workspace.update({ where: workspaceScope(context, ownerRoles),
        data: { name: cleanName(input.name), slug: input.slug }, select: { id: true, name: true, slug: true } })
      await securityEvent(tx, row.id, context.actorId, 'WORKSPACE_UPDATED', row.id)
      return row
    }).catch(handleWrite)
  }

  saveSettings(context: WorkspaceContext, input: SettingsInput) {
    try { new Intl.DateTimeFormat('vi-VN', { timeZone: input.timeZone }) } catch { throw new BadRequestException() }
    return this.prisma.transaction(async (tx) => {
      await ensureOwner(tx, context)
      const { workspaceId, actorId } = context
      const result = await tx.workspaceAdminSettings.upsert({ where: { workspaceId }, create: { ...input, workspaceId }, update: input })
      await securityEvent(tx, workspaceId, actorId, 'SETTINGS_UPDATED', workspaceId, {
        apiKeysEnabled: input.apiKeysEnabled, aiProviderAllowed: result.aiProviderAllowed, securityRetentionDays: input.securityRetentionDays,
        notificationRetentionDays: input.notificationRetentionDays, timeZone: input.timeZone,
      })
      return result
    }).catch(handleWrite)
  }

  async members(context: WorkspaceContext, after?: string) {
    return page(await this.prisma.client.workspaceMember.findMany({
      where: { workspace: workspaceScope(context), id: after ? { gt: after } : undefined },
      take: size + 1, orderBy: { id: 'asc' }, select: memberSelect,
    }))
  }

  async addMember(context: WorkspaceContext, input: MemberInput, provision?: ProvisionMemberInput) {
    const temporaryPassword = provision ? randomBytes(24).toString('base64url') : undefined
    const passwordHash = temporaryPassword ? await hashPassword(temporaryPassword) : undefined
    return this.prisma.transaction(async (tx) => {
      await ensureOwner(tx, context)
      const { workspaceId, actorId } = context
      const email = input.email.trim().toLowerCase()
      const accounts = await tx.user.findMany({ where: { email: { equals: email, mode: 'insensitive' } },
        take: 2, select: { id: true, status: true } })
      if (provision && accounts.length) throw new ConflictException()
      const [account] = accounts
      if (!provision && (accounts.length !== 1 || account.status !== 'ACTIVE')) throw new NotFoundException()
      const user = provision ? await tx.user.create({
        data: { email, displayName: cleanName(provision.displayName), mustChangePassword: true, passwordHash },
        select: { id: true },
      }) : account
      const member = await tx.workspaceMember.create({
        data: { userId: user.id, workspaceId, role: input.role }, select: memberSelect,
      })
      await securityEvent(tx, workspaceId, actorId, provision ? 'ACCOUNT_PROVISIONED' : 'MEMBER_ADDED', member.id, { role: member.role })
      return { member, ...(temporaryPassword ? { temporaryPassword } : {}) }
    }).catch(handleWrite)
  }

  updateMember(context: WorkspaceContext, memberId: string, input: EditMemberInput) {
    return this.prisma.transaction(async (tx) => {
      await ensureOwner(tx, context)
      const { workspaceId, actorId } = context
      const where = { id: memberId, workspaceId }
      const member = await tx.workspaceMember.findUnique({ where, select: memberSelect })
      if (!member) throw new NotFoundException()
      if (member.user.id === actorId) throw new ConflictException()
      if (member.role === WorkspaceRole.OWNER && (input.role !== WorkspaceRole.OWNER || !input.enabled)
        && !await tx.workspaceMember.count({ where: { workspaceId, id: { not: memberId }, role: WorkspaceRole.OWNER, disabledAt: null,
          user: { status: 'ACTIVE', mustChangePassword: false } } })) throw new ConflictException()
      const disabledAt = input.enabled ? null : member.disabledAt ?? new Date()
      const result = await tx.workspaceMember.update({ where, data: { role: input.role, disabledAt }, select: memberSelect })
      if (member.role !== input.role || Boolean(member.disabledAt) === input.enabled) {
        await securityEvent(tx, workspaceId, actorId, 'MEMBER_UPDATED', memberId, { role: input.role, enabled: input.enabled })
      }
      return result
    }).catch(handleWrite)
  }

  async policies(context: WorkspaceContext) {
    const workspace = await this.prisma.client.workspace.findFirst({
      where: workspaceScope(context), select: { rolePolicies: { select: { role: true, denied: true } } },
    })
    if (!workspace) throw new NotFoundException()
    return [WorkspaceRole.ADMIN, WorkspaceRole.MEMBER, WorkspaceRole.VIEWER].map((role) => ({
      role, allowed: editablePermissions.filter((permission) => permits(role, permission)),
      denied: workspace.rolePolicies.find((item) => item.role === role)?.denied ?? [],
    }))
  }

  savePolicy(context: WorkspaceContext, role: WorkspaceRole, denied: string[]) {
    if (role === WorkspaceRole.OWNER || denied.some((permission) => !editablePermissions.some((item) => item === permission && permits(role, item)))) {
      throw new BadRequestException()
    }
    return this.prisma.transaction(async (tx) => {
      await ensureOwner(tx, context)
      const { workspaceId, actorId } = context
      await tx.workspaceRolePolicy.upsert({
        where: { workspaceId_role: { workspaceId, role } }, create: { workspaceId, role, denied }, update: { denied },
      })
      await securityEvent(tx, workspaceId, actorId, 'ROLE_POLICY_UPDATED', workspaceId, { role, denied })
    }).catch(handleWrite)
  }

  async organizations(actorId: string, after?: string) {
    return page(await this.prisma.client.organization.findMany({
      where: { ...organizationScope(actorId), id: after ? { gt: after } : undefined },
      orderBy: { id: 'asc' }, take: size + 1,
      select: { id: true, name: true, slug: true, _count: { select: { workspaces: true } } },
    }))
  }

  createOrganization(actorId: string, input: OrganizationInput) {
    return this.prisma.transaction(async (tx) => {
      const canProvision = await tx.workspaceMember.findFirst({ where: activeMembership(actorId, ownerRoles), select: { id: true } })
      if (!canProvision) throw new NotFoundException()
      const result = await tx.organization.create({ data: {
        name: cleanName(input.name), slug: input.slug, workspaces: { create: {
          name: cleanName(input.workspaceName), slug: input.workspaceSlug, members: { create: { userId: actorId, role: 'OWNER' } },
        } },
      }, select: { id: true, name: true, workspaces: { select: { id: true } } } })
      await securityEvent(tx, result.workspaces[0].id, actorId, 'ORGANIZATION_CREATED', result.id)
      return { id: result.id, workspaceId: result.workspaces[0].id }
    }).catch(handleWrite)
  }

  updateOrganization(actorId: string, organizationId: string, input: NamedResource) {
    return this.prisma.transaction(async (tx) => {
      const result = await tx.organization.update({ where: { id: organizationId, ...organizationScope(actorId) },
        data: { name: cleanName(input.name), slug: input.slug },
        select: { id: true, name: true, slug: true, workspaces: { select: { id: true }, orderBy: { id: 'asc' }, take: 1 } },
      })
      await securityEvent(tx, result.workspaces[0].id, actorId, 'ORGANIZATION_UPDATED', result.id)
      return { id: result.id, name: result.name, slug: result.slug }
    }).catch(handleWrite)
  }

  createWorkspace(actorId: string, organizationId: string, input: NamedResource) {
    return this.prisma.transaction(async (tx) => {
      const organization = await tx.organization.findFirst({
        where: { id: organizationId, ...organizationScope(actorId) }, select: { id: true },
      })
      if (!organization) throw new NotFoundException()
      const workspace = await tx.workspace.create({ data: {
        name: cleanName(input.name), slug: input.slug, organizationId, members: { create: { userId: actorId, role: 'OWNER' } },
      }, select: { id: true, name: true, slug: true } })
      await securityEvent(tx, workspace.id, actorId, 'WORKSPACE_CREATED', workspace.id)
      return workspace
    }).catch(handleWrite)
  }

  async workspaceEvents(context: WorkspaceContext, after?: string) {
    return this.events({ workspace: workspaceScope(context) }, after)
  }

  accountEvents(actorId: string, after?: string) {
    return this.events({ actorId, workspaceId: null }, after)
  }

  private async events(scope: Prisma.SecurityEventWhereInput, after?: string) {
    const anchor = after ? await this.prisma.client.securityEvent.findFirst({
      where: { ...scope, id: after }, select: { id: true, createdAt: true },
    }) : null
    if (after && !anchor) throw new NotFoundException()
    return page(await this.prisma.client.securityEvent.findMany({
      where: { ...scope, ...(anchor ? { OR: [{ createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } }] } : {}) },
      take: size + 1, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, action: true, targetId: true, detail: true, createdAt: true, actor: { select: { displayName: true } } },
    }))
  }

  async sessions(actorId: string, currentSessionId: string, after?: string) {
    const rows = await this.prisma.client.authSession.findMany({
      where: { userId: actorId, id: after ? { gt: after } : undefined },
      select: { id: true, authVersion: true, createdAt: true, expiresAt: true, revokedAt: true, user: { select: { authVersion: true } } },
      orderBy: { id: 'asc' }, take: size + 1,
    })
    return page(rows.map(({ user, authVersion, ...row }) => ({
      ...row, current: row.id === currentSessionId, active: !row.revokedAt && row.expiresAt > new Date() && user.authVersion === authVersion,
    })))
  }

  async keys(context: WorkspaceContext, after?: string) {
    const now = new Date()
    const rows = await this.prisma.client.workspaceApiKey.findMany({
      where: { creator: { workspace: workspaceScope(context, ownerRoles) }, id: after ? { gt: after } : undefined },
      take: size + 1, orderBy: { id: 'asc' }, select: { ...keySelect, creator: { select: {
        disabledAt: true, role: true, user: { select: { status: true, mustChangePassword: true } },
      } } },
    })
    return page(rows.map(({ creator, ...key }) => ({
      ...key, expired: key.expiresAt <= now,
      creatorAvailable: !creator.disabledAt && creator.role === WorkspaceRole.OWNER && creator.user.status === 'ACTIVE'
        && !creator.user.mustChangePassword,
    })))
  }

  createKey(context: WorkspaceContext, input: CreateKeyInput) {
    if (input.scopes.some((scope) => !apiKeyScopes.includes(scope))) throw new BadRequestException()
    const token = 'chk_' + randomBytes(32).toString('base64url')
    return this.prisma.transaction(async (tx) => {
      await ensureOwner(tx, context)
      const { workspaceId, membershipId, actorId } = context
      const settings = await tx.workspaceAdminSettings.findUnique({ where: { workspaceId }, select: { apiKeysEnabled: true } })
      if (settings?.apiKeysEnabled === false) throw new ConflictException()
      const key = await tx.workspaceApiKey.create({ data: {
        name: cleanName(input.name), prefix: token.slice(0, 14), tokenHash: hashToken(token), scopes: input.scopes,
        creatorMembershipId: membershipId, workspaceId, expiresAt: new Date(Date.now() + input.days * 86_400_000),
      }, select: keySelect })
      await securityEvent(tx, workspaceId, actorId, 'API_KEY_CREATED', key.id, { prefix: key.prefix, scopes: key.scopes })
      return { key, token }
    }).catch(handleWrite)
  }

  revokeKey(context: WorkspaceContext, id: string) {
    return this.prisma.transaction(async (tx) => {
      await ensureOwner(tx, context)
      const where = { id, workspaceId: context.workspaceId }
      const result = await tx.workspaceApiKey.updateMany({ where: { ...where, revokedAt: null }, data: { revokedAt: new Date() } })
      if (!result.count && !await tx.workspaceApiKey.count({ where })) throw new NotFoundException()
      if (result.count) await securityEvent(tx, context.workspaceId, context.actorId, 'API_KEY_REVOKED', id)
    }).catch(handleWrite)
  }
}
