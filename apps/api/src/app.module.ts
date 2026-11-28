import { CustomerAttachmentsModule } from './modules/customer-attachments/attachments.module.js'
import { fileURLToPath } from 'node:url'
import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { APP_FILTER } from '@nestjs/core'
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js'
import { validateEnvironment } from './config/environment.js'
import { AnalyticsModule } from './modules/analytics/analytics.module.js'
import { ActivitiesModule } from './modules/activities/activities.module.js'
import { AuthModule } from './modules/auth/auth.module.js'
import { Customer360Module } from './modules/customer-360/customer-360.module.js'
import { CustomersModule } from './modules/customers/customers.module.js'
import { IntegrationsModule } from './modules/integrations/integrations.module.js'
import { HealthModule } from './modules/health/health.module.js'
import { NotificationsModule } from './modules/notifications/notifications.module.js'
import { AssistantModule } from './modules/assistant/assistant.module.js'
import { AdministrationModule } from './modules/administration/administration.module.js'
import { SalesModule } from './modules/sales/sales.module.js'
import { WorkflowsModule } from './modules/workflows/workflows.module.js'
import { WorkspacesModule } from './modules/workspaces/workspaces.module.js'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      ignoreEnvFile: process.env.NODE_ENV === 'production',
      envFilePath: fileURLToPath(new URL('../.env', import.meta.url)),
      validate: validateEnvironment,
    }),
    HealthModule,
    AuthModule,
    WorkspacesModule,
    CustomersModule,
    Customer360Module,
    ActivitiesModule,
    AnalyticsModule,
    IntegrationsModule,
    SalesModule,
    WorkflowsModule,
    NotificationsModule,
    AdministrationModule,
    AssistantModule,
    CustomerAttachmentsModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: HttpExceptionFilter }],
})
export class AppModule {}
