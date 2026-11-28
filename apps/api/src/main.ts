import 'reflect-metadata'
import { Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createApplication } from './application.js'
import type { Environment } from './config/environment.js'

async function bootstrap(): Promise<void> {
  const app = await createApplication()
  const config = app.get(ConfigService<Environment, true>)
  const host = config.get('API_HOST', { infer: true })
  const port = config.get('API_PORT', { infer: true })

  try {
    await app.listen(port, host)
  } catch (error) {
    await app.close()
    throw error
  }

  new Logger('Bootstrap').log(`CustomerHub API listening on ${host}:${port}`)
}

bootstrap().catch(() => {
  new Logger('Bootstrap').error('API startup failed. Check service configuration and port availability.')
  process.exitCode = 1
})
