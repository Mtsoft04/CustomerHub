import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger'
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, MaxLength, Min, ValidateIf } from 'class-validator'
import { WorkflowTrigger } from '../../generated/prisma/enums.js'
import { WorkspaceCustomerPath } from '../customers/customers.dto.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'

export class RulePath extends WorkspaceCustomerPath {
  @ApiProperty()
  @IsUUID()
  ruleId!: string
}
export class RunPath extends WorkspaceCustomerPath {
  @ApiProperty()
  @IsUUID()
  runId!: string
}
export class ReminderPath extends WorkspaceCustomerPath {
  @ApiProperty()
  @IsUUID()
  reminderId!: string
}
export class RuleInput {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  name!: string

  @ApiProperty({ enum: WorkflowTrigger })
  @IsEnum(WorkflowTrigger)
  trigger!: WorkflowTrigger

  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject()
  conditions!: Record<string, unknown>

  @ApiProperty({ type: [Object] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  actions!: unknown[]

  @ApiPropertyOptional()
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  enabled?: boolean
}
export class EditRuleInput extends PartialType(OmitType(RuleInput, ['enabled']), { skipNullProperties: false }) {
  @ApiProperty()
  @IsInt()
  @Min(1)
  revision!: number
}
export class RuleStateInput {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean

  @ApiProperty()
  @IsInt()
  @Min(1)
  revision!: number
}
export class RunInput {
  @ApiPropertyOptional({ description: 'Provide either customerId or customerCode.' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  customerId?: string

  @ApiPropertyOptional({ maxLength: 40, description: 'Exact workspace customer code.' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(40)
  customerCode?: string
}
export class RemindersQuery extends WorkspacePageQuery {
  @ApiPropertyOptional({ enum: ['OPEN', 'DUE', 'DONE'] })
  @IsOptional()
  @IsIn(['OPEN', 'DUE', 'DONE'])
  status?: 'OPEN' | 'DUE' | 'DONE'
}
