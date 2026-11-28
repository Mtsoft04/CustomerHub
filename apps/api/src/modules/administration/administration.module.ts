import { Body, Controller, Get, Header, HttpCode, Module, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { DatabaseModule } from '../../database/database.module.js'
import { WorkspaceRole } from '../../generated/prisma/enums.js'
import { CurrentSession, type AuthenticatedSession } from '../auth/auth.context.js'
import { AuthModule } from '../auth/auth.module.js'
import { AuthService } from '../auth/auth.service.js'
import { CustomersModule } from '../customers/customers.module.js'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'
import { CreateKeyInput, EditMemberInput, MemberInput, NamedResource, OrganizationInput, PolicyInput, ProvisionMemberInput,
  SettingsInput } from './administration.dto.js'
import { AdministrationService } from './administration.service.js'
import { MachineAccess, MachineController } from './machine.controller.js'
import { RetentionWorker } from './retention-worker.js'

@ApiBearerAuth()
@ApiTags('Workspace administration')
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/administration')
class WorkspaceAdministrationController {
  constructor(private readonly admin: AdministrationService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @RequirePermission('administration.read')
  workspace(@CurrentWorkspace() context: WorkspaceContext) { return this.admin.workspace(context) }

  @Patch()
  @RequirePermission('administration.manage')
  rename(@CurrentWorkspace() context: WorkspaceContext, @Body() input: NamedResource) {
    return this.admin.renameWorkspace(context, input)
  }

  @Put('settings')
  @RequirePermission('administration.manage')
  settings(@CurrentWorkspace() context: WorkspaceContext, @Body() input: SettingsInput) {
    return this.admin.saveSettings(context, input)
  }

  @Get('members')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('administration.read')
  members(@CurrentWorkspace() context: WorkspaceContext, @Query() query: WorkspacePageQuery) {
    return this.admin.members(context, query.after)
  }

  @Post('members')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('administration.manage')
  add(@CurrentWorkspace() context: WorkspaceContext, @Body() input: MemberInput) {
    return this.admin.addMember(context, input)
  }

  @Post('members/provision')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('administration.manage')
  provision(@CurrentWorkspace() context: WorkspaceContext, @Body() input: ProvisionMemberInput) {
    return this.admin.addMember(context, input, input)
  }

  @Patch('members/:memberId')
  @RequirePermission('administration.manage')
  edit(@CurrentWorkspace() context: WorkspaceContext, @Param('memberId', ParseUUIDPipe) memberId: string, @Body() input: EditMemberInput) {
    return this.admin.updateMember(context, memberId, input)
  }

  @Get('permissions')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('administration.read')
  permissions(@CurrentWorkspace() context: WorkspaceContext) { return this.admin.policies(context) }

  @Put('permissions/:role')
  @HttpCode(204)
  @RequirePermission('administration.manage')
  savePolicy(@CurrentWorkspace() context: WorkspaceContext, @Param('role', new ParseEnumPipe(WorkspaceRole)) role: WorkspaceRole,
    @Body() input: PolicyInput) {
    return this.admin.savePolicy(context, role, input.denied)
  }

  @Get('security')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('administration.read')
  security(@CurrentWorkspace() context: WorkspaceContext, @Query() query: WorkspacePageQuery) {
    return this.admin.workspaceEvents(context, query.after)
  }

  @Get('keys')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('administration.manage')
  keys(@CurrentWorkspace() context: WorkspaceContext, @Query() query: WorkspacePageQuery) {
    return this.admin.keys(context, query.after)
  }

  @Post('keys')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('administration.manage')
  createKey(@CurrentWorkspace() context: WorkspaceContext, @Body() input: CreateKeyInput) {
    return this.admin.createKey(context, input)
  }

  @Post('keys/:keyId/revoke')
  @HttpCode(204)
  @RequirePermission('administration.manage')
  revoke(@CurrentWorkspace() context: WorkspaceContext, @Param('keyId', ParseUUIDPipe) keyId: string) {
    return this.admin.revokeKey(context, keyId)
  }
}

@ApiBearerAuth()
@ApiTags('Organization administration')
@Controller('administration/organizations')
class OrganizationsController {
  constructor(private readonly admin: AdministrationService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentSession() session: AuthenticatedSession, @Query() query: WorkspacePageQuery) {
    return this.admin.organizations(session.user.id, query.after)
  }

  @Post()
  create(@CurrentSession() session: AuthenticatedSession, @Body() input: OrganizationInput) {
    return this.admin.createOrganization(session.user.id, input)
  }

  @Patch(':organizationId')
  update(@CurrentSession() session: AuthenticatedSession, @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() input: NamedResource) {
    return this.admin.updateOrganization(session.user.id, organizationId, input)
  }

  @Post(':organizationId/workspaces')
  createWorkspace(@CurrentSession() session: AuthenticatedSession, @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() input: NamedResource) {
    return this.admin.createWorkspace(session.user.id, organizationId, input)
  }
}

@ApiBearerAuth()
@ApiTags('Account administration')
@Controller('account')
class AccountController {
  constructor(private readonly admin: AdministrationService, private readonly auth: AuthService) {}

  @Get('sessions')
  @Header('Cache-Control', 'no-store')
  sessions(@CurrentSession() session: AuthenticatedSession, @Query() query: WorkspacePageQuery) {
    return this.admin.sessions(session.user.id, session.id, query.after)
  }

  @Patch('sessions/:sessionId')
  @HttpCode(204)
  revoke(@CurrentSession() session: AuthenticatedSession, @Param('sessionId', ParseUUIDPipe) sessionId: string) {
    return this.auth.revokeSession(session, sessionId)
  }

  @Get('security')
  @Header('Cache-Control', 'no-store')
  security(@CurrentSession() session: AuthenticatedSession, @Query() query: WorkspacePageQuery) {
    return this.admin.accountEvents(session.user.id, query.after)
  }
}

@Module({
  imports: [DatabaseModule, AuthModule, CustomersModule],
  providers: [AdministrationService, WorkspaceContextGuard, MachineAccess, RetentionWorker],
  controllers: [WorkspaceAdministrationController, OrganizationsController, AccountController, MachineController],
})
export class AdministrationModule {}
