import { Controller, Get, Header, ServiceUnavailableException } from '@nestjs/common'
import {
  ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags,
} from '@nestjs/swagger'
import { PrismaService } from '../../database/prisma.service.js'
import { PublicRoute } from '../auth/auth.context.js'
import { HealthResponse, HealthUnavailableResponse } from './health.dto.js'

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @PublicRoute()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Verify API and PostgreSQL readiness' })
  @ApiOkResponse({ type: HealthResponse })
  @ApiServiceUnavailableResponse({ type: HealthUnavailableResponse })
  async check(): Promise<HealthResponse> {
    try {
      await this.prisma.ping()
    } catch {
      throw new ServiceUnavailableException()
    }

    return {
      status: 'ok',
      application: 'CustomerHub API',
      database: 'connected',
      timestamp: new Date().toISOString(),
    }
  }
}
