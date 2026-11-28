import { BadRequestException } from '@nestjs/common'
import { isEmail, isURL } from 'class-validator'
import type { Prisma } from '../../generated/prisma/client.js'
import type { CustomFieldType } from '../../generated/prisma/enums.js'

export interface FieldRules { type: CustomFieldType; options: string[]; validation?: Prisma.JsonValue }

export function validateFieldValue(field: FieldRules, input: unknown): Prisma.InputJsonValue {
  const stored = field.validation
  const rules = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
  if (field.type === 'NUMBER' && typeof input === 'number' && Number.isFinite(input)) {
    if ((typeof rules.min === 'number' && input < rules.min) || (typeof rules.max === 'number' && input > rules.max)) {
      throw new BadRequestException()
    }
    return input
  }
  if (field.type === 'BOOLEAN' && typeof input === 'boolean') return input
  if (field.type === 'MULTI_SELECT' && Array.isArray(input) && input.length <= field.options.length
    && new Set(input).size === input.length && input.every((item) => typeof item === 'string' && field.options.includes(item))) {
    return input
  }

  if (typeof input === 'string') {
    const value = input.trim()
    if (typeof rules.maxLength === 'number' && Array.from(value).length > rules.maxLength) throw new BadRequestException()
    if ((field.type === 'TEXT' && value.length <= 250) || (field.type === 'LONG_TEXT' && value.length <= 4000)) return value
    if (field.type === 'EMAIL' && value.length <= 254 && isEmail(value)) return value
    if (field.type === 'PHONE' && value.length <= 50 && /\d/.test(value) && /^[\d\s()+.x#-]+$/i.test(value)) return value
    if (field.type === 'URL' && value.length <= 2048 && isURL(value, { protocols: ['http', 'https'], require_protocol: true, require_valid_protocol: true })) return value
    if (field.type === 'SINGLE_SELECT' && field.options.includes(value)) return value
    if (field.type === 'DATE' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const date = new Date(value)
      if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) return value
    }
  }

  throw new BadRequestException()
}
