import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsEmail, IsEnum, IsInt, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator'
import { WorkspaceRole } from '../../generated/prisma/enums.js'
import { editablePermissions } from '../workspaces/workspace-permissions.js'

export const apiKeyScopes = ['customers.read', 'workspace.read'] as const
export type ApiKeyScope = (typeof apiKeyScopes)[number]

export class NamedResource {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string

  @ApiProperty()
  @Matches(/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/)
  slug!: string
}

export class OrganizationInput extends NamedResource {
  @ApiProperty({ maxLength: 100 })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  workspaceName!: string

  @ApiProperty()
  @Matches(/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/)
  workspaceSlug!: string
}

export class MemberInput {
  @ApiProperty()
  @IsEmail()
  @MaxLength(254)
  email!: string

  @ApiProperty({ enum: WorkspaceRole })
  @IsEnum(WorkspaceRole)
  role!: WorkspaceRole
}

export class ProvisionMemberInput extends MemberInput {
  @ApiProperty({ maxLength: 100 })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  displayName!: string
}

export class EditMemberInput {
  @ApiProperty({ enum: WorkspaceRole })
  @IsEnum(WorkspaceRole)
  role!: WorkspaceRole

  @ApiProperty()
  @IsBoolean()
  enabled!: boolean
}

export class PolicyInput {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(editablePermissions.length)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  denied!: string[]
}

export class SettingsInput {
  @ApiProperty()
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)*$/)
  timeZone!: string

  @ApiProperty()
  @IsBoolean()
  apiKeysEnabled!: boolean

  @ApiPropertyOptional()
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  aiProviderAllowed?: boolean

  @ApiProperty({ type: Number, nullable: true })
  @ValidateIf((_, value: unknown) => value !== null)
  @IsInt()
  @Min(30)
  @Max(3650)
  securityRetentionDays!: number | null

  @ApiProperty({ type: Number, nullable: true })
  @ValidateIf((_, value: unknown) => value !== null)
  @IsInt()
  @Min(30)
  @Max(3650)
  notificationRetentionDays!: number | null
}

export class CreateKeyInput {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string

  @ApiProperty({ enum: apiKeyScopes, isArray: true })
  @IsArray()
  @ArrayUnique()
  @ArrayMinSize(1)
  @ArrayMaxSize(apiKeyScopes.length)
  @IsString({ each: true })
  @MaxLength(32, { each: true })
  scopes!: ApiKeyScope[]

  @ApiProperty({ minimum: 1, maximum: 365 })
  @IsInt()
  @Min(1)
  @Max(365)
  days!: number
}
