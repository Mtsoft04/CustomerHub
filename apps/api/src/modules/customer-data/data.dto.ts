import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, MaxLength, Min, ValidateNested } from 'class-validator'
import { CustomerQuery, WorkspaceCustomerPath } from '../customers/customers.dto.js'
import { columns, type SpreadsheetColumn, type SpreadsheetFormat } from './spreadsheets.js'

export class DataPath extends WorkspaceCustomerPath {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  dataId!: string
}

export class ValidateImportInput {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  mapping!: Record<string, string>
}

export class ExecuteImportInput {
  @ApiProperty({ enum: ['CREATE_ONLY', 'SKIP_DUPLICATES', 'UPDATE_MATCHED'] })
  @IsIn(['CREATE_ONLY', 'SKIP_DUPLICATES', 'UPDATE_MATCHED'])
  strategy!: 'CREATE_ONLY' | 'SKIP_DUPLICATES' | 'UPDATE_MATCHED'

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  confirmUpdates?: boolean
}

export class ExportCustomersInput {
  @ApiProperty({ enum: ['csv', 'xlsx'] })
  @IsIn(['csv', 'xlsx'])
  format!: SpreadsheetFormat

  @ApiPropertyOptional({ type: [String], enum: columns })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsIn(columns, { each: true })
  columns?: SpreadsheetColumn[]

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ids?: string[]

  @ApiPropertyOptional({ type: CustomerQuery })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerQuery)
  filter?: CustomerQuery

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  fieldIds?: string[]
}

export class DuplicateInput {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  legalName?: string

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(42)
  taxCode?: string

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  excludeId?: string
}

export class MergePreviewInput {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  primaryId!: string

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sourceId!: string
}

export class MergeCustomersInput extends MergePreviewInput {
  @ApiProperty()
  @IsInt()
  @Min(1)
  primaryVersion!: number

  @ApiProperty()
  @IsInt()
  @Min(1)
  sourceVersion!: number

  @ApiPropertyOptional({ enum: columns, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(columns, { each: true })
  useSourceFields?: SpreadsheetColumn[]
}

export class ViewInput {
  @ApiProperty()
  @IsString()
  @MaxLength(80)
  name!: string

  @ApiProperty()
  @IsString()
  @MaxLength(3000)
  query!: string
}
