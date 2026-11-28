import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseEnumPipe, Post, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'
import { DataPath, DuplicateInput, ExecuteImportInput, ExportCustomersInput, MergeCustomersInput, MergePreviewInput, ValidateImportInput, ViewInput } from './data.dto.js'
import { CustomerDataService } from './data.service.js'
import { CustomerMergeService } from './merge.service.js'
import { MAX_IMPORT_BYTES, type SpreadsheetFormat } from './spreadsheets.js'

const formats = { csv: 'csv', xlsx: 'xlsx' }
const contentTypes = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

function download(bytes: Buffer, name: string, format: SpreadsheetFormat) {
  return new StreamableFile(bytes, { type: contentTypes[format], disposition: `attachment; filename="${name}.${format}"` })
}

@ApiTags('Customer data tools')
@ApiBearerAuth()
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/customer-data')
export class CustomerDataController {
  constructor(private readonly data: CustomerDataService, private readonly merge: CustomerMergeService) {}

  @Post('imports')
  @RequirePermission('customers.import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_BYTES, files: 1, fields: 0 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  upload(@CurrentWorkspace() context: WorkspaceContext, @UploadedFile() file?: { originalname: string; buffer: Buffer }) {
    return this.data.upload(context, file)
  }

  @Get('imports')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.import')
  jobs(@CurrentWorkspace() context: WorkspaceContext, @Query() query: WorkspacePageQuery) {
    return this.data.jobs(context, query.after)
  }

  @Get('imports/:dataId')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.import')
  job(@CurrentWorkspace() context: WorkspaceContext, @Param() path: DataPath) {
    return this.data.job(context, path.dataId)
  }

  @Post('imports/:dataId/validate')
  @HttpCode(200)
  @RequirePermission('customers.import')
  validate(@CurrentWorkspace() context: WorkspaceContext, @Param() path: DataPath, @Body() input: ValidateImportInput) {
    return this.data.validate(context, path.dataId, input.mapping)
  }

  @Post('imports/:dataId/execute')
  @HttpCode(200)
  @RequirePermission('customers.import')
  execute(@CurrentWorkspace() context: WorkspaceContext, @Param() path: DataPath, @Body() input: ExecuteImportInput) {
    return this.data.execute(context, path.dataId, input)
  }

  @Get('imports/:dataId/errors')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @RequirePermission('customers.import')
  async errors(@CurrentWorkspace() context: WorkspaceContext, @Param() path: DataPath) {
    return download(await this.data.errorReport(context, path.dataId), 'customer-import-errors', 'csv')
  }

  @Get('template')
  @Header('X-Content-Type-Options', 'nosniff')
  @RequirePermission('customers.import')
  async template(@Query('format', new ParseEnumPipe(formats)) format: SpreadsheetFormat) {
    return download(await this.data.template(format), 'customer-import-template', format)
  }

  @Post('export')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @RequirePermission('customers.export')
  async export(@CurrentWorkspace() context: WorkspaceContext, @Body() input: ExportCustomersInput) {
    return download(await this.data.export(context, input), 'customers', input.format)
  }

  @Post('duplicates')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.read')
  duplicates(@CurrentWorkspace() context: WorkspaceContext, @Body() input: DuplicateInput) {
    return this.data.duplicates(context, input)
  }

  @Post('merge/preview')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.merge')
  previewMerge(@CurrentWorkspace() context: WorkspaceContext, @Body() input: MergePreviewInput) {
    return this.merge.preview(context, input)
  }

  @Post('merge/execute')
  @HttpCode(200)
  @RequirePermission('customers.merge')
  executeMerge(@CurrentWorkspace() context: WorkspaceContext, @Body() input: MergeCustomersInput) {
    return this.merge.execute(context, input)
  }

  @Get('views')
  @RequirePermission('customers.read')
  views(@CurrentWorkspace() context: WorkspaceContext) {
    return this.data.views(context)
  }

  @Post('views')
  @RequirePermission('customers.read')
  saveView(@CurrentWorkspace() context: WorkspaceContext, @Body() input: ViewInput) {
    return this.data.saveView(context, input)
  }

  @Delete('views/:dataId')
  @HttpCode(204)
  @RequirePermission('customers.read')
  deleteView(@CurrentWorkspace() context: WorkspaceContext, @Param() path: DataPath) {
    return this.data.deleteView(context, path.dataId)
  }
}
