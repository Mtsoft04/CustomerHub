import { ApiProperty } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator'
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from './password.js'

export class LoginRequest {
  @ApiProperty({ format: 'email', maxLength: 254 })
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsEmail()
  @MaxLength(254)
  email!: string

  @ApiProperty({ format: 'password', writeOnly: true, maxLength: MAX_PASSWORD_LENGTH })
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_PASSWORD_LENGTH)
  password!: string
}

export class RegisterRequest extends LoginRequest {
  @ApiProperty({ maxLength: 100 })
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  displayName!: string

  @ApiProperty({ format: 'password', writeOnly: true, minLength: MIN_PASSWORD_LENGTH, maxLength: MAX_PASSWORD_LENGTH })
  @IsString()
  @MinLength(MIN_PASSWORD_LENGTH)
  @MaxLength(MAX_PASSWORD_LENGTH)
  declare password: string
}

export class LoginResponse {
  @ApiProperty()
  accessToken!: string

  @ApiProperty({ enum: ['Bearer'] })
  tokenType!: 'Bearer'

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string

  @ApiProperty()
  mustChangePassword!: boolean
}

export class ChangePasswordRequest {
  @ApiProperty({ format: 'password', writeOnly: true })
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_PASSWORD_LENGTH)
  currentPassword!: string

  @ApiProperty({ format: 'password', writeOnly: true, minLength: MIN_PASSWORD_LENGTH, maxLength: MAX_PASSWORD_LENGTH })
  @IsString()
  @MinLength(MIN_PASSWORD_LENGTH)
  @MaxLength(MAX_PASSWORD_LENGTH)
  newPassword!: string
}

export class AuthProfile {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty({ format: 'email' })
  email!: string

  @ApiProperty()
  displayName!: string

  @ApiProperty({ type: String, nullable: true })
  avatarUrl!: string | null
}
