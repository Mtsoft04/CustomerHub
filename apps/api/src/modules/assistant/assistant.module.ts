import { Body, Controller, Get, Header, Headers, HttpCode, Module, Post, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger'
import { DatabaseModule } from '../../database/database.module.js'
import { AnalyticsModule } from '../analytics/analytics.module.js'
import { AuthModule } from '../auth/auth.module.js'
import { Customer360Module } from '../customer-360/customer-360.module.js'
import { CustomersModule } from '../customers/customers.module.js'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { AskAssistantInput } from './assistant.dto.js'
import { AssistantService } from './assistant.service.js'
import { AssistantTools } from './assistant-tools.js'

@ApiBearerAuth()
@ApiTags('Workspace assistant')
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/assistant')
class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get()
  @RequirePermission('assistant.use')
  @Header('Cache-Control', 'no-store')
  capabilities(@CurrentWorkspace() context: WorkspaceContext) { return this.assistant.capabilities(context) }

  @Post('ask')
  @HttpCode(200)
  @RequirePermission('assistant.use')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Select and execute a read-only CRM tool inside the authorized workspace' })
  ask(@CurrentWorkspace() context: WorkspaceContext, @Body() input: AskAssistantInput, @Headers('authorization') authorization?: string) {
    return this.assistant.ask(context, input, authorization)
  }
}

@Module({
  imports: [DatabaseModule, AuthModule, CustomersModule, Customer360Module, AnalyticsModule],
  controllers: [AssistantController],
  providers: [WorkspaceContextGuard, AssistantService, AssistantTools],
})
export class AssistantModule {}
