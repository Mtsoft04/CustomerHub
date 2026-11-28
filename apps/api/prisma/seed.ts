import { PrismaPg } from '@prisma/adapter-pg'
import { readDatabaseUrl } from '../src/config/environment.js'
import { PrismaClient } from '../src/generated/prisma/client.js'
import { CustomerStatus, CustomerType, WorkspaceRole } from '../src/generated/prisma/enums.js'

const customers = [
  { code: 'DEMO-001', name: 'Paper Lantern Studio', type: CustomerType.COMPANY, status: CustomerStatus.LEAD },
  { code: 'DEMO-002', name: 'Fernbridge Analytics', type: CustomerType.COMPANY, status: CustomerStatus.ACTIVE },
  { code: 'DEMO-003', name: 'MapleOrbit Design', type: CustomerType.COMPANY, status: CustomerStatus.INACTIVE },
  { code: 'DEMO-004', name: 'Cloudacre Systems', type: CustomerType.COMPANY, status: CustomerStatus.ACTIVE },
  { code: 'DEMO-005', name: 'Bluefin Orchard', type: CustomerType.COMPANY, status: CustomerStatus.ARCHIVED },
  { code: 'DEMO-006', name: 'Avery Linden', type: CustomerType.INDIVIDUAL, status: CustomerStatus.LEAD },
  { code: 'DEMO-007', name: 'Robin Alder', type: CustomerType.INDIVIDUAL, status: CustomerStatus.ACTIVE },
  { code: 'DEMO-008', name: 'Morgan Elm', type: CustomerType.INDIVIDUAL, status: CustomerStatus.INACTIVE },
  { code: 'DEMO-009', name: 'Quinn Brook', type: CustomerType.INDIVIDUAL, status: CustomerStatus.ACTIVE },
  { code: 'DEMO-010', name: 'Riley Vale', type: CustomerType.INDIVIDUAL, status: CustomerStatus.ARCHIVED },
]

const contacts = [
  { code: 'DEMO-001', suffix: '000000000001', fullName: 'Casey Hollis', position: 'Studio manager', isPrimary: true },
  { code: 'DEMO-002', suffix: '000000000002', fullName: 'Jordan Ash', position: 'Operations lead', isPrimary: true },
  { code: 'DEMO-002', suffix: '000000000003', fullName: 'Cameron Birch', position: 'Analyst', isPrimary: false },
  { code: 'DEMO-003', suffix: '000000000004', fullName: 'Drew Rowan', position: 'Design director', isPrimary: true },
  { code: 'DEMO-004', suffix: '000000000005', fullName: 'Taylor Moss', position: 'Engineering manager', isPrimary: true },
  { code: 'DEMO-005', suffix: '000000000006', fullName: 'Alex Reed', position: 'Account manager', isPrimary: true },
]

async function seed(): Promise<void> {
  if (process.env.NODE_ENV !== 'development') {
    throw new Error('Seed requires NODE_ENV=development.')
  }

  const url = readDatabaseUrl(process.env.DATABASE_URL)
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    throw new Error('Seed requires a loopback PostgreSQL host.')
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url.href, connectionTimeoutMillis: 3000 }),
  })
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(482027)`

      const organization = await tx.organization.upsert({
        where: { slug: 'customerhub-demo' },
        create: { slug: 'customerhub-demo', name: 'CustomerHub Demo Organization' },
        update: {},
      })
      const workspaceKey = { organizationId: organization.id, slug: 'demo-workspace' }
      const workspace = await tx.workspace.upsert({
        where: { organizationId_slug: workspaceKey },
        create: { ...workspaceKey, name: 'Demo Workspace' },
        update: {},
      })
      const email = 'customerhub-demo-owner@example.com'
      const owner = await tx.user.upsert({
        where: { email },
        create: { email, displayName: 'CustomerHub Demo Owner' },
        update: {},
      })
      const membership = { workspaceId: workspace.id, userId: owner.id }
      await tx.workspaceMember.upsert({
        where: { workspaceId_userId: membership },
        create: { ...membership, role: WorkspaceRole.OWNER },
        update: {},
      })

      for (const data of customers) {
        await tx.customer.upsert({
          where: { workspaceId_code: { workspaceId: workspace.id, code: data.code } },
          create: {
            ...data,
            workspaceId: workspace.id,
            email: `${data.code.toLowerCase()}@example.com`,
          },
          update: {},
        })
      }

      for (const { code, suffix, ...data } of contacts) {
        const customer = await tx.customer.findUniqueOrThrow({
          where: { workspaceId_code: { workspaceId: workspace.id, code } },
          select: { id: true },
        })
        const id = `8d539c27-17d4-44fc-9cc2-${suffix}`
        await tx.contact.upsert({
          where: { id },
          create: {
            ...data,
            id,
            customerId: customer.id,
            email: `${data.fullName.toLowerCase().replaceAll(' ', '.')}@example.com`,
          },
          update: {},
        })
      }
    }, { timeout: 15_000 })

    console.log('Development data is ready: 1 organization, 1 workspace, 1 owner, 10 customers, 6 contacts.')
  } finally {
    await prisma.$disconnect()
  }
}

seed().catch((error: unknown) => {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
  if (process.env.NODE_ENV !== 'development') {
    console.error('Seed requires NODE_ENV=development.')
  } else {
    console.error('Development seed failed. Check that DATABASE_URL points to migrated local PostgreSQL.', code ?? '')
  }
  process.exitCode = 1
})
