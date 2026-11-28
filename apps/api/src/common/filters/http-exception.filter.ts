import {
  Catch, HttpException, HttpStatus, Logger,
  type ArgumentsHost, type ExceptionFilter,
} from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import { RequestValidationException } from './request-validation.js'

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name)

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const statusCode = exception instanceof HttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR
    const response = host.switchToHttp().getResponse<{ getHeader: (name: string) => string | undefined }>()

    if (statusCode >= 500) {
      this.logger.error(`HTTP request failed with status ${statusCode} request_id=${response.getHeader('X-Request-Id') ?? 'unknown'}`)
    }

    const error = HttpStatus[statusCode] ?? 'REQUEST_FAILED'
    const adapter = this.adapterHost.httpAdapter
    adapter.setHeader(response, 'Cache-Control', 'no-store')
    if (statusCode === HttpStatus.UNAUTHORIZED) {
      adapter.setHeader(response, 'WWW-Authenticate', 'Bearer')
    }
    const fields = exception instanceof RequestValidationException ? exception.fields : undefined
    adapter.reply(
      response,
      { statusCode, error, timestamp: new Date().toISOString(), ...(fields?.length ? { fields } : {}) },
      statusCode,
    )
  }
}
