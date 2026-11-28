import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { CustomerPath } from '../customers/customers.dto.js'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'
import {
  AssignCustomerInput, ClassificationInput, CustomerAssignmentBatch, EditFieldDefinitionInput,
  FieldDefinitionInput, SaveFieldValuesInput, SettingsPath, UpdateClassificationInput,
} from './settings.dto.js'
import { CustomerSettingsService } from './settings.service.js'

@ApiTags('Customer settings')
@ApiBearerAuth()
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId')
export class CustomerSettingsController {
  constructor(private readonly settings: CustomerSettingsService) {}

  @Get('customer-settings/classifications')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.read')
  classifications(@CurrentWorkspace() context: WorkspaceContext, @Query() query: WorkspacePageQuery) {
    return this.settings.classifications(context, query.after)
  }

  @Post('customer-settings/classifications')
  @RequirePermission('customers.manage_classification')
  createClassification(@CurrentWorkspace() context: WorkspaceContext, @Body() input: ClassificationInput) {
    return this.settings.createClassification(context, input)
  }

  @Patch('customer-settings/classifications/:settingId')
  @RequirePermission('customers.manage_classification')
  updateClassification(@CurrentWorkspace() context: WorkspaceContext, @Param() path: SettingsPath, @Body() input: UpdateClassificationInput) {
    return this.settings.updateClassification(context, path.settingId, input)
  }

  @Get('customer-settings/owners')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.assign')
  owners(@CurrentWorkspace() context: WorkspaceContext, @Query() query: WorkspacePageQuery) {
    return this.settings.owners(context, query.after)
  }

  @Get('customers/:customerId/classification')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.read')
  classification(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath) {
    return this.settings.getClassification(context, path.customerId)
  }

  @Patch('customers/:customerId/classification')
  @RequirePermission('customers.assign')
  assign(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Body() input: AssignCustomerInput) {
    return this.settings.assign(context, [path.customerId], input)
  }

  @Post('customer-settings/bulk-assignment')
  @HttpCode(200)
  @RequirePermission('customers.assign')
  bulkAssign(@CurrentWorkspace() context: WorkspaceContext, @Body() input: CustomerAssignmentBatch) {
    return this.settings.assign(context, input.ids, input)
  }

  @Get('customer-settings/fields')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.read')
  fields(@CurrentWorkspace() context: WorkspaceContext, @Query() query: WorkspacePageQuery) {
    return this.settings.definitions(context, query.after)
  }

  @Post('customer-settings/fields')
  @RequirePermission('customers.manage_custom_fields')
  createField(@CurrentWorkspace() context: WorkspaceContext, @Body() input: FieldDefinitionInput) {
    return this.settings.createDefinition(context, input)
  }

  @Patch('customer-settings/fields/:settingId')
  @RequirePermission('customers.manage_custom_fields')
  editField(@CurrentWorkspace() context: WorkspaceContext, @Param() path: SettingsPath, @Body() input: EditFieldDefinitionInput) {
    return this.settings.updateDefinition(context, path.settingId, input)
  }

  @Get('customers/:customerId/custom-fields')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.read')
  values(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath) {
    return this.settings.values(context, path.customerId)
  }

  @Patch('customers/:customerId/custom-fields')
  @HttpCode(204)
  @RequirePermission('customers.update')
  saveValues(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Body() input: SaveFieldValuesInput) {
    return this.settings.saveValues(context, path.customerId, input)
  }
}
