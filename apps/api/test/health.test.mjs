import 'reflect-metadata'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { validateEnvironment } from '../dist/config/environment.js'

const unreachableDatabase = 'postgresql://test@127.0.0.1:1/customerhub_test'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = unreachableDatabase
process.env.API_HOST = '127.0.0.1'
process.env.API_PORT = '3000'
process.env.CORS_ORIGINS = 'http://localhost:5173'

let app
let baseUrl
let prisma

before(async () => {
  const { createApplication } = await import('../dist/application.js')
  const { PrismaService } = await import('../dist/database/prisma.service.js')
  app = await createApplication()
  prisma = app.get(PrismaService)
  await app.listen(0, '127.0.0.1')
  baseUrl = await app.getUrl()
})

after(async () => {
  await app?.close()
})

test('validates the port, database URL and development CORS origins', () => {
  const defaults = validateEnvironment({ DATABASE_URL: unreachableDatabase })
  assert.equal(defaults.API_PORT, 3000)
  assert.equal(defaults.API_HOST, '127.0.0.1')
  assert.deepEqual(
    validateEnvironment({ NODE_ENV: 'production', DATABASE_URL: unreachableDatabase }).CORS_ORIGINS,
    [],
  )
  assert.throws(
    () => validateEnvironment({ NODE_ENV: 'production', DATABASE_URL: unreachableDatabase, CORS_ORIGINS: 'http://example.test' }),
    /CORS_ORIGINS/,
  )
  assert.throws(() => validateEnvironment({ DATABASE_URL: unreachableDatabase, TRUST_PRIVATE_PROXY: '1' }), /TRUST_PRIVATE_PROXY/)
  assert.throws(() => validateEnvironment({ DATABASE_URL: unreachableDatabase, API_PORT: 'invalid' }), /API_PORT/)
  assert.throws(() => validateEnvironment({ DATABASE_URL: 'invalid' }), /DATABASE_URL/)
  assert.throws(
    () => validateEnvironment({ DATABASE_URL: unreachableDatabase, CORS_ORIGINS: 'https://example.com' }),
    /CORS_ORIGINS/,
  )
  assert.throws(
    () => validateEnvironment({ DATABASE_URL: unreachableDatabase, API_HOST: '0.0.0.0' }),
    /API_HOST/,
  )
})

test('returns HTTP 200 after calling the readiness query', async (context) => {
  const ping = context.mock.method(prisma, 'ping', async () => {})
  const response = await fetch(baseUrl + '/api/v1/health', {
    headers: { Origin: 'http://localhost:5173' },
  })
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:5173')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.has('x-powered-by'), false)
  assert.match(response.headers.get('x-request-id'), /^[a-f0-9-]{36}$/)
  assert.deepEqual(body, {
    status: 'ok',
    application: 'CustomerHub API',
    database: 'connected',
    timestamp: new Date(body.timestamp).toISOString(),
  })
  assert.equal(ping.mock.callCount(), 1)
})

test('returns sanitized HTTP 503 when PostgreSQL is unreachable', async () => {
  const response = await fetch(baseUrl + '/api/v1/health', {
    headers: { Origin: 'https://example.com' },
  })
  const body = await response.json()
  assert.equal(response.status, 503)
  assert.equal(response.headers.get('access-control-allow-origin'), null)
  assert.deepEqual(body, {
    statusCode: 503,
    error: 'SERVICE_UNAVAILABLE',
    timestamp: new Date(body.timestamp).toISOString(),
  })
})

test('publishes development Swagger and documents both health responses', async () => {
  const ui = await fetch(baseUrl + '/docs')
  assert.equal(ui.status, 200)
  assert.match(await ui.text(), /Swagger UI/)

  const response = await fetch(baseUrl + '/docs-json')
  assert.equal(response.status, 200)
  const document = await response.json()
  assert.equal(document.info.title, 'CustomerHub API')
  assert.equal(document.info.description, 'CustomerHub Backend REST API')
  assert.equal(document.info.version, '0.1.0')
  const responses = document.paths['/api/v1/health'].get.responses
  assert.ok(responses['200'].content['application/json'].schema)
  assert.ok(responses['503'].content['application/json'].schema)
  assert.equal(document.components.securitySchemes.bearer.scheme, 'bearer')
  assert.equal(document.paths['/api/v1/health'].get.security, undefined)
  assert.deepEqual(document.paths['/api/v1/auth/me'].get.security, [{ bearer: [] }])
})
