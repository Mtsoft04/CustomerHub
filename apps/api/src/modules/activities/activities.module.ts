import { WorkspaceContextGuard } from '../workspaces/workspace-context.js'
import { Module } from '@nestjs/common'
import { DatabaseModule } from '../../database/database.module.js'
import { ActivitiesController } from './activities.controller.js'
import { ActivitiesService } from './activities.service.js'

@Module({
  imports: [DatabaseModule],
  controllers: [ActivitiesController],
  providers: [WorkspaceContextGuard, ActivitiesService],
})
export class ActivitiesModule {}
