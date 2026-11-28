import { Controller, ForbiddenException, Get, Header, Headers, Injectable, Param, ParseUUIDPipe, Query, UnauthorizedException } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { PrismaService } from '../../database/prisma.service.js'
import { PublicRoute } from '../auth/auth.context.js'
import { hashToken } from '../auth/auth.service.js'
import { CustomerQuery } from '../customers/customers.dto.js'
import { CustomersService } from '../customers/customers.service.js'
import type { ApiKeyScope } from './administration.dto.js'

@Injectable()
export class MachineAccess {
  constructor(private readonly prisma: PrismaService) {}

  async authorize(workspaceId: string, authorization: string | undefined, scope: ApiKeyScope) {
    const token = authorization?.match(/^Bearer (chk_[A-Za-z0-9_-]{43})$/i)?.[1]
    if (!token) throw new UnauthorizedException()
    const now = new Date()
    const row = await this.prisma.client.workspaceApiKey.findUnique({
      where: { tokenHash: hashToken(token), workspaceId, revokedAt: null, expiresAt: { gt: now },
        creator: { role: 'OWNER', disabledAt: null, user: { status: 'ACTIVE', mustChangePassword: false } } },
      select: { id: true, scopes: true, lastUsedAt: true, creator: { select: {
        userId: true, workspace: { select: { id: true, name: true, slug: true, adminSettings: { select: { apiKeysEnabled: true } } } },
      } } },
    })
    if (!row || row.creator.workspace.adminSettings?.apiKeysEnabled === false) throw new UnauthorizedException()
    if (!row.scopes.includes(scope)) throw new ForbiddenException()
    const stale = new Date(now.getTime() - 3_600_000)
    if (!row.lastUsedAt || row.lastUsedAt < stale) await this.prisma.client.workspaceApiKey.updateMany({
      where: { id: row.id, revokedAt: null, OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: stale } }] },
      data: { lastUsedAt: now },
    })
    return row.creator
  }
}

@ApiTags('Machine access')
@ApiBearerAuth()
@PublicRoute()
@Controller('machine/workspaces/:workspaceId')
export class MachineController {
  constructor(private readonly keys: MachineAccess, private readonly customers: CustomersService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async workspace(@Param('workspaceId', ParseUUIDPipe) workspaceId: string, @Headers('authorization') authorization?: string) {
    const { workspace: { id, name, slug } } = await this.keys.authorize(workspaceId, authorization, 'workspace.read')
    return { id, name, slug }
  }

  @Get('customers')
  @Header('Cache-Control', 'no-store')
  async list(@Param('workspaceId', ParseUUIDPipe) workspaceId: string, @Query() query: CustomerQuery,
    @Headers('authorization') authorization?: string) {
    const { userId } = await this.keys.authorize(workspaceId, authorization, 'customers.read')
    return this.customers.list(userId, workspaceId, query)
  }
}
