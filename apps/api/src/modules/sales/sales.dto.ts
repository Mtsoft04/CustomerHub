import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger'
import { IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator'
import { WorkspaceCustomerPath } from '../customers/customers.dto.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'

const stagePattern = /^[A-Z0-9_-]{1,60}$/
const datePattern = /^\d{4}-\d{2}-\d{2}$/

export class OpportunityPath extends WorkspaceCustomerPath {
  @ApiProperty()
  @IsUUID()
  opportunityId!: string
}

export class StagePath extends WorkspaceCustomerPath {
  @ApiProperty()
  @Matches(stagePattern)
  stageKey!: string
}

export class BoardQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customerId?: string
}

export class OpportunityQuery extends WorkspacePageQuery {
  @ApiProperty()
  @Matches(stagePattern)
  stageKey!: string

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customerId?: string
}

export class OpportunityInput {
  @ApiProperty()
  @IsUUID()
  customerId!: string

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(stagePattern)
  stageKey?: string

  @ApiProperty()
  @IsString()
  @MaxLength(160)
  title!: string

  @ApiProperty({ example: '1250000.00' })
  @Matches(/^\d{1,16}(?:\.\d{1,2})?$/)
  amount!: string

  @ApiProperty({ example: 'VND' })
  @Matches(/^[A-Z]{3}$/)
  currency!: string

  @ApiPropertyOptional({ format: 'date', nullable: true })
  @IsOptional()
  @Matches(datePattern)
  expectedCloseOn?: string | null

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null
}

export class EditOpportunityInput extends PartialType(OmitType(OpportunityInput, ['customerId', 'stageKey']), { skipNullProperties: false }) {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number
}

export class MoveOpportunityInput {
  @ApiProperty()
  @Matches(stagePattern)
  stageKey!: string

  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number
}

export class StageInput {
  @ApiProperty()
  @IsString()
  @MaxLength(80)
  name!: string

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  probability?: number
}

export class StageEditInput extends PartialType(StageInput, { skipNullProperties: false }) {}

export class ForecastQuery extends BoardQuery {
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @Matches(datePattern)
  from?: string

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @Matches(datePattern)
  to?: string
}
