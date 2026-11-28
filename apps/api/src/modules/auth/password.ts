import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

export const MIN_PASSWORD_LENGTH = 15
export const MAX_PASSWORD_LENGTH = 128

const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const format = /^scrypt-v1\$([0-9a-f]{32})\$([0-9a-f]{64})$/

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, options, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await deriveKey(password, salt)
  return `scrypt-v1$${salt.toString('hex')}$${key.toString('hex')}`
}

export async function verifyPassword(password: string, storedHash: string | null): Promise<boolean> {
  const parts = storedHash?.match(format)
  const salt = parts ? Buffer.from(parts[1], 'hex') : Buffer.alloc(16)
  const expected = parts ? Buffer.from(parts[2], 'hex') : Buffer.alloc(32)
  const key = await deriveKey(password, salt)
  return timingSafeEqual(key, expected) && parts != null
}
