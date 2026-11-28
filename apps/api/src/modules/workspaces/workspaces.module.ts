import { Module } from '@nestjs/common'
import { DatabaseModule } from '../../database/database.module.js'
import { WorkspacesController } from './workspaces.controller.js'
import { WorkspacesService } from './workspaces.service.js'

@Module({
  imports: [DatabaseModule],
  controllers: [WorkspacesController],
  providers: [WorkspacesService],
})
export class WorkspacesModule {}
