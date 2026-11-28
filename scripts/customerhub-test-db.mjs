import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

const envPath = new URL('../apps/api/.env', import.meta.url)
const configured = process.env.TEST_DATABASE_URL ?? parseEnv(readFileSync(envPath, 'utf8')).DATABASE_URL
const url = new URL(configured)
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw new Error('Tests require local PostgreSQL')
if (!process.env.TEST_DATABASE_URL) url.pathname = '/customerhub_phase7_test'
if (!url.pathname.endsWith('_test')) throw new Error('Choose an isolated database ending in _test')

const env = {
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: url.href,
  TEST_DATABASE_URL: url.href,
  CUSTOMERHUB_DB_TEST: '1',
}
for (const script of ['db:deploy', 'db:status', 'test']) {
  const run = spawnSync('pnpm', ['--filter', '@customerhub/api', script], { env, stdio: 'inherit' })
  if (run.error) throw run.error
  if (run.status !== 0) process.exit(run.status || 1)
}
