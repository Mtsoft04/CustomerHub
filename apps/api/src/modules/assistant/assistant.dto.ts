import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsBoolean, IsString, IsUUID, MaxLength, MinLength, ValidateIf } from 'class-validator'

export class AskAssistantInput {
  @ApiProperty({ minLength: 1, maxLength: 600 })
  @IsString()
  @MinLength(1)
  @MaxLength(600)
  question!: string

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  customerId?: string

  @ApiPropertyOptional({ default: false })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  useProvider?: boolean
}
