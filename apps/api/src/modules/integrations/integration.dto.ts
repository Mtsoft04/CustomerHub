import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger'
import { IsBoolean, IsEnum, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator'
import { IntegrationKind } from '../../generated/prisma/enums.js'
import { WorkspaceCustomerPath } from '../customers/customers.dto.js'

export class IntegrationPath extends WorkspaceCustomerPath {
  @ApiProperty()
  @IsUUID()
  sourceId!: string
}

export class RunPath extends IntegrationPath {
  @ApiProperty()
  @IsUUID()
  runId!: string
}

export class ConflictPath extends RunPath {
  @ApiProperty()
  @IsUUID()
  conflictId!: string
}

export class SourceInput {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name!: string

  @ApiProperty({ enum: IntegrationKind })
  @IsEnum(IntegrationKind)
  kind!: IntegrationKind

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{1,60}$/)
  profile?: string

  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  mapping!: Record<string, unknown>

  @ApiPropertyOptional({ nullable: true, minimum: 5, maximum: 10080 })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(10080)
  intervalMinutes?: number | null

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean
}

export class EditSourceInput extends PartialType(OmitType(SourceInput, ['kind', 'profile']), { skipNullProperties: false }) {}

export class ResolveInput {
  @ApiProperty({ enum: ['KEEP_EXISTING', 'ACCEPT_INCOMING'] })
  @IsIn(['KEEP_EXISTING', 'ACCEPT_INCOMING'])
  decision!: 'KEEP_EXISTING' | 'ACCEPT_INCOMING'
}

export class WebhookPath {
  @ApiProperty()
  @IsUUID()
  sourceId!: string
}
