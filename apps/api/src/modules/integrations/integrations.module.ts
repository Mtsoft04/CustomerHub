import { Body, Controller, Get, Header, Headers, HttpCode, Module, Param, Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { DatabaseModule } from '../../database/database.module.js'
import { PublicRoute } from '../auth/auth.context.js'
import { MAX_IMPORT_BYTES } from '../customer-data/spreadsheets.js'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'
import { IntegrationConnectors } from './integration-connectors.js'
import { ConflictPath, EditSourceInput, IntegrationPath, ResolveInput, RunPath, SourceInput, WebhookPath } from './integration.dto.js'
import { IntegrationService } from './integration.service.js'

@ApiBearerAuth()
@ApiTags('Data integrations')
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/integrations')
class IntegrationsController {
  constructor(private readonly service: IntegrationService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @RequirePermission('integrations.manage')
  list(@CurrentWorkspace() context: WorkspaceContext, @Query() query: WorkspacePageQuery) {
    return this.service.list(context, query.after)
  }

  @Get('profiles')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('integrations.manage')
  profiles(@CurrentWorkspace() context: WorkspaceContext) { return this.service.profiles(context) }

  @Post()
  @Header('Cache-Control', 'no-store')
  @RequirePermission('integrations.manage')
  create(@CurrentWorkspace() context: WorkspaceContext, @Body() input: SourceInput) { return this.service.create(context, input) }

  @Patch(':sourceId')
  @RequirePermission('integrations.manage')
  edit(@CurrentWorkspace() context: WorkspaceContext, @Param() path: IntegrationPath, @Body() input: EditSourceInput) {
    return this.service.edit(context, path.sourceId, input)
  }

  @Post(':sourceId/token')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('integrations.manage')
  rotate(@CurrentWorkspace() context: WorkspaceContext, @Param() path: IntegrationPath) { return this.service.rotate(context, path.sourceId) }

  @Post(':sourceId/pull')
  @HttpCode(200)
  @RequirePermission('integrations.manage')
  pull(@CurrentWorkspace() context: WorkspaceContext, @Param() path: IntegrationPath) { return this.service.pull(context, path.sourceId) }

  @Post(':sourceId/file')
  @HttpCode(200)
  @RequirePermission('integrations.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_BYTES, fields: 0, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  upload(@CurrentWorkspace() context: WorkspaceContext, @Param() path: IntegrationPath,
    @UploadedFile() file?: { originalname: string; buffer: Buffer }) {
    return this.service.upload(context, path.sourceId, file)
  }

  @Get(':sourceId/runs')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('integrations.manage')
  history(@CurrentWorkspace() context: WorkspaceContext, @Param() path: IntegrationPath, @Query() query: WorkspacePageQuery) {
    return this.service.history(context, path.sourceId, query.after)
  }

  @Get(':sourceId/runs/:runId/conflicts')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('integrations.manage')
  conflicts(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RunPath) {
    return this.service.conflicts(context, path.sourceId, path.runId)
  }

  @Post(':sourceId/runs/:runId/conflicts/:conflictId')
  @HttpCode(204)
  @RequirePermission('integrations.manage')
  resolve(@CurrentWorkspace() context: WorkspaceContext, @Param() path: ConflictPath, @Body() input: ResolveInput) {
    return this.service.resolve(context, path.sourceId, path.runId, path.conflictId, input.decision)
  }
}

@ApiTags('Data integrations')
@Controller('integrations/webhooks')
class IntegrationWebhookController {
  constructor(private readonly service: IntegrationService) {}

  @Post(':sourceId')
  @PublicRoute()
  @UseGuards(ThrottlerGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  ingest(@Param() path: WebhookPath, @Headers('x-customerhub-webhook-token') token: string | undefined, @Body() payload: unknown) {
    return this.service.webhook(path.sourceId, token, payload)
  }
}

@Module({
  imports: [DatabaseModule, ThrottlerModule.forRoot([{ ttl: 60000, limit: 30 }])],
  controllers: [IntegrationsController, IntegrationWebhookController],
  providers: [WorkspaceContextGuard, IntegrationService, IntegrationConnectors],
})
export class IntegrationsModule {}
