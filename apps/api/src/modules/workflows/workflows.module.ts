import { Body, Controller, Get, Header, HttpCode, Module, Param, Patch, Post, Query, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { DatabaseModule } from '../../database/database.module.js'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'
import { EditRuleInput, ReminderPath, RemindersQuery, RuleInput, RulePath, RuleStateInput, RunInput, RunPath } from './workflow.dto.js'
import { WorkflowService } from './workflow.service.js'
import { WorkflowWorker } from './workflow-worker.js'

@ApiBearerAuth()
@ApiTags('Workflows')
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/workflows')
class WorkflowsController {
  constructor(private readonly workflows: WorkflowService) {}

  @Get('rules')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('workflows.manage')
  rules(@CurrentWorkspace() context: WorkspaceContext) { return this.workflows.rules(context) }

  @Get('options')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('workflows.manage')
  options(@CurrentWorkspace() context: WorkspaceContext) { return this.workflows.options(context) }

  @Post('rules')
  @RequirePermission('workflows.manage')
  create(@CurrentWorkspace() context: WorkspaceContext, @Body() input: RuleInput) { return this.workflows.save(context, input) }

  @Patch('rules/:ruleId')
  @RequirePermission('workflows.manage')
  edit(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RulePath, @Body() input: EditRuleInput) {
    return this.workflows.save(context, input, path.ruleId)
  }

  @Patch('rules/:ruleId/state')
  @RequirePermission('workflows.manage')
  state(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RulePath, @Body() input: RuleStateInput) {
    return this.workflows.state(context, path.ruleId, input)
  }

  @Post('rules/:ruleId/run')
  @RequirePermission('workflows.manage')
  run(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RulePath, @Body() input: RunInput) {
    return this.workflows.manual(context, path.ruleId, input)
  }

  @Get('runs')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('workflows.manage')
  history(@CurrentWorkspace() context: WorkspaceContext, @Query() query: WorkspacePageQuery) {
    return this.workflows.history(context, query.after)
  }

  @Post('runs/:runId/retry')
  @HttpCode(204)
  @RequirePermission('workflows.manage')
  retry(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RunPath) { return this.workflows.retry(context, path.runId) }

  @Get('reminders')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('workflows.reminders_read')
  reminders(@CurrentWorkspace() context: WorkspaceContext, @Query() query: RemindersQuery) {
    return this.workflows.reminders(context, query)
  }

  @Post('reminders/:reminderId/complete')
  @HttpCode(204)
  @RequirePermission('workflows.reminders_complete')
  complete(@CurrentWorkspace() context: WorkspaceContext, @Param() path: ReminderPath) {
    return this.workflows.complete(context, path.reminderId)
  }
}

@Module({ imports: [DatabaseModule], controllers: [WorkflowsController], providers: [WorkflowService, WorkflowWorker, WorkspaceContextGuard] })
export class WorkflowsModule {}
