import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PrismaPg } from '@prisma/adapter-pg'
import type { Environment } from '../config/environment.js'
import { PrismaClient, type Prisma } from '../generated/prisma/client.js'

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  readonly client: PrismaClient

  constructor(config: ConfigService<Environment, true>) {
    const logger = new Logger(PrismaService.name)
    this.client = new PrismaClient({
      adapter: new PrismaPg(
        {
          connectionString: config.get('DATABASE_URL', { infer: true }),
          application_name: 'CustomerHub API',
          connectionTimeoutMillis: 3000,
          query_timeout: 3000,
        },
        { onPoolError: () => logger.error('PostgreSQL pool error') },
      ),
    })
  }

  async onModuleInit(): Promise<void> {
    await this.client.$connect()
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect()
  }

  transaction<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>, timeout?: number): Promise<T> {
    return this.client.$transaction(operation, { isolationLevel: 'Serializable', timeout })
  }

  async ping(): Promise<void> {
    await this.client.$queryRaw`SELECT 1`
  }
}
