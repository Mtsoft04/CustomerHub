import { Body, Controller, Delete, Get, Header, HttpCode, Module, Param, Post, Query, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { DatabaseModule } from '../../database/database.module.js'
import { CustomerPath } from '../customers/customers.dto.js'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'
import { CreateRelationshipInput, RelationshipPath, TimelineQuery } from './customer-360.dto.js'
import { Customer360Service } from './customer-360.service.js'

@ApiTags('Customer 360')
@ApiBearerAuth()
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/customers/:customerId/360')
class Customer360Controller {
  constructor(private readonly service: Customer360Service) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.read')
  profile(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath) {
    return this.service.profile(context, path.customerId)
  }

  @Get('timeline')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.read')
  timeline(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Query() query: TimelineQuery) {
    return this.service.timeline(context, path.customerId, query)
  }

  @Get('relationships')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.read')
  relationships(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Query() query: WorkspacePageQuery) {
    return this.service.relationships(context, path.customerId, query.after)
  }

  @Post('relationships')
  @RequirePermission('customers.relationships_write')
  create(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Body() input: CreateRelationshipInput) {
    return this.service.addRelationship(context, path.customerId, input)
  }

  @Delete('relationships/:relationshipId')
  @HttpCode(204)
  @RequirePermission('customers.relationships_write')
  remove(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RelationshipPath) {
    return this.service.removeRelationship(context, path.customerId, path.relationshipId)
  }
}

@Module({ exports: [Customer360Service], imports: [DatabaseModule], providers: [WorkspaceContextGuard, Customer360Service], controllers: [Customer360Controller] })
export class Customer360Module {}
