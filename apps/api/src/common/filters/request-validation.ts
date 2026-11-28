import { BadRequestException, type ValidationError } from '@nestjs/common'

export interface FieldValidationIssue {
  field: string
  codes: string[]
}

export class RequestValidationException extends BadRequestException {
  constructor(readonly fields: FieldValidationIssue[]) {
    super()
  }
}

export function requestValidationError(errors: ValidationError[]) {
  const issues: FieldValidationIssue[] = []
  function collect(nodes: ValidationError[], prefix = '', depth = 0) {
    if (depth > 5) return
    for (const error of nodes) {
      if (issues.length >= 40) return
      if (error.constraints?.whitelistValidation || !/^[a-zA-Z0-9_]{1,64}$/.test(error.property)) continue
      const field = prefix + error.property
      const codes = Object.keys(error.constraints ?? {})
      if (codes.length) issues.push({ field, codes })
      if (error.children?.length) collect(error.children, field + '.', depth + 1)
    }
  }
  collect(errors)
  return new RequestValidationException(issues)
}
