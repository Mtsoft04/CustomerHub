import { Controller, Get, Header, NotFoundException, Param, Query, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger'
import { IsIn, IsOptional } from 'class-validator'
import { PrismaService } from '../../database/prisma.service.js'
import { archiveRoles, workspaceScope } from '../customers/customer-access.js'
import { CustomerPath } from '../customers/customers.dto.js'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'

const actions = ['CREATE', 'UPDATE', 'SOFT_DELETE', 'RESTORE', 'ASSIGN', 'STATUS_CHANGE', 'BULK_UPDATE', 'IMPORT', 'EXPORT', 'MERGE']

class AuditQuery extends WorkspacePageQuery {
  @ApiPropertyOptional({ enum: actions })
  @IsOptional()
  @IsIn(actions)
  action?: string
}

@ApiTags('Customer audit')
@ApiBearerAuth()
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/customers/:customerId/audit')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @RequirePermission('audit_logs.read')
  async list(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Query() query: AuditQuery) {
    const workspace = { id: context.workspaceId, ...workspaceScope(context.actorId, archiveRoles) }
    const customer = await this.prisma.client.customer.findUnique({
      where: { id: path.customerId, workspaceId: context.workspaceId, workspace },
      select: { id: true },
    })
    if (!customer) throw new NotFoundException()

    const where = { workspaceId: context.workspaceId, customerId: customer.id, workspace, action: query.action }
    const anchor = query.after
      ? await this.prisma.client.auditLog.findUnique({
        where: { ...where, id: query.after }, select: { id: true, createdAt: true },
      })
      : null
    if (query.after && !anchor) throw new NotFoundException()

    const records = await this.prisma.client.auditLog.findMany({
      where: {
        ...where,
        OR: anchor ? [
          { createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } },
        ] : undefined,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 26,
      select: {
        id: true, action: true, entityType: true, entityId: true, before: true, after: true, changedFields: true,
        createdAt: true, requestId: true, actor: { select: { id: true, displayName: true } },
      },
    })
    const items = records.slice(0, 25)
    return { items, nextCursor: records.length > 25 ? items[24].id : null }
  }
}
