import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsEnum, IsIn, IsOptional, IsUUID, Matches } from 'class-validator'
import { CustomerRelationshipKind } from '../../generated/prisma/enums.js'
import { CustomerPath } from '../customers/customers.dto.js'

export const timelineKinds = ['ACTIVITY', 'NOTE', 'TASK_CREATED', 'TASK_COMPLETED', 'MERGE', 'TRANSACTION'] as const
export type TimelineKind = typeof timelineKinds[number]

export class TimelineQuery {
  @ApiPropertyOptional({ enum: timelineKinds })
  @IsOptional()
  @IsIn(timelineKinds)
  kind?: TimelineKind

  @ApiPropertyOptional({ description: 'The next cursor returned by timeline' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z~(?:ACTIVITY|NOTE|TASK_CREATED|TASK_COMPLETED|MERGE|TRANSACTION):[a-f0-9-]{36}$/)
  after?: string
}

export class CreateRelationshipInput {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  targetId!: string

  @ApiProperty({ enum: CustomerRelationshipKind })
  @IsEnum(CustomerRelationshipKind)
  kind!: CustomerRelationshipKind
}

export class RelationshipPath extends CustomerPath {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  relationshipId!: string
}
