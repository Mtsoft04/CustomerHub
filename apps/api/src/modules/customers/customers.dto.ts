import { customerSegments, type CustomerSegment } from './customer-segments.js'
import { ApiProperty, ApiPropertyOptional, OmitType, PartialType, PickType } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsEmail, IsEnum, IsIn, IsInt,
  IsISO8601, IsNotEmpty, IsOptional, IsString, IsUrl, IsUUID, Max, MaxLength, Min, ValidateIf,
} from 'class-validator'
import { CustomerStatus, CustomerType } from '../../generated/prisma/enums.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'

const Trim = () => Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)

export class WorkspaceCustomerPath {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  workspaceId!: string
}

export class CustomerPath extends WorkspaceCustomerPath {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  customerId!: string
}

export class ContactPath extends CustomerPath {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  contactId!: string
}

export const customerSortFields = ['code', 'name', 'status', 'createdAt', 'updatedAt', 'owner'] as const

export class CustomerQuery extends WorkspacePageQuery {
  @ApiPropertyOptional({ enum: customerSegments })
  @IsOptional()
  @IsIn(customerSegments)
  segment?: CustomerSegment

  @ApiPropertyOptional({ maxLength: 120 })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string

  @ApiPropertyOptional({ enum: CustomerStatus })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(CustomerStatus)
  status?: CustomerStatus

  @ApiPropertyOptional({ enum: CustomerType })
  @IsOptional()
  @IsEnum(CustomerType)
  type?: CustomerType

  @ApiPropertyOptional({ minimum: 1, maximum: 10000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number

  @ApiPropertyOptional({ enum: [10, 25, 50, 100] })
  @IsOptional()
  @Type(() => Number)
  @IsIn([10, 25, 50, 100])
  pageSize?: number

  @ApiPropertyOptional({ enum: customerSortFields })
  @IsOptional()
  @IsIn(customerSortFields)
  sort?: typeof customerSortFields[number]

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  direction?: 'asc' | 'desc'

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  industry?: string

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  missingEmail?: 'true' | 'false'

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  missingPhone?: 'true' | 'false'

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  createdFrom?: string

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  createdTo?: string

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  updatedFrom?: string

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  updatedTo?: string


  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  groupId?: string

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  sourceId?: string

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tagId?: string

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  ownerMembershipId?: string

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  customFieldId?: string

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  customFieldQuery?: string

  @ApiPropertyOptional({ enum: ['true'] })
  @IsOptional()
  @IsIn(['true'])
  unassigned?: 'true'

}

export class CreateCustomerInput {
  @ApiProperty({ maxLength: 40 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  code!: string

  @ApiProperty({ maxLength: 160 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string

  @ApiProperty({ enum: CustomerType })
  @IsEnum(CustomerType)
  type!: CustomerType

  @ApiPropertyOptional({ enum: CustomerStatus, default: CustomerStatus.LEAD })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(CustomerStatus)
  status?: CustomerStatus

  @ApiPropertyOptional({ type: String, format: 'email', nullable: true })
  @Trim()
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 50, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 42, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(42)
  taxCode?: string | null

  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true })
  @Trim()
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_valid_protocol: true })
  @MaxLength(2048)
  website?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 300, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 2000, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 160, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  legalName?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 160, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  tradingName?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 80, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  registrationNumber?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 100, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  industry?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 60, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  companySize?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 300, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  billingAddress?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 100, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 100, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  province?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 100, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  district?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 30, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  postalCode?: string | null
}

export class UpdateCustomerInput extends PartialType(CreateCustomerInput, { skipNullProperties: false }) {
  @ApiPropertyOptional({ minimum: 1, description: 'Version read from the customer response' })
  @IsOptional()
  @IsInt()
  @Min(1)
  version?: number
}

export class BulkCustomersInput {
  @ApiProperty({ type: [String], maxItems: 100 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ids!: string[]

  @ApiProperty({ enum: ['STATUS', 'DELETE', 'RESTORE'] })
  @IsIn(['STATUS', 'DELETE', 'RESTORE'])
  action!: 'STATUS' | 'DELETE' | 'RESTORE'

  @ApiPropertyOptional({ enum: CustomerStatus })
  @IsOptional()
  @IsEnum(CustomerStatus)
  status?: CustomerStatus
}

export class CreateContactInput {
  @ApiProperty({ maxLength: 160 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  fullName!: string

  @ApiPropertyOptional({ type: String, format: 'email', nullable: true })
  @Trim()
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 50, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 100, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  position?: string | null

  @ApiPropertyOptional({ type: Boolean, default: false })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isPrimary?: boolean

  @ApiPropertyOptional({ type: String, maxLength: 100, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  department?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 50, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  secondaryPhone?: string | null

  @ApiPropertyOptional({ type: String, maxLength: 2000, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null
}

export class UpdateContactInput extends PartialType(CreateContactInput, { skipNullProperties: false }) {}

export class CustomerResponse extends OmitType(CreateCustomerInput, ['status'] as const) {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty({ enum: CustomerStatus })
  status!: CustomerStatus

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date

  @ApiProperty()
  version!: number

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  deletedAt!: Date | null

}

export class ContactResponse extends OmitType(CreateContactInput, ['isPrimary'] as const) {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty()
  isPrimary!: boolean

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date
}

export class CustomerPageResponse {
  @ApiProperty({ type: [CustomerResponse] })
  items!: CustomerResponse[]

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  nextCursor!: string | null

  @ApiPropertyOptional()
  page?: number

  @ApiPropertyOptional()
  pageSize?: number

  @ApiProperty()
  totalItems!: number

  @ApiPropertyOptional()
  totalPages?: number

}

export class ContactPageResponse {
  @ApiProperty({ type: [ContactResponse] })
  items!: ContactResponse[]

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  nextCursor!: string | null
}


export class ContactDuplicateInput extends PartialType(PickType(CreateContactInput, ['fullName', 'email', 'phone'] as const)) {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  excludeId?: string
}
