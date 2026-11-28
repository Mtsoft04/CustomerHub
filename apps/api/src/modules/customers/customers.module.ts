import { CustomerDataController } from '../customer-data/data.controller.js'
import { CustomerDataService } from '../customer-data/data.service.js'
import { CustomerMergeService } from '../customer-data/merge.service.js'
import { CustomerSettingsController } from '../customer-settings/settings.controller.js'
import { CustomerSettingsService } from '../customer-settings/settings.service.js'
import { CustomerRecordsController } from '../customer-records/records.controller.js'
import { CustomerRecordsService } from '../customer-records/records.service.js'
import { AuditController } from '../audit/audit.controller.js'
import { WorkspaceContextGuard } from '../workspaces/workspace-context.js'
import { Module } from '@nestjs/common'
import { DatabaseModule } from '../../database/database.module.js'
import { CustomersController } from './customers.controller.js'
import { CustomersService } from './customers.service.js'

@Module({
  imports: [DatabaseModule],
  exports: [CustomersService, CustomerDataService],
  controllers: [CustomersController, AuditController, CustomerRecordsController, CustomerSettingsController, CustomerDataController],
  providers: [WorkspaceContextGuard, CustomersService, CustomerRecordsService, CustomerSettingsService, CustomerDataService, CustomerMergeService],
})
export class CustomersModule {}
