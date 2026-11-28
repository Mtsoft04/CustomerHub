import { randomUUID } from 'node:crypto'
import { ConsoleLogger, ValidationPipe } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { requestValidationError } from './common/filters/request-validation.js'
import { AppModule } from './app.module.js'
import type { Environment } from './config/environment.js'

export async function createApplication() {
  const app = await NestFactory.create(AppModule, {
    abortOnError: false,
    logger: new ConsoleLogger({ json: process.env.NODE_ENV === 'production' }),
  })
  const config = app.get(ConfigService<Environment, true>)
  const trustProxy = config.get('TRUST_PRIVATE_PROXY', { infer: true })
  const server = app.getHttpAdapter().getInstance()
  server.disable('x-powered-by')
  if (trustProxy) server.set('trust proxy', 'loopback, linklocal, uniquelocal')
  app.use((req: { headers: { 'x-request-id'?: string } }, res: { setHeader: (name: string, value: string) => void }, next: () => void) => {
    const forwarded = req.headers['x-request-id']
    const id = trustProxy && forwarded && /^[a-f0-9]{32}$/.test(forwarded) ? forwarded : randomUUID()
    res.setHeader('X-Request-Id', id)
    next()
  })

  app.setGlobalPrefix('api/v1')
  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    validationError: { target: false, value: false },
    exceptionFactory: requestValidationError,
  }))
  app.enableCors({ origin: config.get('CORS_ORIGINS', { infer: true }) })
  app.enableShutdownHooks()

  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    const options = new DocumentBuilder()
      .setTitle('CustomerHub API')
      .setDescription('CustomerHub Backend REST API')
      .setVersion('0.1.0')
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'Opaque session token' })
      .build()
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, options))
  }

  return app
}
