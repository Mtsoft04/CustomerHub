import { Body, Controller, Get, Header, Module, Param, Patch, Post, Query, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { DatabaseModule } from '../../database/database.module.js'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'
import { BoardQuery, EditOpportunityInput, ForecastQuery, MoveOpportunityInput, OpportunityInput, OpportunityPath,
  OpportunityQuery, StageEditInput, StageInput, StagePath } from './sales.dto.js'
import { SalesService } from './sales.service.js'

@ApiBearerAuth()
@ApiTags('Sales pipeline')
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/sales')
class SalesController {
  constructor(private readonly service: SalesService) {}

  @Get('board')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('sales.read')
  board(@CurrentWorkspace() context: WorkspaceContext, @Query() query: BoardQuery) { return this.service.board(context, query) }

  @Get('opportunities')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('sales.read')
  list(@CurrentWorkspace() context: WorkspaceContext, @Query() query: OpportunityQuery) { return this.service.list(context, query) }

  @Post('opportunities')
  @RequirePermission('sales.write')
  create(@CurrentWorkspace() context: WorkspaceContext, @Body() data: OpportunityInput) { return this.service.create(context, data) }

  @Patch('opportunities/:opportunityId')
  @RequirePermission('sales.write')
  update(@CurrentWorkspace() context: WorkspaceContext, @Param() path: OpportunityPath, @Body() data: EditOpportunityInput) {
    return this.service.update(context, path.opportunityId, data)
  }

  @Patch('opportunities/:opportunityId/stage')
  @RequirePermission('sales.write')
  move(@CurrentWorkspace() context: WorkspaceContext, @Param() path: OpportunityPath, @Body() data: MoveOpportunityInput) {
    return this.service.move(context, path.opportunityId, data)
  }

  @Get('opportunities/:opportunityId/history')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('sales.read')
  history(@CurrentWorkspace() context: WorkspaceContext, @Param() path: OpportunityPath, @Query() query: WorkspacePageQuery) {
    return this.service.history(context, path.opportunityId, query.after)
  }

  @Post('stages')
  @RequirePermission('sales.stages')
  createStage(@CurrentWorkspace() context: WorkspaceContext, @Body() data: StageInput) { return this.service.stage(context, data) }

  @Patch('stages/:stageKey')
  @RequirePermission('sales.stages')
  editStage(@CurrentWorkspace() context: WorkspaceContext, @Param() path: StagePath, @Body() data: StageEditInput) {
    return this.service.stage(context, data, path.stageKey)
  }

  @Get('forecast')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('sales.read')
  forecast(@CurrentWorkspace() context: WorkspaceContext, @Query() query: ForecastQuery) { return this.service.forecast(context, query) }
}

@Module({ imports: [DatabaseModule], controllers: [SalesController], providers: [SalesService, WorkspaceContextGuard] })
export class SalesModule {}
