import { Controller, Get, Header, Module, Query, StreamableFile, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger'
import { DatabaseModule } from '../../database/database.module.js'
import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { AnalyticsQuery, ReportQuery } from './analytics.dto.js'
import { AnalyticsService } from './analytics.service.js'

@ApiTags('Customer analytics')
@ApiBearerAuth()
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/analytics')
class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Workspace counts and customer breakdowns at Vietnam calendar boundaries' })
  @RequirePermission('analytics.read')
  dashboard(@CurrentWorkspace() context: WorkspaceContext, @Query() query: AnalyticsQuery) {
    return this.analytics.dashboard(context, query)
  }

  @Get('report')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Preview a report grouped by the selected dimension' })
  @RequirePermission('analytics.read')
  report(@CurrentWorkspace() context: WorkspaceContext, @Query() query: ReportQuery) {
    return this.analytics.report(context, query, query.dimension ?? 'growth')
  }

  @Get('export')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Download a filtered report as CSV or XLSX' })
  @RequirePermission('analytics.export')
  async download(@CurrentWorkspace() context: WorkspaceContext, @Query() query: ReportQuery) {
    const { bytes, format, dimension } = await this.analytics.export(context, query)
    return new StreamableFile(bytes, {
      type: format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: `attachment; filename="customer-${dimension}.${format}"`,
    })
  }
}

@Module({ exports: [AnalyticsService], imports: [DatabaseModule], controllers: [AnalyticsController], providers: [AnalyticsService, WorkspaceContextGuard] })
export class AnalyticsModule {}
