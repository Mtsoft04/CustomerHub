import type { PrismaClient } from '../../generated/prisma/client.js'
import { UserStatus } from '../../generated/prisma/enums.js'
import { hashPassword } from './password.js'

interface Account {
  id: string
  passwordHash: string | null
  status: UserStatus
  authVersion: number
  mustChangePassword: boolean
}

export async function findAccount(client: Pick<PrismaClient, '$queryRaw'>, email: string): Promise<Account | null> {
  const accounts = await client.$queryRaw<Account[]>`
    SELECT id, password_hash AS "passwordHash", status, auth_version AS "authVersion",
           must_change_password AS "mustChangePassword"
    FROM users
    WHERE lower(email) = lower(${email.trim()})
    LIMIT 2
  `

  return accounts.length === 1 ? accounts[0] : null
}

export async function setAccountPassword(
  client: Pick<PrismaClient, 'user' | '$queryRaw'>,
  email: string,
  password: string,
): Promise<boolean> {
  const account = await findAccount(client, email)
  if (!account || account.status !== UserStatus.ACTIVE) return false

  const passwordHash = await hashPassword(password)
  const result = await client.user.updateMany({
    where: { id: account.id, status: UserStatus.ACTIVE, authVersion: account.authVersion },
    data: { passwordHash, authVersion: { increment: 1 } },
  })

  return result.count === 1
}
