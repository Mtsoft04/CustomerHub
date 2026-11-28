import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { CustomerPath } from '../customers/customers.dto.js'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'
import { CreateNoteInput, CreateTaskInput, RecordPath, TaskQuery, UpdateNoteInput, UpdateTaskInput } from './records.dto.js'
import { CustomerRecordsService } from './records.service.js'

@ApiTags('Customer notes and tasks')
@ApiBearerAuth()
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/customers/:customerId')
export class CustomerRecordsController {
  constructor(private readonly records: CustomerRecordsService) {}

  @Get('notes')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('notes.read')
  notes(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Query() query: WorkspacePageQuery) {
    return this.records.notes(context, path.customerId, query.after)
  }

  @Post('notes')
  @RequirePermission('notes.create')
  createNote(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Body() input: CreateNoteInput) {
    return this.records.createNote(context, path.customerId, input)
  }

  @Patch('notes/:recordId')
  @RequirePermission('notes.update')
  updateNote(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RecordPath, @Body() input: UpdateNoteInput) {
    return this.records.updateNote(context, path.customerId, path.recordId, input)
  }

  @Delete('notes/:recordId')
  @HttpCode(204)
  @RequirePermission('notes.delete')
  archiveNote(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RecordPath) {
    return this.records.archive(context, path.customerId, path.recordId, 'note')
  }

  @Get('tasks')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('tasks.read')
  tasks(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Query() query: TaskQuery) {
    return this.records.tasks(context, path.customerId, query)
  }

  @Get('tasks/assignees')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('tasks.create')
  assignees(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Query() query: WorkspacePageQuery) {
    return this.records.assignees(context, path.customerId, query.after)
  }

  @Post('tasks')
  @RequirePermission('tasks.create')
  createTask(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Body() input: CreateTaskInput) {
    return this.records.createTask(context, path.customerId, input)
  }

  @Patch('tasks/:recordId')
  @RequirePermission('tasks.update')
  updateTask(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RecordPath, @Body() input: UpdateTaskInput) {
    return this.records.updateTask(context, path.customerId, path.recordId, input)
  }

  @Delete('tasks/:recordId')
  @HttpCode(204)
  @RequirePermission('tasks.delete')
  archiveTask(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RecordPath) {
    return this.records.archive(context, path.customerId, path.recordId, 'task')
  }
}
