import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsOptional, IsUUID } from 'class-validator'
import { WorkspaceRole } from '../../generated/prisma/enums.js'

export class WorkspacePageQuery {
  @ApiPropertyOptional({ format: 'uuid', description: 'Cursor from the preceding page' })
  @IsOptional()
  @IsUUID()
  after?: string
}

export class WorkspaceSummary {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty()
  name!: string

  @ApiProperty()
  slug!: string

  @ApiProperty({ format: 'uuid' })
  organizationId!: string

  @ApiProperty({ enum: WorkspaceRole })
  role!: WorkspaceRole
}

export class WorkspaceMemberSummary {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty({ format: 'uuid' })
  userId!: string

  @ApiProperty()
  displayName!: string

  @ApiProperty({ enum: WorkspaceRole })
  role!: WorkspaceRole
}

export class WorkspacePage {
  @ApiProperty({ type: [WorkspaceSummary] })
  items!: WorkspaceSummary[]

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  nextCursor!: string | null
}

export class WorkspaceMemberPage {
  @ApiProperty({ type: [WorkspaceMemberSummary] })
  items!: WorkspaceMemberSummary[]

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  nextCursor!: string | null
}
