import { Controller, Delete, Get, Header, HttpCode, Module, Param, Post, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common'
import { FileInterceptor, MulterModule } from '@nestjs/platform-express'
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger'
import { DatabaseModule } from '../../database/database.module.js'
import { CustomerPath } from '../customers/customers.dto.js'
import { RecordPath } from '../customer-records/records.dto.js'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'
import { CustomerAttachmentsService, type UploadFile } from './attachments.service.js'
import { CustomerFileStorage, PrivateLocalFileStorage, uploadLimit } from './customer-file-storage.js'

@ApiTags('Customer attachments')
@ApiBearerAuth()
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/customers/:customerId/attachments')
class CustomerAttachmentsController {
  constructor(private readonly attachments: CustomerAttachmentsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @RequirePermission('attachments.read')
  list(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Query() query: WorkspacePageQuery) {
    return this.attachments.list(context, path.customerId, query.after)
  }

  @Post()
  @RequirePermission('attachments.upload')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  upload(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @UploadedFile() file?: UploadFile) {
    return this.attachments.upload(context, path.customerId, file)
  }

  @Get(':recordId/download')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @RequirePermission('attachments.read')
  async download(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RecordPath) {
    const { record, stream } = await this.attachments.download(context, path.customerId, path.recordId)
    const name = encodeURIComponent(record.originalName).replace(/['()*]/g, (character) => '%' + character.charCodeAt(0).toString(16))
    return new StreamableFile(stream, {
      type: record.mimeType, length: record.sizeBytes, disposition: `attachment; filename*=UTF-8''${name}`,
    })
  }

  @Delete(':recordId')
  @HttpCode(204)
  @RequirePermission('attachments.delete')
  archive(@CurrentWorkspace() context: WorkspaceContext, @Param() path: RecordPath) {
    return this.attachments.archive(context, path.customerId, path.recordId)
  }
}

@Module({
  imports: [DatabaseModule, MulterModule.registerAsync({ useFactory: () => ({ limits: { fileSize: uploadLimit(), files: 1, fields: 0 } }) })],
  controllers: [CustomerAttachmentsController],
  providers: [WorkspaceContextGuard, CustomerAttachmentsService, { provide: CustomerFileStorage, useClass: PrivateLocalFileStorage }],
})
export class CustomerAttachmentsModule {}
