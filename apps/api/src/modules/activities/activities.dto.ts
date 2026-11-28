import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { IsEnum, IsISO8601, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator'
import { ActivityType } from '../../generated/prisma/enums.js'
import { CustomerPath } from '../customers/customers.dto.js'

const Trim = () => Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)

export class ActivityPath extends CustomerPath {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  activityId!: string
}

export class ActivityQuery {
  @ApiPropertyOptional({ description: 'Cursor from the preceding response' })
  @IsOptional()
  @IsString()
  @MaxLength(61)
  after?: string

  @ApiPropertyOptional({ enum: ActivityType })
  @IsOptional()
  @IsEnum(ActivityType)
  type?: ActivityType

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string
}

export class CreateActivityInput {
  @ApiProperty({ enum: ActivityType })
  @IsEnum(ActivityType)
  type!: ActivityType

  @ApiProperty({ maxLength: 160 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  subject!: string

  @ApiPropertyOptional({ type: String, maxLength: 4000, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string | null

  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/)
  occurredAt!: string

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @IsUUID()
  contactId?: string | null

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @IsUUID()
  responsibleId?: string | null
}

export class UpdateActivityInput extends PartialType(CreateActivityInput, { skipNullProperties: false }) {}

export class ActivityAuthor {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty()
  displayName!: string
}

export class ActivityResponse extends CreateActivityInput {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty({ type: ActivityAuthor })
  author!: ActivityAuthor

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date

  @ApiPropertyOptional({ type: ActivityAuthor, nullable: true })
  responsible?: ActivityAuthor | null
}

export class ActivityPageResponse {
  @ApiProperty({ type: [ActivityResponse] })
  items!: ActivityResponse[]

  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null
}
