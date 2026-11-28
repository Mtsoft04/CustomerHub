import { Controller, Get, Header, Param, ParseUUIDPipe, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import { CurrentSession, type AuthenticatedSession } from '../auth/auth.context.js'
import { WorkspaceMemberPage, WorkspacePage, WorkspacePageQuery, WorkspaceSummary } from './workspaces.dto.js'
import { WorkspacesService } from './workspaces.service.js'

@ApiTags('Workspaces')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: WorkspacePage })
  list(@CurrentSession() session: AuthenticatedSession, @Query() query: WorkspacePageQuery): Promise<WorkspacePage> {
    return this.workspaces.list(session.user.id, query.after)
  }

  @Get(':workspaceId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: WorkspaceSummary })
  @ApiNotFoundResponse({ description: 'Workspace is unavailable to the current user' })
  get(
    @CurrentSession() session: AuthenticatedSession,
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
  ): Promise<WorkspaceSummary> {
    return this.workspaces.get(session.user.id, workspaceId)
  }

  @Get(':workspaceId/members')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: WorkspaceMemberPage })
  @ApiNotFoundResponse({ description: 'Member list is unavailable to the current user' })
  members(
    @CurrentSession() session: AuthenticatedSession,
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query() query: WorkspacePageQuery,
  ): Promise<WorkspaceMemberPage> {
    return this.workspaces.listMembers(session.user.id, workspaceId, query.after)
  }
}
