import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common'
import {
  ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse,
  ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger'
import { CurrentSession, type AuthenticatedSession } from '../auth/auth.context.js'
import { CustomerPath } from '../customers/customers.dto.js'
import { ActivityPageResponse, ActivityPath, ActivityQuery, ActivityResponse, CreateActivityInput, UpdateActivityInput } from './activities.dto.js'
import { ActivitiesService } from './activities.service.js'

@ApiTags('Customer activities')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@ApiNotFoundResponse({ description: 'The activity or customer is unavailable in this workspace' })
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/customers/:customerId/activities')
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ActivityPageResponse })
  @RequirePermission('activities.read')
  list(@CurrentSession() session: AuthenticatedSession, @Param() params: CustomerPath, @Query() query: ActivityQuery) {
    return this.activities.list(session.user.id, params.workspaceId, params.customerId, query)
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: ActivityResponse })
  @RequirePermission('activities.create')
  create(@CurrentWorkspace() workspace: WorkspaceContext, @Param() params: CustomerPath, @Body() body: CreateActivityInput) {
    return this.activities.create(workspace, params.customerId, body)
  }

  @Patch(':activityId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ActivityResponse })
  @RequirePermission('activities.update')
  update(@CurrentWorkspace() workspace: WorkspaceContext, @Param() params: ActivityPath, @Body() body: UpdateActivityInput) {
    return this.activities.update(workspace, params.customerId, params.activityId, body)
  }

  @Delete(':activityId')
  @HttpCode(204)
  @ApiNoContentResponse()
  @RequirePermission('activities.delete')
  archive(@CurrentWorkspace() workspace: WorkspaceContext, @Param() params: ActivityPath) {
    return this.activities.archive(workspace, params.customerId, params.activityId)
  }
}
