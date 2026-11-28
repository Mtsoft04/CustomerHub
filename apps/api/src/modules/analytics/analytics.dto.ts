import { ApiPropertyOptional } from '@nestjs/swagger'
import { IsEnum, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator'
import { CustomerStatus, CustomerType } from '../../generated/prisma/enums.js'

export const periods = ['day', 'week', 'month'] as const
export const dimensions = ['growth', 'source', 'province', 'group', 'status', 'staff'] as const
export const formats = ['csv', 'xlsx'] as const
export type Dimension = typeof dimensions[number]

export class AnalyticsQuery {
  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string

  @ApiPropertyOptional({ example: '2026-11-30' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string

  @ApiPropertyOptional({ enum: periods })
  @IsOptional()
  @IsIn(periods)
  period?: typeof periods[number]

  @ApiPropertyOptional({ enum: CustomerStatus })
  @IsOptional()
  @IsEnum(CustomerStatus)
  status?: CustomerStatus

  @ApiPropertyOptional({ enum: CustomerType })
  @IsOptional()
  @IsEnum(CustomerType)
  type?: CustomerType

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  province?: string

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  sourceId?: string

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  groupId?: string
}

export class ReportQuery extends AnalyticsQuery {
  @ApiPropertyOptional({ enum: dimensions, default: 'growth' })
  @IsOptional()
  @IsIn(dimensions)
  dimension?: Dimension

  @ApiPropertyOptional({ enum: formats, default: 'csv' })
  @IsOptional()
  @IsIn(formats)
  format?: typeof formats[number]
}
