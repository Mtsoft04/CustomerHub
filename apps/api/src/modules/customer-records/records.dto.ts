import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { IsBoolean, IsEnum, IsISO8601, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator'
import { CustomerTaskPriority, CustomerTaskStatus } from '../../generated/prisma/enums.js'
import { CustomerPath } from '../customers/customers.dto.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'

const Trim = () => Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
const OptionalValue = () => ValidateIf((_, value: unknown) => value !== undefined)

export class RecordPath extends CustomerPath {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  recordId!: string
}

export class CreateNoteInput {
  @ApiProperty({ maxLength: 4000 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  body!: string

  @ApiPropertyOptional()
  @OptionalValue()
  @IsBoolean()
  isPinned?: boolean
}

export class UpdateNoteInput extends PartialType(CreateNoteInput, { skipNullProperties: false }) {}

export class CreateTaskInput {
  @ApiProperty({ maxLength: 160 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 4000 })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string | null

  @ApiPropertyOptional({ enum: CustomerTaskPriority })
  @OptionalValue()
  @IsEnum(CustomerTaskPriority)
  priority?: CustomerTaskPriority

  @ApiPropertyOptional({ enum: CustomerTaskStatus })
  @OptionalValue()
  @IsEnum(CustomerTaskStatus)
  status?: CustomerTaskStatus

  @ApiPropertyOptional({ format: 'date-time', nullable: true, type: String })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  dueAt?: string | null

  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  @IsOptional()
  @IsUUID()
  assigneeId?: string | null

  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  @IsOptional()
  @IsUUID()
  contactId?: string | null
}

export class UpdateTaskInput extends PartialType(CreateTaskInput, { skipNullProperties: false }) {}

export class TaskQuery extends WorkspacePageQuery {
  @ApiPropertyOptional({ enum: CustomerTaskStatus })
  @IsOptional()
  @IsEnum(CustomerTaskStatus)
  status?: CustomerTaskStatus
}
