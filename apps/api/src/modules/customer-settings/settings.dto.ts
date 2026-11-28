import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import {
  Allow, ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsNumber, IsObject,
  IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator'
import { ClassificationKind, CustomFieldType } from '../../generated/prisma/enums.js'
import { WorkspaceCustomerPath } from '../customers/customers.dto.js'

const Trim = () => Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)

export class SettingsPath extends WorkspaceCustomerPath {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  settingId!: string
}

export class ClassificationInput {
  @ApiProperty({ enum: ClassificationKind })
  @IsEnum(ClassificationKind)
  kind!: ClassificationKind

  @ApiProperty({ maxLength: 60 })
  @Matches(/^[a-z][a-z0-9_-]{0,59}$/)
  key!: string

  @ApiProperty({ maxLength: 100 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string

  @ApiPropertyOptional({ type: String, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string | null

  @ApiPropertyOptional({ type: String, nullable: true, example: '#345A49' })
  @IsOptional()
  @Matches(/^#[0-9a-f]{6}$/i)
  color?: string | null

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  archived?: boolean
}

export class UpdateClassificationInput extends PartialType(OmitType(ClassificationInput, ['key', 'kind']), { skipNullProperties: false }) {}

export class AssignCustomerInput {
  @ApiPropertyOptional({ type: [String], maxItems: 50 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  classificationIds?: string[]

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  ownerMembershipId?: string | null
}

export class CustomerAssignmentBatch extends AssignCustomerInput {
  @ApiProperty({ type: [String], maxItems: 100 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ids!: string[]
}

export class FieldValidationConfig {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  min?: number

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  max?: number

  @ApiPropertyOptional({ minimum: 1, maximum: 4000 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4000)
  maxLength?: number
}

export class FieldDefinitionInput {
  @ApiProperty({ maxLength: 60 })
  @Matches(/^[a-z][a-z0-9_-]{0,59}$/)
  key!: string

  @ApiProperty({ maxLength: 100 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string

  @ApiProperty({ enum: CustomFieldType })
  @IsEnum(CustomFieldType)
  type!: CustomFieldType

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(400)
  description?: string | null

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  required?: boolean

  @ApiPropertyOptional({ description: 'Typed JSON default value' })
  @Allow()
  defaultValue?: unknown

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  options?: string[]

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  displayOrder?: number

  @ApiPropertyOptional({ type: FieldValidationConfig, nullable: true })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => FieldValidationConfig)
  validation?: FieldValidationConfig | null

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  archived?: boolean
}

export class EditFieldDefinitionInput extends PartialType(OmitType(FieldDefinitionInput, ['key', 'type']), { skipNullProperties: false }) {}

class FieldValueInput {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  definitionId!: string

  @ApiProperty({ description: 'Typed JSON value. Null clears the override.' })
  @Allow()
  value!: unknown
}

export class SaveFieldValuesInput {
  @ApiProperty({ type: [FieldValueInput], maxItems: 60 })
  @IsArray()
  @ArrayMaxSize(60)
  @ArrayUnique((entry: FieldValueInput) => entry.definitionId)
  @ValidateNested({ each: true })
  @Type(() => FieldValueInput)
  fields!: FieldValueInput[]
}
