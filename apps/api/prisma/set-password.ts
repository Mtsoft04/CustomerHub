import { stdin } from 'node:process'
import { PrismaPg } from '@prisma/adapter-pg'
import { isEmail } from 'class-validator'
import { config } from 'dotenv'
import { readDatabaseUrl } from '../src/config/environment.js'
import { PrismaClient } from '../src/generated/prisma/client.js'
import { setAccountPassword } from '../src/modules/auth/account.js'
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '../src/modules/auth/password.js'

async function readPassword(): Promise<string> {
  if (stdin.isTTY) {
    throw new Error('Pass the password through stdin from a hidden prompt or secret manager.')
  }

  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of stdin) {
    const buffer = Buffer.from(chunk)
    bytes += buffer.length
    if (bytes > MAX_PASSWORD_LENGTH * 4 + 2) throw new Error('Password is too long.')
    chunks.push(buffer)
  }

  const password = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '')
  const length = [...password].length
  if (/[\r\n]/.test(password) || length < MIN_PASSWORD_LENGTH || length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Password must contain ${MIN_PASSWORD_LENGTH}–${MAX_PASSWORD_LENGTH} characters on one line.`)
  }

  return password
}

async function setPassword(): Promise<void> {
  const [rawEmail, ...extraArgs] = process.argv.slice(2)
  const email = rawEmail?.trim()
  if (!email || !isEmail(email) || email.length > 254 || extraArgs.length) {
    throw new Error('Usage: pnpm auth:set-password <email> (password on stdin)')
  }

  const password = await readPassword()
  if (process.env.NODE_ENV !== 'production') {
    config({ path: new URL('../.env', import.meta.url), quiet: true })
  }
  const url = readDatabaseUrl(process.env.DATABASE_URL)
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url.href, connectionTimeoutMillis: 3000 }),
  })

  try {
    if (!await setAccountPassword(client, email, password)) {
      console.error('Account is unavailable, ambiguous or changed during password setup.')
      process.exitCode = 1
      return
    }
    console.log('Password set. Previous sessions are invalid.')
  } catch {
    console.error('Could not set password. Check database connectivity and migration status.')
    process.exitCode = 1
  } finally {
    await client.$disconnect()
  }
}

setPassword().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Password setup failed.')
  process.exitCode = 1
})
