import 'reflect-metadata'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'

const enabled = process.env.CUSTOMERHUB_DB_TEST === '1'

test('authentication and workspace isolation against PostgreSQL', { skip: !enabled }, async (context) => {
  assert.ok(process.env.TEST_DATABASE_URL, 'TEST_DATABASE_URL must target an isolated database')
  const url = new URL(process.env.TEST_DATABASE_URL)
  assert.match(url.pathname, /_test$/, 'Integration tests require a database ending in _test')
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Tests require loopback PostgreSQL')

  process.env.DATABASE_URL = url.href
  process.env.NODE_ENV = 'test'
  const uploadDirectory = await mkdtemp(join(tmpdir(), 'customerhub-files-'))
  process.env.CUSTOMER_UPLOAD_DIRECTORY = uploadDirectory
  const { createApplication } = await import('../dist/application.js')
  const { PrismaService } = await import('../dist/database/prisma.service.js')
  const { setAccountPassword } = await import('../dist/modules/auth/account.js')
  const app = await createApplication()
  try {
    await app.listen(0, '127.0.0.1')
    const baseUrl = await app.getUrl() + '/api/v1'
    const prisma = app.get(PrismaService)
    const client = prisma.client
    const transaction = prisma.transaction
    const suffix = randomUUID()
    const ownerEmail = `Owner-${suffix}@example.com`
    const viewerEmail = `Viewer-${suffix}@example.com`
    const password = randomBytes(24).toString('base64url')
    const replacement = randomBytes(24).toString('base64url')
    const rollback = new Error('Rollback integration fixtures')

    async function request(path, { token, body, binary = false, method = 'GET', headers: supplied = {} } = {}) {
      const headers = { ...supplied }
      if (token) headers.Authorization = 'Bearer ' + token
      if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json'
      const response = await fetch(baseUrl + path, {
        method, headers, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
      })
      return {
        status: response.status,
        headers: response.headers,
        body: response.status === 204 ? null : binary && response.ok ? Buffer.from(await response.arrayBuffer()) : await response.json(),
      }
    }

    const login = (email, password) => request('/auth/login', { method: 'POST', body: { email, password } })
    const protectedGet = (path, token) => request(path, { token })

    await assert.rejects(
      client.$transaction(async (tx) => {
        const org = await tx.organization.create({ data: { name: 'Test organization', slug: 'auth-test-' + suffix } })
        const outsideOrg = await tx.organization.create({ data: { name: 'Outside organization', slug: 'outside-' + suffix } })
        const workspace = await tx.workspace.create({ data: { organizationId: org.id, name: 'Member workspace', slug: 'member' } })
        const sibling = await tx.workspace.create({ data: { organizationId: org.id, name: 'Sibling workspace', slug: 'sibling' } })
        const outside = await tx.workspace.create({ data: { organizationId: outsideOrg.id, name: 'Outside workspace', slug: 'outside' } })
        const owner = await tx.user.create({ data: { email: ownerEmail, displayName: 'Test owner' } })
        const viewer = await tx.user.create({ data: { email: viewerEmail, displayName: 'Test viewer' } })
        await tx.workspaceMember.createMany({
          data: [
            { workspaceId: workspace.id, userId: owner.id, role: 'OWNER' },
            { workspaceId: workspace.id, userId: viewer.id, role: 'VIEWER' },
            { workspaceId: sibling.id, userId: viewer.id, role: 'ADMIN' },
            { workspaceId: outside.id, userId: viewer.id, role: 'MEMBER' },
          ],
        })
        assert.equal(await setAccountPassword(tx, ownerEmail, password), true)
        assert.equal(await setAccountPassword(tx, viewerEmail, password), true)
        prisma.client = tx
        prisma.transaction = (operation) => operation(tx)

        try {
          let ownerToken
          let viewerToken

          await context.test('locks protected routes and authenticates active users', async () => {
            const denied = await request('/workspaces')
            assert.equal(denied.status, 401)
            assert.equal(denied.headers.get('www-authenticate'), 'Bearer')
            assert.equal((await protectedGet('/auth/me', 'a'.repeat(43))).status, 401)
            assert.equal((await login(ownerEmail, 'not-the-password')).status, 401)
            assert.equal((await login(`owner%${suffix}@example.com`, password)).status, 401)
            assert.equal((await login(ownerEmail, '')).status, 400)
            const signedIn = await login(ownerEmail.toLowerCase(), password)
            assert.equal(signedIn.status, 200)
            assert.equal(signedIn.headers.get('cache-control'), 'no-store')
            ownerToken = signedIn.body.accessToken
            assert.match(ownerToken, /^[a-zA-Z0-9_-]{43}$/)
            const session = await tx.authSession.findFirstOrThrow({ where: { userId: owner.id } })
            assert.match(session.tokenHash, /^[a-f0-9]{64}$/)
            assert.notEqual(session.tokenHash, ownerToken)
            const profile = await protectedGet('/auth/me', ownerToken)
            assert.deepEqual(profile.body, { id: owner.id, email: ownerEmail, displayName: 'Test owner', avatarUrl: null })
          })

          await context.test('self-registration creates one private workspace and cannot claim existing accounts', async () => {
            const register = (body) => request('/auth/register', { method: 'POST', body })
            const input = { email: `  NEW-${suffix}@Example.com `, displayName: '  Nguyễn An  ', password }
            assert.equal((await register({ ...input, password: 'too-short' })).status, 400)
            assert.equal((await register({ ...input, workspaceId: workspace.id, role: 'OWNER' })).status, 400)
            assert.equal((await register({ ...input, email: ownerEmail.toUpperCase() })).status, 409)

            const first = await register(input)
            assert.equal(first.status, 201)
            assert.equal(first.headers.get('cache-control'), 'no-store')
            assert.equal(first.body.mustChangePassword, false)
            const token = first.body.accessToken
            const profile = (await protectedGet('/auth/me', token)).body
            assert.equal(profile.email, input.email.trim().toLowerCase())
            assert.equal(profile.displayName, 'Nguyễn An')

            const second = await register({ ...input, email: `other-${suffix}@example.com` })
            assert.equal(second.status, 201)
            const secondToken = second.body.accessToken
            const firstList = (await protectedGet('/workspaces', token)).body.items
            const secondList = (await protectedGet('/workspaces', secondToken)).body.items
            assert.equal(firstList.length, 1)
            assert.equal(secondList.length, 1)
            assert.equal(firstList[0].role, 'OWNER')
            assert.equal(secondList[0].role, 'OWNER')
            assert.equal(firstList[0].name, profile.displayName)
            const firstPath = `/workspaces/${firstList[0].id}`
            const secondPath = `/workspaces/${secondList[0].id}`
            assert.equal((await protectedGet(firstPath + '/administration', token)).status, 200)
            assert.equal((await protectedGet(firstPath, secondToken)).status, 404)
            assert.equal((await protectedGet(secondPath, token)).status, 404)
            assert.equal((await protectedGet(`/workspaces/${workspace.id}`, token)).status, 404)
            assert.equal((await protectedGet(firstPath, ownerToken)).status, 404)
            const stored = await tx.user.findUniqueOrThrow({ where: { id: profile.id } })
            assert.match(stored.passwordHash, /^scrypt-v1\$/)
            assert.equal(await tx.securityEvent.count({ where: { actorId: profile.id, action: 'ACCOUNT_REGISTERED' } }), 1)
            const organizations = await tx.workspace.findMany({ where: { id: { in: [firstList[0].id, secondList[0].id] } } })
            assert.equal(new Set(organizations.map(({ organizationId }) => organizationId)).size, 2)
            assert.equal((await register({ ...input, email: profile.email.toUpperCase() })).status, 409)
            assert.equal(await tx.workspaceMember.count({ where: { userId: profile.id } }), 1)
          })

          await context.test('scopes workspace IDs, member lists and pagination to active membership', async () => {
            const listing = await protectedGet('/workspaces', ownerToken)
            assert.equal(listing.status, 200)
            assert.deepEqual(listing.body.items.map(({ id }) => id), [workspace.id])
            assert.equal((await protectedGet('/workspaces/' + workspace.id, ownerToken)).body.role, 'OWNER')
            for (const id of [sibling.id, outside.id, randomUUID()]) {
              assert.equal((await protectedGet('/workspaces/' + id, ownerToken)).status, 404)
              assert.equal((await protectedGet(`/workspaces/${id}/members`, ownerToken)).status, 404)
            }
            assert.equal((await protectedGet('/workspaces/invalid-id', ownerToken)).status, 400)
            const path = `/workspaces/${workspace.id}/members`
            const members = await protectedGet(path, ownerToken)
            assert.equal(members.status, 200)
            assert.deepEqual(members.body.items.map(({ role }) => role).sort(), ['OWNER', 'VIEWER'])
            assert.deepEqual(Object.keys(members.body.items[0]).sort(), ['displayName', 'id', 'role', 'userId'])
            const end = await protectedGet(`${path}?after=${members.body.items.at(-1).id}`, ownerToken)
            assert.deepEqual(end.body, { items: [], nextCursor: null })
            viewerToken = (await login(viewerEmail, password)).body.accessToken
            assert.equal((await protectedGet('/workspaces/' + workspace.id, viewerToken)).body.role, 'VIEWER')
            assert.equal((await protectedGet(path, viewerToken)).status, 404)
            assert.equal((await protectedGet(`/workspaces/${sibling.id}/members`, viewerToken)).status, 200)
            assert.equal((await protectedGet(`/workspaces/${outside.id}/members`, viewerToken)).status, 404)

            await tx.workspaceMember.update({
              where: { workspaceId_userId: { workspaceId: workspace.id, userId: owner.id } },
              data: { role: 'MEMBER' },
            })
            assert.equal((await protectedGet(path, ownerToken)).status, 404)
          })

          await context.test('keeps customer and contact changes inside the current workspace', async () => {
            const base = `/workspaces/${workspace.id}/customers`
            const outsider = await tx.customer.create({
              data: { workspaceId: outside.id, code: 'TEST-CODE', name: 'Other tenant', type: 'COMPANY' },
            })
            const mutate = (method, path, body, token = ownerToken) => request(path, { method, token, body })
            const input = { code: 'TEST-CODE', name: '  Orchard Test  ', type: 'COMPANY', status: 'ACTIVE' }
            assert.equal((await mutate('POST', base, input, viewerToken)).status, 404)

            const created = await mutate('POST', base, input)
            assert.equal(created.status, 201)
            assert.equal(created.body.name, 'Orchard Test')
            const path = `${base}/${created.body.id}`
            assert.equal(created.headers.get('location'), '/api/v1' + path)
            assert.equal((await protectedGet(path, viewerToken)).status, 200)
            assert.equal((await protectedGet(`${base}/${outsider.id}`, ownerToken)).status, 404)
            assert.equal((await mutate('PATCH', `${base}/${outsider.id}`, { name: 'Unauthorized' })).status, 404)
            assert.equal((await protectedGet(`/workspaces/${outside.id}/customers`, ownerToken)).status, 404)
            assert.equal((await mutate('PATCH', path, { workspaceId: outside.id })).status, 400)
            assert.equal((await mutate('PATCH', path, { status: null })).status, 400)
            assert.equal((await mutate('PATCH', path, { name: 'Orchard Updated' })).body.name, 'Orchard Updated')
            const search = await protectedGet(base + '?q=orchard&status=ACTIVE&type=COMPANY', viewerToken)
            assert.deepEqual(search.body.items.map(({ id }) => id), [created.body.id])
            assert.deepEqual((await protectedGet(base + '?q=%25', viewerToken)).body.items, [])

            const contactsPath = path + '/contacts'
            assert.equal((await mutate('POST', contactsPath, { fullName: 'Unauthorized' }, viewerToken)).status, 404)
            const contact = await mutate('POST', contactsPath, { fullName: 'First Contact', isPrimary: true })
            assert.equal(contact.status, 201)
            const contactPath = contactsPath + '/' + contact.body.id
            const foreignContact = await tx.contact.create({ data: { customerId: outsider.id, fullName: 'Other contact' } })
            assert.equal((await protectedGet(contactsPath + '/' + foreignContact.id, ownerToken)).status, 404)
            assert.equal((await mutate('PATCH', contactsPath + '/' + foreignContact.id, { position: 'Unauthorized' })).status, 404)
            assert.equal((await mutate('PATCH', contactPath, { position: 'Buyer' })).body.position, 'Buyer')
            assert.equal((await protectedGet(contactPath, viewerToken)).body.isPrimary, true)
            assert.equal((await mutate('DELETE', contactPath)).status, 404)
            assert.equal((await mutate('DELETE', path)).status, 404)

            await tx.$executeRaw`SAVEPOINT expected_conflicts`
            assert.equal((await mutate('POST', base, input)).status, 409)
            await tx.$executeRaw`ROLLBACK TO SAVEPOINT expected_conflicts`
            assert.equal((await mutate('POST', contactsPath, { fullName: 'Second Primary', isPrimary: true })).status, 409)
            await tx.$executeRaw`ROLLBACK TO SAVEPOINT expected_conflicts`
            await tx.$executeRaw`RELEASE SAVEPOINT expected_conflicts`

            await tx.workspaceMember.update({
              where: { workspaceId_userId: { workspaceId: workspace.id, userId: owner.id } },
              data: { role: 'ADMIN' },
            })
            assert.equal((await mutate('DELETE', contactPath)).status, 204)
            assert.equal((await protectedGet(contactPath, viewerToken)).status, 404)
            const replacement = await mutate('POST', contactsPath, { fullName: 'Replacement', isPrimary: true })
            assert.equal(replacement.status, 201)
            assert.equal((await mutate('DELETE', path)).status, 204)
            assert.equal((await protectedGet(path, viewerToken)).status, 404)
            assert.equal((await protectedGet(contactsPath, viewerToken)).status, 404)
            assert.ok((await tx.customer.findUniqueOrThrow({ where: { id: created.body.id } })).deletedAt)
            assert.ok((await tx.contact.findUniqueOrThrow({ where: { id: contact.body.id } })).deletedAt)
            assert.equal((await tx.contact.findUniqueOrThrow({ where: { id: replacement.body.id } })).deletedAt, null)

            const history = await protectedGet(path + '/audit', ownerToken)
            assert.equal(history.status, 200)
            assert.ok(history.body.items.some(({ action }) => action === 'SOFT_DELETE'))
            assert.ok(history.body.items.some(({ after, changedFields }) =>
              changedFields.includes('name') && after.name === '[REDACTED]'))
            assert.equal(JSON.stringify(history.body).includes('Orchard Test'), false)
            assert.equal((await protectedGet(path + '/audit', viewerToken)).status, 404)
            const outsideAudit = `/workspaces/${outside.id}/customers/${outsider.id}/audit`
            assert.equal((await protectedGet(outsideAudit, ownerToken)).status, 404)

            await tx.$executeRaw`SAVEPOINT immutable_audit`
            await assert.rejects(tx.$executeRaw`UPDATE audit_logs SET action = 'UPDATE' WHERE customer_id = ${created.body.id}::uuid`)
            await tx.$executeRaw`ROLLBACK TO SAVEPOINT immutable_audit`
            await tx.$executeRaw`RELEASE SAVEPOINT immutable_audit`
          })

          await context.test('sorts, filters, restores and updates customer batches atomically', async () => {
            const base = `/workspaces/${workspace.id}/customers`
            const mutate = (method, path, body, token = ownerToken) => request(path, { method, token, body })
            const a = await mutate('POST', base, { code: 'LIFE-A', name: 'Zebra', legalName: 'Company North', industry: 'Print', type: 'COMPANY' })
            const b = await mutate('POST', base, { code: 'LIFE-B', name: 'Alpha', type: 'INDIVIDUAL' })
            assert.equal(a.status, 201)
            assert.equal(b.status, 201)
            assert.equal(a.body.version, 1)
            const path = base + '/' + a.body.id
            const edit = await mutate('PATCH', path, { version: 1, email: 'fictional@example.com' })
            assert.equal(edit.body.version, 2)
            assert.equal((await mutate('PATCH', path, { version: 1, name: 'Stale' })).status, 409)
            const found = await protectedGet(base + '?q=North&industry=Print&missingPhone=true&page=20&pageSize=10', viewerToken)
            assert.equal(found.body.page, 1)
            assert.equal(found.body.totalItems, 1)
            assert.equal(found.body.items[0].id, a.body.id)
            const sort = await protectedGet(base + '?q=LIFE-&sort=name&direction=asc&page=1&pageSize=10', viewerToken)
            assert.deepEqual(sort.body.items.map(({ id }) => id), [b.body.id, a.body.id])

            const outsideCustomer = await tx.customer.create({
              data: { workspaceId: outside.id, code: 'LIFE-FOREIGN', name: 'Other workspace', type: 'INDIVIDUAL' },
            })
            const bulkPath = base + '/bulk'
            assert.equal((await mutate('POST', bulkPath, { ids: [a.body.id, outsideCustomer.id], action: 'DELETE' })).status, 404)
            assert.equal((await protectedGet(path, viewerToken)).status, 200)
            assert.equal((await mutate('POST', bulkPath, { ids: [a.body.id], action: 'DELETE' }, viewerToken)).status, 404)
            const status = await mutate('POST', bulkPath, { ids: [a.body.id, b.body.id], action: 'STATUS', status: 'ACTIVE' })
            assert.deepEqual(status.body, { processed: 2 })
            assert.equal((await mutate('POST', bulkPath, { ids: [a.body.id, b.body.id], action: 'DELETE' })).status, 200)
            assert.equal((await protectedGet(path, viewerToken)).status, 404)
            assert.equal((await protectedGet(base + '/trash', viewerToken)).status, 404)
            assert.equal((await protectedGet(base + '/trash?q=LIFE-&page=1', ownerToken)).body.totalItems, 2)
            assert.equal((await mutate('POST', path + '/restore', undefined, viewerToken)).status, 404)
            assert.equal((await mutate('POST', base + '/' + outsideCustomer.id + '/restore')).status, 404)
            assert.equal((await mutate('POST', path + '/restore')).status, 204)
            assert.equal((await mutate('POST', bulkPath, { ids: [b.body.id], action: 'RESTORE' })).status, 200)
            assert.equal((await protectedGet(path, viewerToken)).body.status, 'ACTIVE')
            const audit = await protectedGet(path + '/audit?action=RESTORE', ownerToken)
            assert.equal(audit.body.items.length, 1)
          })

          await context.test('records and paginates activities with author and workspace permissions', async () => {
            const customer = await tx.customer.create({
              data: { workspaceId: workspace.id, code: 'ACTIVITY-TEST', name: 'Activity owner', type: 'COMPANY' },
            })
            const foreign = await tx.customer.create({
              data: { workspaceId: outside.id, code: 'ACTIVITY-TEST', name: 'Foreign history', type: 'COMPANY' },
            })
            const base = `/workspaces/${workspace.id}/customers/${customer.id}/activities`
            const foreignPath = `/workspaces/${outside.id}/customers/${foreign.id}/activities`
            const mutate = (method, path, body, token = ownerToken) => request(path, { method, token, body })
            const input = {
              type: 'CALL', subject: '  Quote follow-up  ', notes: 'Confirmed scope',
              occurredAt: '2026-11-28T07:30:00+07:00',
            }
            assert.equal((await protectedGet(foreignPath, ownerToken)).status, 404)
            assert.equal((await mutate('POST', base, input, viewerToken)).status, 404)
            assert.equal((await mutate('POST', base, { ...input, occurredAt: '2026-11-28T07:30:00' })).status, 400)
            assert.equal((await mutate('POST', base, { ...input, authorId: viewer.id })).status, 400)

            const created = await mutate('POST', base, input)
            assert.equal(created.status, 201)
            assert.equal(created.body.subject, 'Quote follow-up')
            assert.equal(created.body.occurredAt, '2026-11-28T00:30:00.000Z')
            assert.deepEqual(created.body.author, { id: owner.id, displayName: 'Test owner' })
            const ownPath = base + '/' + created.body.id
            const foreignActivity = await tx.customerActivity.create({
              data: { customerId: foreign.id, authorId: viewer.id, type: 'NOTE', subject: 'Other tenant', occurredAt: new Date(0) },
            })
            assert.equal((await mutate('PATCH', base + '/' + foreignActivity.id, { subject: 'Unauthorized' })).status, 404)
            assert.equal((await mutate('DELETE', base + '/' + foreignActivity.id)).status, 404)
            assert.equal((await mutate('PATCH', ownPath, { occurredAt: null })).status, 400)

            await tx.customerActivity.createMany({
              data: Array.from({ length: 26 }, (_, index) => ({
                customerId: customer.id, authorId: viewer.id, type: 'NOTE', subject: 'Entry ' + index,
                occurredAt: new Date('2026-11-27T00:00:00.000Z'),
              })),
            })
            const first = await protectedGet(base, viewerToken)
            assert.equal(first.status, 200)
            assert.equal(first.body.items.length, 25)
            assert.equal(first.body.items[0].id, created.body.id)
            const cursor = encodeURIComponent(first.body.nextCursor)
            const second = await protectedGet(base + '?after=' + cursor, viewerToken)
            assert.equal(second.body.items.length, 2)
            assert.equal(second.body.nextCursor, null)
            assert.equal(new Set([...first.body.items, ...second.body.items].map(({ id }) => id)).size, 27)
            assert.equal((await protectedGet(base + '?after=bad-cursor', viewerToken)).status, 400)
            const calls = await protectedGet(base + '?type=CALL', viewerToken)
            assert.deepEqual(calls.body.items.map(({ id }) => id), [created.body.id])

            const othersPath = base + '/' + second.body.items[0].id
            const membership = { workspaceId_userId: { workspaceId: workspace.id, userId: owner.id } }
            await tx.workspaceMember.update({ where: membership, data: { role: 'MEMBER' } })
            assert.equal((await mutate('PATCH', ownPath, { notes: null })).body.notes, null)
            assert.equal((await mutate('PATCH', othersPath, { subject: 'Unauthorized' })).status, 404)
            assert.equal((await mutate('DELETE', ownPath)).status, 404)
            await tx.workspaceMember.update({ where: membership, data: { role: 'ADMIN' } })
            assert.equal((await mutate('PATCH', othersPath, { subject: 'Edited by admin' })).status, 200)
            assert.equal((await mutate('DELETE', ownPath)).status, 204)
            assert.ok((await tx.customerActivity.findUniqueOrThrow({ where: { id: created.body.id } })).deletedAt)
            assert.deepEqual((await protectedGet(base + '?type=CALL', viewerToken)).body.items, [])
            await tx.customer.update({ where: { id: customer.id }, data: { deletedAt: new Date() } })
            assert.equal((await protectedGet(base, viewerToken)).status, 404)
          })

          await context.test('pins notes and enforces task assignment and completion', async () => {
            const customer = await tx.customer.create({
              data: { workspaceId: workspace.id, code: 'RECORDS', name: 'Records', type: 'COMPANY' },
            })
            const foreign = await tx.customer.create({
              data: { workspaceId: outside.id, code: 'RECORDS', name: 'Foreign', type: 'COMPANY' },
            })
            const foreignContact = await tx.contact.create({ data: { customerId: foreign.id, fullName: 'Foreign contact' } })
            const foreignMember = await tx.workspaceMember.findFirstOrThrow({ where: { workspaceId: outside.id } })
            const ownMember = await tx.workspaceMember.findFirstOrThrow({ where: { workspaceId: workspace.id, userId: owner.id } })
            const base = `/workspaces/${workspace.id}/customers/${customer.id}`
            const mutate = (method, path, body, token = ownerToken) => request(path, { method, token, body })
            const a = await mutate('POST', base + '/notes', { body: 'Sensitive fictional note' })
            const b = await mutate('POST', base + '/notes', { body: 'Pinned note', isPinned: true })
            assert.equal(a.status, 201)
            assert.equal(b.status, 201)
            assert.deepEqual((await protectedGet(base + '/notes', viewerToken)).body.items.map(({ id }) => id), [b.body.id, a.body.id])
            assert.equal((await mutate('PATCH', base + '/notes/' + a.body.id, { body: 'Unauthorized' }, viewerToken)).status, 404)
            assert.equal((await mutate('PATCH', base + '/notes/' + b.body.id, { isPinned: false })).status, 200)
            assert.equal((await mutate('POST', base + '/tasks', { title: 'Wrong workspace', assigneeId: foreignMember.id })).status, 404)
            assert.equal((await mutate('POST', base + '/tasks', { title: 'Wrong contact', contactId: foreignContact.id })).status, 404)
            const task = await mutate('POST', base + '/tasks', {
              title: 'Prepare quote', assigneeId: ownMember.id, priority: 'HIGH', dueAt: '2026-12-10T10:00:00+07:00',
            })
            assert.equal(task.status, 201)
            assert.equal(task.body.dueAt, '2026-12-10T03:00:00.000Z')
            const path = base + '/tasks/' + task.body.id
            const done = await mutate('PATCH', path, { status: 'COMPLETED' })
            assert.equal(done.status, 200)
            assert.ok(done.body.completedAt)
            assert.equal((await protectedGet(base + '/tasks?status=COMPLETED', viewerToken)).body.items.length, 1)
            const reopened = await mutate('PATCH', path, { status: 'TODO' })
            assert.equal(reopened.body.completedAt, null)
            assert.equal((await mutate('DELETE', path)).status, 204)
            assert.equal((await protectedGet(base + '/tasks', viewerToken)).body.items.length, 0)
            assert.equal((await mutate('DELETE', base + '/notes/' + a.body.id)).status, 204)
            const audit = await protectedGet(base + '/audit', ownerToken)
            assert.equal(JSON.stringify(audit.body).includes('Sensitive fictional note'), false)
          })

          await context.test('validates private uploads and authorizes attachment downloads', async () => {
            const customer = await tx.customer.create({
              data: { workspaceId: workspace.id, code: 'ATTACHMENT', name: 'File test', type: 'COMPANY' },
            })
            const foreign = await tx.customer.create({
              data: { workspaceId: outside.id, code: 'ATTACHMENT', name: 'Foreign customer', type: 'COMPANY' },
            })
            const path = `/workspaces/${workspace.id}/customers/${customer.id}/attachments`
            const other = `/workspaces/${outside.id}/customers/${foreign.id}/attachments`
            const minimalPdf = Buffer.from('%PDF-1.4\n% fictional fixture\n%%EOF\n')
            function form(content, name, type = 'application/pdf') {
              const body = new FormData()
              body.set('file', new Blob([content], { type }), name)
              return body
            }
            const post = (target, body, token = ownerToken) => request(target, { method: 'POST', body, token })
            assert.equal((await post(path, form('fake file', 'not-a-pdf.pdf'))).status, 400)
            assert.equal((await post(path, form(minimalPdf, 'blocked.html'))).status, 400)
            assert.equal((await post(path, form(minimalPdf, 'viewer.pdf'), viewerToken)).status, 404)
            const result = await post(path, form(minimalPdf, 'valid-fixture.pdf'))
            assert.equal(result.status, 201)
            assert.equal(result.body.originalName, 'valid-fixture.pdf')
            assert.equal(result.body.storageKey, undefined)
            const attachment = path + '/' + result.body.id
            const download = await request(attachment + '/download', { token: viewerToken, binary: true })
            assert.equal(download.status, 200)
            assert.equal(download.headers.get('x-content-type-options'), 'nosniff')
            assert.match(download.headers.get('content-disposition'), /^attachment;/)
            assert.deepEqual(download.body, minimalPdf)
            assert.equal((await request(other + '/' + result.body.id + '/download', { token: viewerToken, binary: true })).status, 404)
            assert.equal((await request(attachment, { method: 'DELETE', token: ownerToken })).status, 204)
            assert.equal((await request(attachment + '/download', { token: viewerToken })).status, 404)
          })

          await context.test('validates customer classification, owner and typed fields against workspace', async () => {
            const customer = await tx.customer.create({
              data: { workspaceId: workspace.id, code: 'CLASSIFY', name: 'Classifier', type: 'COMPANY' },
            })
            const base = `/workspaces/${workspace.id}`
            const settings = base + '/customer-settings'
            const detail = `${base}/customers/${customer.id}`
            const mutate = (method, path, body, token = ownerToken) => request(path, { method, token, body })
            const item = { key: 'partner', name: 'Partner', kind: 'GROUP' }
            assert.equal((await mutate('POST', settings + '/classifications', item, viewerToken)).status, 404)
            const classification = await mutate('POST', settings + '/classifications', item)
            assert.equal(classification.status, 201)
            const outsideGroup = await tx.customerClassification.create({
              data: { workspaceId: outside.id, key: 'other', name: 'Other', kind: 'GROUP' },
            })
            const foreignMember = await tx.workspaceMember.findFirstOrThrow({ where: { workspaceId: outside.id } })
            const member = await tx.workspaceMember.findFirstOrThrow({ where: { workspaceId: workspace.id, userId: owner.id } })
            assert.equal((await mutate('PATCH', detail + '/classification', { classificationIds: [outsideGroup.id] })).status, 404)
            assert.equal((await mutate('PATCH', detail + '/classification', { ownerMembershipId: foreignMember.id })).status, 404)
            assert.equal((await mutate('PATCH', detail + '/classification', {
              classificationIds: [classification.body.id], ownerMembershipId: member.id,
            })).status, 200)
            assert.equal((await protectedGet(detail + '/classification', viewerToken)).body.owner.id, member.id)
            assert.equal((await protectedGet(base + '/customers?groupId=' + classification.body.id, viewerToken)).body.totalItems, 1)
            assert.equal((await mutate('PATCH', settings + '/classifications/' + classification.body.id, { archived: true })).status, 200)
            assert.equal((await protectedGet(detail + '/classification', viewerToken)).body.items[0].name, 'Partner')

            const def = await mutate('POST', settings + '/fields', {
              key: 'budget', name: 'Budget', type: 'NUMBER', required: true, defaultValue: 10, validation: { max: 30 },
            })
            assert.equal(def.status, 201)
            const definitionId = def.body.id
            const values = detail + '/custom-fields'
            assert.equal((await mutate('PATCH', values, { fields: [{ definitionId, value: 'bad' }] })).status, 400)
            assert.equal((await mutate('PATCH', values, { fields: [{ definitionId, value: 31 }] })).status, 400)
            assert.equal((await mutate('PATCH', values, { fields: [{ definitionId, value: 24 }] })).status, 204)
            assert.deepEqual((await protectedGet(values, viewerToken)).body, [{ definitionId, value: 24 }])
            assert.equal((await mutate('PATCH', settings + '/fields/' + definitionId, { validation: { max: 23 } })).status, 409)
            const outsideField = await tx.customFieldDefinition.create({
              data: { workspaceId: outside.id, key: 'other', name: 'Other', type: 'NUMBER' },
            })
            assert.equal((await mutate('PATCH', values, { fields: [{ definitionId: outsideField.id, value: 9 }] })).status, 404)
            const filter = base + '/customers?customFieldId=' + definitionId + '&customFieldQuery=24'
            assert.deepEqual((await protectedGet(filter, viewerToken)).body.items.map(({ id }) => id), [customer.id])
          })

          await context.test('folds Vietnamese search, restores alternate contacts and scopes activity links', async () => {
            const base = `/workspaces/${workspace.id}/customers`
            const customer = await tx.customer.create({ data: {
              workspaceId: workspace.id, code: 'FOLDED', name: 'Điện máy Hòa Bình', type: 'COMPANY', phone: '+84 (91) 234-5678',
            } })
            const customerPath = base + '/' + customer.id
            const contacts = customerPath + '/contacts'
            const activities = customerPath + '/activities'
            const mutate = (method, path, body, token = ownerToken) => request(path, { method, token, body })
            const initial = await mutate('POST', contacts, { fullName: 'Đỗ Văn Hòa', isPrimary: true })
            assert.equal(initial.status, 201)
            for (const q of ['dien may hoa binh', '0912345678', 'do van hoa']) {
              const search = q.startsWith('0') ? '912345678' : q
              const result = await protectedGet(base + '?q=' + encodeURIComponent(search), viewerToken)
              assert.ok(result.body.items.some(({ id }) => id === customer.id))
            }
            const duplicate = await mutate('POST', contacts + '/duplicates', { fullName: 'Do Van Hoa' }, viewerToken)
            assert.equal(duplicate.body[0].id, initial.body.id)
            assert.equal((await mutate('DELETE', contacts + '/' + initial.body.id)).status, 204)
            const current = await mutate('POST', contacts, { fullName: 'New primary', isPrimary: true })
            assert.equal((await protectedGet(contacts + '/trash', viewerToken)).status, 404)
            assert.equal((await protectedGet(contacts + '/trash', ownerToken)).body.items[0].id, initial.body.id)
            assert.equal((await mutate('POST', contacts + '/' + initial.body.id + '/restore')).status, 204)
            assert.equal((await protectedGet(contacts + '/' + initial.body.id, viewerToken)).body.isPrimary, false)
            assert.equal((await protectedGet(contacts + '/' + current.body.id, viewerToken)).body.isPrimary, true)

            const member = await tx.workspaceMember.findFirstOrThrow({ where: { workspaceId: workspace.id, userId: owner.id } })
            const foreign = await tx.workspaceMember.findFirstOrThrow({ where: { workspaceId: outside.id } })
            const occurrence = { type: 'VISIT', subject: 'Visit together', contactId: initial.body.id, occurredAt: '2026-11-28T02:00:00.000Z' }
            assert.equal((await mutate('POST', activities, { ...occurrence, responsibleId: foreign.id })).status, 404)
            const created = await mutate('POST', activities, { ...occurrence, responsibleId: member.id })
            assert.equal(created.status, 201)
            assert.equal(created.body.contact.id, initial.body.id)
            assert.equal(created.body.responsible.id, member.id)
            assert.equal((await protectedGet(activities + '?from=2026-11-28&to=2026-11-29&type=VISIT', viewerToken)).body.items.length, 1)
            assert.equal((await protectedGet(activities + '?from=2026-11-29&to=2026-11-30', viewerToken)).body.items.length, 0)

            const rejected = await mutate('POST', base, { name: '', email: 'bad@example', code: 'VALIDATION', type: 'COMPANY', unknownField: 'redacted' })
            assert.equal(rejected.status, 400)
            assert.deepEqual(rejected.body.fields.map(({ field }) => field).sort(), ['email', 'name'])
            assert.doesNotMatch(JSON.stringify(rejected.body), /bad@example|redacted|unknownField/)
          })

          await context.test('previews and imports CSV / XLSX and exports authorized spreadsheet rows safely', async () => {
            const base = `/workspaces/${workspace.id}`
            const data = base + '/customer-data'
            const post = (path, body, token = ownerToken, binary = false) => request(data + path, { method: 'POST', body, token, binary })
            const sheet = new FormData()
            sheet.set('file', new Blob([
              'Identifier,Customer,Type,Email\r\nPHASE7-CSV,"=1+1",company,a@example.com\r\nBROKEN,Broken,invalid,not-an-email\r\n',
            ]), 'customers.csv')
            assert.equal((await post('/imports', sheet, viewerToken)).status, 404)
            const job = await post('/imports', sheet)
            assert.equal(job.status, 201)
            assert.deepEqual(job.body.headers, ['Identifier', 'Customer', 'Type', 'Email'])
            assert.equal(await tx.customer.count({ where: { workspaceId: workspace.id, code: 'PHASE7-CSV' } }), 0)
            const endpoint = '/imports/' + job.body.id
            const mapping = { code: 'Identifier', name: 'Customer', type: 'Type', email: 'Email' }
            const validated = await post(endpoint + '/validate', { mapping })
            assert.equal(validated.status, 200)
            assert.equal(validated.body.valid, 1)
            assert.equal(validated.body.errors[0].row, 3)
            assert.equal((await post(endpoint + '/execute', { strategy: 'CREATE_ONLY' })).status, 409)
            assert.equal((await post(endpoint + '/execute', { strategy: 'UPDATE_MATCHED' })).status, 400)
            const applied = await post(endpoint + '/execute', { strategy: 'SKIP_DUPLICATES' })
            assert.equal(applied.status, 200)
            assert.equal(applied.body.created, 1)
            assert.equal(applied.body.skipped, 1)
            assert.deepEqual((await post(endpoint + '/execute', { strategy: 'SKIP_DUPLICATES' })).body, applied.body)
            const errors = await request(data + endpoint + '/errors', { token: ownerToken, binary: true })
            assert.match(errors.body.toString(), /"3","invalid:/)
            assert.equal((await protectedGet(`/workspaces/${sibling.id}/customer-data${endpoint}`, viewerToken)).status, 404)
            const customer = await tx.customer.findFirstOrThrow({ where: { workspaceId: workspace.id, code: 'PHASE7-CSV' } })
            assert.equal(customer.name, '=1+1')

            const selected = { format: 'csv', columns: ['code', 'name'], ids: [customer.id] }
            assert.equal((await post('/export', selected, viewerToken)).status, 404)
            const csv = await post('/export', selected, ownerToken, true)
            assert.equal(csv.status, 200)
            assert.match(csv.body.toString(), /"PHASE7-CSV","'=1\+1"/)
            assert.equal((await post('/export', { ...selected, filter: { q: 'never-matches' } })).status, 404)
            const xlsx = await post('/export', { ...selected, format: 'xlsx' }, ownerToken, true)
            assert.equal(xlsx.status, 200)
            assert.equal(xlsx.body.subarray(0, 2).toString(), 'PK')

            const { default: ExcelJS } = await import('exceljs')
            const workbook = new ExcelJS.Workbook()
            const tab = workbook.addWorksheet('Customers')
            tab.addRows([['code', 'name', 'type', 'custom.budget'], ['PHASE7-XLSX', 'Công ty Việt', 'COMPANY', 16]])
            const xlsxUpload = new FormData()
            xlsxUpload.set('file', new Blob([await workbook.xlsx.writeBuffer()]), 'customers.xlsx')
            const excelJob = await post('/imports', xlsxUpload)
            assert.equal(excelJob.status, 201)
            const excelEndpoint = '/imports/' + excelJob.body.id
            assert.equal((await post(excelEndpoint + '/validate', { mapping: { code: 'code', name: 'name', type: 'type', 'custom.budget': 'custom.budget' } })).body.valid, 1)
            assert.equal((await post(excelEndpoint + '/execute', { strategy: 'CREATE_ONLY' })).body.created, 1)
            const excelCustomer = (await post('/duplicates', { name: 'CONG TY VIET' }, viewerToken)).body[0]
            assert.equal(excelCustomer.code, 'PHASE7-XLSX')
            const field = await tx.customFieldDefinition.findFirstOrThrow({ where: { workspaceId: workspace.id, key: 'budget' } })
            assert.equal((await tx.customFieldValue.findFirstOrThrow({ where: { customerId: excelCustomer.id, definitionId: field.id } })).value, 16)
            assert.equal((await post('/export', { ...selected, ids: [excelCustomer.id], fieldIds: [field.id] }, ownerToken, true)).body
              .toString().includes('"custom.budget"'), true)
            const filterView = await post('/views', { name: 'Active companies', query: 'status=ACTIVE&type=COMPANY' }, viewerToken)
            assert.equal(filterView.status, 201)
            assert.equal((await protectedGet(data + '/views', ownerToken)).body.length, 0)
            assert.equal((await request(data + '/views/' + filterView.body.id, { token: ownerToken, method: 'DELETE' })).status, 404)
            assert.equal((await request(data + '/views/' + filterView.body.id, { token: viewerToken, method: 'DELETE' })).status, 204)
          })

          await context.test('merges related records transactionally inside one workspace and safely retries', async () => {
            const base = `/workspaces/${workspace.id}`
            const post = (path, body, token = ownerToken) => request(base + '/customer-data' + path, { method: 'POST', body, token })
            const primary = await tx.customer.create({ data: {
              workspaceId: workspace.id, code: 'MERGE-PRIMARY', name: 'Primary Record', type: 'COMPANY',
            } })
            const source = await tx.customer.create({ data: {
              workspaceId: workspace.id, code: 'MERGE-SOURCE', name: 'Source Record', type: 'COMPANY', email: 'source@example.com',
            } })
            const foreign = await tx.customer.create({ data: {
              workspaceId: outside.id, code: 'FOREIGN-MERGE', name: 'Foreign', type: 'COMPANY',
            } })
            const first = await tx.contact.create({ data: { customerId: primary.id, fullName: 'Existing primary', isPrimary: true } })
            const contact = await tx.contact.create({ data: { customerId: source.id, fullName: 'Source primary', isPrimary: true } })
            const task = await tx.customerTask.create({ data: {
              customerId: source.id, workspaceId: workspace.id, creatorId: owner.id, contactId: contact.id, title: 'Customer follow-up',
            } })
            const sourceActivity = await tx.customerActivity.create({ data: {
              customerId: source.id, workspaceId: workspace.id, authorId: owner.id, contactId: contact.id,
              type: 'FOLLOW_UP', subject: 'Source visit', occurredAt: new Date(),
            } })
            const merge = { primaryId: primary.id, sourceId: source.id }
            assert.equal((await post('/merge/preview', merge, viewerToken)).status, 404)
            assert.equal((await post('/merge/preview', { ...merge, sourceId: foreign.id })).status, 404)
            const preview = await post('/merge/preview', merge)
            assert.equal(preview.status, 200)
            assert.equal(preview.body.counts.contacts, 1)
            assert.equal(preview.body.counts.tasks, 1)
            const input = { ...merge, primaryVersion: primary.version, sourceVersion: source.version, useSourceFields: ['email'] }
            assert.equal((await post('/merge/execute', { ...input, primaryVersion: primary.version + 1 })).status, 409)
            assert.equal((await tx.contact.findUniqueOrThrow({ where: { id: contact.id } })).customerId, source.id)
            const completed = await post('/merge/execute', input)
            assert.equal(completed.status, 200)
            assert.deepEqual((await post('/merge/execute', input)).body, completed.body)
            const contacts = await tx.contact.findMany({ where: { customerId: primary.id } })
            assert.deepEqual(contacts.filter((item) => item.isPrimary).map(({ id }) => id), [first.id])
            const moved = await tx.customerTask.findUniqueOrThrow({ where: { id: task.id } })
            assert.equal(moved.customerId, primary.id)
            assert.equal(moved.contactId, contact.id)
            const movedActivity = await tx.customerActivity.findUniqueOrThrow({ where: { id: sourceActivity.id } })
            assert.equal(movedActivity.customerId, primary.id)
            assert.equal(movedActivity.contactId, contact.id)
            await tx.$executeRaw`SET CONSTRAINTS customer_activities_contact_id_customer_id_fkey IMMEDIATE`
            await tx.$executeRaw`SET CONSTRAINTS customer_activities_contact_id_customer_id_fkey DEFERRED`
            const original = await tx.customer.findUniqueOrThrow({ where: { id: source.id } })
            assert.ok(original.deletedAt)
            assert.equal(original.mergedIntoId, primary.id)
            assert.equal((await protectedGet(base + '/customers/' + source.id, viewerToken)).status, 404)
            const surviving = await protectedGet(base + '/customers/' + primary.id, viewerToken)
            assert.equal(surviving.body.email, 'source@example.com')
            assert.equal(surviving.body.name, 'Primary Record')
            assert.equal(await tx.auditLog.count({ where: { workspaceId: workspace.id, action: 'MERGE', customerId: { in: [primary.id, source.id] } } }), 2)
            assert.equal(await tx.customerMergeRecord.count({ where: { workspaceId: workspace.id, sourceId: source.id } }), 1)
          })

          await context.test('reports Vietnam calendar analytics, excludes deleted customers and enforces export and staff permissions', async () => {
            const analytics = `/workspaces/${workspace.id}/analytics`
            const province = 'Analytics Province'
            const membership = await tx.workspaceMember.findFirstOrThrow({ where: { workspaceId: workspace.id, userId: owner.id } })
            const first = await tx.customer.create({ data: {
              workspaceId: workspace.id, code: 'ANALYTICS-FIRST', name: 'Analytics first', type: 'COMPANY', status: 'ACTIVE',
              province, ownerMembershipId: membership.id, createdAt: new Date('2025-03-01T17:00:00Z'),
            } })
            await tx.customer.createMany({ data: [
              { workspaceId: workspace.id, code: 'ANALYTICS-SECOND', name: 'Analytics older', type: 'COMPANY', province, createdAt: new Date('2025-03-01T16:59:59Z') },
              { workspaceId: workspace.id, code: 'ANALYTICS-DELETED', name: 'Analytics deleted', type: 'COMPANY', province, deletedAt: new Date(), createdAt: new Date('2025-03-02T01:00:00Z') },
              { workspaceId: outside.id, code: 'ANALYTICS-FOREIGN', name: 'Foreign record', type: 'COMPANY', province, createdAt: new Date('2025-03-02T01:00:00Z') },
            ] })
            const source = await tx.customerClassification.create({ data: { workspaceId: workspace.id, kind: 'SOURCE', key: 'analytics-source', name: '=1+2' } })
            const groups = []
            for (const [index, name] of ['Analytics group A', 'Analytics group B'].entries()) {
              groups.push(await tx.customerClassification.create({ data: { workspaceId: workspace.id, kind: 'GROUP', key: 'analytics-group-' + index, name } }))
            }
            await tx.customerClassificationAssignment.createMany({ data: [
              { customerId: first.id, workspaceId: workspace.id, classificationId: source.id, kind: 'SOURCE' },
              ...groups.map(({ id }) => ({ customerId: first.id, workspaceId: workspace.id, classificationId: id, kind: 'GROUP' })),
            ] })
            await tx.customerActivity.create({ data: { customerId: first.id, authorId: owner.id, type: 'CALL',
              subject: 'Analytics interaction', occurredAt: new Date('2025-03-02T03:00:00Z') } })
            await tx.customerTask.create({ data: { customerId: first.id, workspaceId: workspace.id, creatorId: owner.id,
              assigneeId: membership.id, title: 'Analytics completed', status: 'COMPLETED', completedAt: new Date('2025-03-02T05:00:00Z') } })
            const filters = '?' + new URLSearchParams({ from: '2025-03-02', to: '2025-03-03', province })
            const visible = await protectedGet(analytics + filters, viewerToken)
            assert.equal(visible.status, 200)
            assert.equal(visible.body.total, 2)
            assert.equal(visible.body.added, 1)
            assert.equal(visible.body.active, 1)
            assert.deepEqual(visible.body.growth, [{ date: '2025-03-02', count: 1 }, { date: '2025-03-03', count: 0 }])
            assert.equal(visible.body.source[0].id, source.id)
            assert.equal(visible.body.group.length, 2)
            assert.equal(visible.body.staff, null)
            const admin = await protectedGet(analytics + filters + '&sourceId=' + source.id, ownerToken)
            assert.equal(admin.body.total, 1)
            const staff = admin.body.staff.find(({ id }) => id === membership.id)
            assert.deepEqual([staff.assigned, staff.interactions, staff.completed], [1, 1, 1])
            const report = await protectedGet(analytics + '/report' + filters + '&dimension=source', viewerToken)
            assert.deepEqual(report.body.rows, [['2025-03-02', '2025-03-03', '=1+2', 1]])
            assert.equal((await protectedGet(analytics + '/report' + filters + '&dimension=staff', viewerToken)).status, 404)
            assert.equal((await protectedGet(analytics + '/export' + filters, viewerToken)).status, 404)
            assert.equal((await protectedGet(`/workspaces/${outside.id}/analytics` + filters, ownerToken)).status, 404)
            assert.equal((await protectedGet(analytics + '?from=2025-02-30', ownerToken)).status, 400)
            const weekly = await protectedGet(analytics + filters + '&period=week', ownerToken)
            assert.deepEqual(weekly.body.growth, [{ date: '2025-02-24', count: 1 }, { date: '2025-03-03', count: 0 }])
            const csv = await request(analytics + '/export' + filters + '&dimension=source&format=csv', { token: ownerToken, binary: true })
            assert.match(csv.headers.get('content-type'), /^text\/csv/)
            assert.ok(csv.body.toString().includes(`"'=1+2"`))
            const xlsx = await request(analytics + '/export' + filters + '&dimension=source&format=xlsx', { token: ownerToken, binary: true })
            assert.equal(xlsx.body.subarray(0, 2).toString(), 'PK')
            assert.equal(await tx.auditLog.count({ where: { workspaceId: workspace.id, entityType: 'analytics_export' } }), 2)
          })

          await context.test('consolidates Customer 360, pages timeline and preserves cross-record links on merge', async () => {
            const base = `/workspaces/${workspace.id}/customers`
            const now = new Date()
            const primary = await tx.customer.create({ data: {
              workspaceId: workspace.id, code: 'C360-MAIN', name: '360 Primary', type: 'COMPANY', email: '360@example.com',
            } })
            const alternate = await tx.customer.create({ data: {
              workspaceId: workspace.id, code: 'C360-ALT', name: '360 Alternate', type: 'COMPANY',
            } })
            const target = await tx.customer.create({ data: {
              workspaceId: workspace.id, code: 'C360-PARTNER', name: '360 Partner', type: 'COMPANY',
            } })
            const foreign = await tx.customer.create({ data: {
              workspaceId: outside.id, code: 'C360-FOREIGN', name: '360 Foreign', type: 'COMPANY',
            } })
            const endpoint = `${base}/${primary.id}/360`
            const alternateEndpoint = `${base}/${alternate.id}/360`
            const targetEndpoint = `${base}/${target.id}/360`
            const post = (path, body, token = ownerToken) => request(path, { method: 'POST', token, body })
            const profile = (await protectedGet(endpoint, ownerToken)).body
            assert.deepEqual(profile.segments, ['NEW', 'UNASSIGNED'])
            assert.equal(profile.score.score, null)
            assert.equal(profile.transactionsStatus, 'NOT_CONNECTED')
            const pair = { targetId: target.id, kind: 'PARTNER' }
            assert.equal((await post(endpoint + '/relationships', pair, viewerToken)).status, 404)
            assert.equal((await post(endpoint + '/relationships', { ...pair, targetId: foreign.id })).status, 404)
            assert.equal((await post(endpoint + '/relationships', { ...pair, targetId: primary.id })).status, 400)
            const linked = await post(alternateEndpoint + '/relationships', pair)
            assert.equal(linked.status, 201)
            assert.equal((await post(targetEndpoint + '/relationships', { ...pair, targetId: alternate.id })).status, 409)
            assert.equal((await protectedGet(alternateEndpoint + '/relationships', viewerToken)).body.items[0].direction, 'BOTH')
            assert.equal((await post(targetEndpoint + '/relationships', { targetId: alternate.id, kind: 'REFERS' })).status, 201)

            await tx.customerActivity.create({ data: { customerId: alternate.id, authorId: owner.id, type: 'CALL', subject: '360 Call', occurredAt: now } })
            await tx.customerTask.create({ data: { customerId: alternate.id, workspaceId: workspace.id, creatorId: owner.id,
              title: 'Open and overdue', dueAt: new Date(now.getTime() - 10_000) } })
            await tx.customerNote.createMany({ data: Array.from({ length: 22 }, (_, index) => ({
              customerId: alternate.id, authorId: owner.id, body: '360 Note ' + index, createdAt: now,
            })) })
            const identity = await tx.customerExternalIdentity.create({ data: {
              customerId: alternate.id, workspaceId: workspace.id, sourceKey: 'bookkeeping', sourceLabel: 'Accounting',
              externalCustomerId: 'external-003', syncedAt: now,
            } })
            await tx.customerExternalTransaction.create({ data: { workspaceId: workspace.id, identityId: identity.id,
              label: 'Verified invoice', externalTransactionId: 'invoice-001', occurredAt: now,
              amount: '12500.2500', currency: 'VND' } })
            assert.equal((await protectedGet(alternateEndpoint, viewerToken)).body.transactionsStatus, 'RESTRICTED')
            assert.equal((await protectedGet(alternateEndpoint + '/timeline?kind=TRANSACTION', viewerToken)).status, 404)
            const first = await protectedGet(alternateEndpoint + '/timeline?kind=NOTE', viewerToken)
            assert.equal(first.status, 200)
            assert.equal(first.body.items.length, 20)
            const next = await protectedGet(alternateEndpoint + '/timeline?kind=NOTE&after=' + encodeURIComponent(first.body.nextCursor), viewerToken)
            assert.equal(next.body.items.length, 2)
            assert.equal(new Set([...first.body.items, ...next.body.items].map(({ id }) => id)).size, 22)
            const filtered = await protectedGet(base + '?segment=NEEDS_FOLLOW_UP&q=C360-ALT', viewerToken)
            assert.deepEqual(filtered.body.items.map(({ id }) => id), [alternate.id])

            const merged = await post(`/workspaces/${workspace.id}/customer-data/merge/execute`, {
              sourceId: alternate.id, primaryId: primary.id, sourceVersion: alternate.version, primaryVersion: primary.version,
            })
            assert.equal(merged.status, 200)
            assert.equal((await protectedGet(alternateEndpoint, viewerToken)).status, 404)
            const unified = (await protectedGet(endpoint, ownerToken)).body
            assert.equal(unified.score.score, 75)
            assert.deepEqual(unified.segments, ['NEW', 'ENGAGED', 'NEEDS_FOLLOW_UP', 'UNASSIGNED'])
            assert.equal(unified.sources[0].key, 'bookkeeping')
            const history = (await protectedGet(endpoint + '/timeline?kind=TRANSACTION', ownerToken)).body.items
            assert.equal(history[0].externalReference, 'invoice-001')
            assert.equal(history[0].amount, '12500.2500')
            assert.equal((await protectedGet(endpoint + '/timeline?kind=MERGE', viewerToken)).body.items[0].detail, alternate.code)
            const relations = (await protectedGet(endpoint + '/relationships', viewerToken)).body.items
            assert.equal(relations.length, 2)
            assert.equal(relations.find(({ kind }) => kind === 'REFERS').direction, 'INCOMING')
            const remove = endpoint + '/relationships/' + relations[0].id
            assert.equal((await request(remove, { method: 'DELETE', token: viewerToken })).status, 404)
            assert.equal((await request(remove, { method: 'DELETE', token: ownerToken })).status, 204)
          })

          await context.test('syncs integration files and webhooks idempotently, reviews conflicts and scopes management', async () => {
            const endpoint = `/workspaces/${workspace.id}/integrations`
            const post = (path, body, token = ownerToken) => request(path, { method: 'POST', token, body })
            const mapping = { customerCode: 'code', externalCustomerId: 'external', externalTransactionId: 'id',
              label: 'label', occurredAt: 'time', amount: 'amount', currency: 'currency' }
            const customer = await tx.customer.create({ data: { workspaceId: workspace.id, code: 'P10-CUSTOMER', name: 'Integration customer', type: 'COMPANY' } })
            const other = await tx.customer.create({ data: { workspaceId: workspace.id, code: 'P10-OTHER', name: 'Other customer', type: 'COMPANY' } })
            const base = { name: 'CSV transfer', kind: 'FILE', mapping }
            assert.equal((await protectedGet(endpoint, viewerToken)).status, 404)
            assert.equal((await post(endpoint, base, viewerToken)).status, 404)
            assert.equal((await post(endpoint, { ...base, intervalMinutes: 5 })).status, 400)
            assert.equal((await post(endpoint, { ...base, mapping: { customerCode: 'code' } })).status, 400)
            const created = await post(endpoint, base)
            assert.equal(created.status, 201)
            const id = created.body.source.id
            const file = (amount, code = customer.code) => {
              const data = new FormData()
              data.set('file', new Blob([`code,external,id,label,time,amount,currency\n${code},e-1,t-1,Invoice,2026-11-28T02:00:00+07:00,${amount},VND\n`]), 'transfer.csv')
              return post(`${endpoint}/${id}/file`, data)
            }
            assert.equal((await file('100')).body.processed, 1)
            assert.equal((await file('100.0')).body.outcome, 'COMPLETED')
            const { writeSheet } = await import('../dist/modules/customer-data/spreadsheets.js')
            const xlsx = new FormData()
            xlsx.set('file', new Blob([await writeSheet('xlsx', ['code', 'external', 'id', 'label', 'time', 'amount', 'currency'],
              [[customer.code, 'e-1', 't-1', 'Invoice', '2026-11-27T19:00:00Z', 100, 'VND']])]), 'transfer.xlsx')
            assert.equal((await post(`${endpoint}/${id}/file`, xlsx)).body.processed, 1)
            const identity = await tx.customerExternalIdentity.findFirstOrThrow({ where: { workspaceId: workspace.id, sourceKey: id } })
            const where = { workspaceId: workspace.id, identityId: identity.id }
            assert.equal(await tx.customerExternalTransaction.count({ where }), 1)
            const conflictRun = await file('200')
            assert.equal(conflictRun.body.outcome, 'WITH_ISSUES')
            assert.equal((await tx.customerExternalTransaction.findFirstOrThrow({ where })).amount.toFixed(), '100')
            const conflicts = `${endpoint}/${id}/runs/${conflictRun.body.id}/conflicts`
            const rows = (await protectedGet(conflicts, ownerToken)).body
            assert.equal(rows[0].code, 'TRANSACTION_CHANGED')
            const review = conflicts + '/' + rows[0].id
            assert.equal((await post(review, { decision: 'ACCEPT_INCOMING' })).status, 204)
            assert.equal((await post(review, { decision: 'ACCEPT_INCOMING' })).status, 409)
            assert.equal((await tx.customerExternalTransaction.findFirstOrThrow({ where })).amount.toFixed(), '200')
            const wrong = await file('200', other.code)
            assert.equal((await protectedGet(`${endpoint}/${id}/runs/${wrong.body.id}/conflicts`, ownerToken)).body[0].code, 'IDENTITY_CONFLICT')

            const hook = await post(endpoint, { ...base, name: 'Webhook transfer', kind: 'WEBHOOK' })
            assert.equal(hook.status, 201)
            const hookId = hook.body.source.id
            const token = hook.body.token
            assert.equal(typeof token, 'string')
            const webhook = (value, body) => request('/integrations/webhooks/' + hookId, {
              method: 'POST', headers: { 'x-customerhub-webhook-token': value }, body,
            })
            const payload = { rows: [{ code: customer.code, external: 'remote-customer', id: 'hook-transaction',
              label: 'Webhook invoice', time: '2026-11-28T02:00:00Z' }] }
            assert.equal((await webhook('x'.repeat(43), payload)).status, 404)
            assert.equal((await webhook(token, payload)).body.processed, 1)
            const rotated = await post(`${endpoint}/${hookId}/token`)
            assert.equal((await webhook(token, payload)).status, 404)
            assert.equal((await webhook(rotated.body.token, [])).body.outcome, 'COMPLETED')
            const history = (await protectedGet(`${endpoint}/${hookId}/runs`, ownerToken)).body.items
            assert.equal(history[0].trigger, 'WEBHOOK')
            const snapshot = JSON.stringify((await protectedGet(endpoint, ownerToken)).body)
            assert.equal(snapshot.includes(token), false)
            assert.equal(snapshot.includes('webhookHash'), false)
            assert.equal((await protectedGet(`/workspaces/${outside.id}/integrations`, ownerToken)).status, 404)
            const timeline = (await protectedGet(`/workspaces/${workspace.id}/customers/${customer.id}/360/timeline?kind=TRANSACTION`, ownerToken)).body.items
            assert.deepEqual(new Set(timeline.map(({ source }) => source)), new Set(['CSV transfer', 'Webhook transfer']))
            const merge = await post(`/workspaces/${workspace.id}/customer-data/merge/execute`, {
              primaryId: other.id, sourceId: customer.id, primaryVersion: other.version, sourceVersion: customer.version,
            })
            assert.equal(merge.status, 200)
            assert.equal((await file('200')).body.processed, 1)
            assert.equal((await tx.customerExternalIdentity.findUniqueOrThrow({ where: { id: identity.id } })).customerId, other.id)
            assert.equal(await tx.customerExternalTransaction.count({ where }), 1)
          })

          await context.test('runs server-approved REST, PostgreSQL and Google Sheets profiles and claims a due schedule', async () => {
            const { IntegrationService } = await import('../dist/modules/integrations/integration.service.js')
            const endpoint = `/workspaces/${workspace.id}/integrations`
            const post = (path, body) => request(path, { method: 'POST', token: ownerToken, body })
            const name = 'CUSTOMERHUB_INTEGRATION_PROFILES'
            const dbSecret = 'CUSTOMERHUB_CONNECTOR_TEST_DSN'
            const googleSecret = 'CUSTOMERHUB_CONNECTOR_TEST_GOOGLE_TOKEN'
            const prior = [process.env[name], process.env[dbSecret], process.env[googleSecret]]
            process.env[name] = JSON.stringify({ [workspace.id]: {
              sales: { kind: 'REST', url: 'https://phase10.example.test/api/rows' },
              ledger: { kind: 'DATABASE', databaseUrlEnv: dbSecret, schema: 'information_schema', view: 'sql_implementation_info' },
              sheet: { kind: 'GOOGLE_SHEETS', spreadsheetId: 'fixtureSheet001', range: 'Sheet1!A1:B3', tokenEnv: googleSecret },
            } })
            process.env[dbSecret] = url.href
            process.env[googleSecret] = randomBytes(24).toString('base64url')
            const originalFetch = globalThis.fetch
            const profileMock = context.mock.method(globalThis, 'fetch', (input, init) => {
              const target = new URL(input)
              if (target.hostname === 'phase10.example.test') {
                assert.equal(init.redirect, 'error')
                return Promise.resolve(Response.json([{ code: 'P10-REST', external: 'rest-001' }]))
              }
              if (target.hostname === 'sheets.googleapis.com') {
                assert.equal(init.headers.Authorization, 'Bearer ' + process.env[googleSecret])
                assert.equal(target.searchParams.get('majorDimension'), 'ROWS')
                return Promise.resolve(Response.json({ values: [['code', 'external'], ['P10-SHEET', 'gs-001']] }))
              }
              return originalFetch(input, init)
            })
            try {
              const fixture = await tx.$queryRaw`SELECT implementation_info_id AS id FROM information_schema.sql_implementation_info LIMIT 1`
              assert.equal(typeof fixture[0].id, 'string')
              await tx.customer.createMany({ data: ['P10-REST', 'P10-SHEET', fixture[0].id].map((code) => ({
                workspaceId: workspace.id, code, type: 'COMPANY', name: 'Profile ' + code,
              })) })
              const mapping = { customerCode: 'code', externalCustomerId: 'external' }
              const profiles = (await protectedGet(endpoint + '/profiles', ownerToken)).body
              assert.deepEqual(profiles.map(({ key }) => key).sort(), ['ledger', 'sales', 'sheet'])
              assert.equal((await post(endpoint, { name: 'Wrong', kind: 'REST', profile: 'ledger', mapping })).status, 400)
              const rest = (await post(endpoint, { name: 'Sales API', kind: 'REST', profile: 'sales', mapping, intervalMinutes: 5 })).body.source
              assert.equal((await post(`${endpoint}/${rest.id}/pull`)).body.processed, 1)
              const google = (await post(endpoint, { name: 'Google sheet', kind: 'GOOGLE_SHEETS', profile: 'sheet', mapping, intervalMinutes: 5 })).body.source
              await tx.integrationSource.update({ where: { id: google.id }, data: { nextRunAt: new Date(Date.now() - 60000) } })
              await app.get(IntegrationService).tick()
              const scheduled = (await protectedGet(`${endpoint}/${google.id}/runs`, ownerToken)).body.items
              assert.deepEqual(scheduled.map(({ trigger, processed }) => [trigger, processed]), [['SCHEDULE', 1]])
              const database = (await post(endpoint, { name: 'Read-only PostgreSQL', kind: 'DATABASE', profile: 'ledger',
                mapping: { customerCode: 'implementation_info_id', externalCustomerId: 'implementation_info_id' } })).body.source
              const direct = await post(`${endpoint}/${database.id}/pull`)
              assert.equal(direct.body.processed, 1)
              assert.equal(await tx.customerExternalIdentity.count({ where: { workspaceId: workspace.id, sourceKey: database.id } }), 1)
            } finally {
              profileMock.mock.restore()
              for (const [index, key] of [name, dbSecret, googleSecret].entries()) {
                if (prior[index] === undefined) delete process.env[key]
                else process.env[key] = prior[index]
              }
            }
          })

          await context.test('tracks sales stages, preserves versions and forecasts by currency and latest outcome', async () => {
            const endpoint = `/workspaces/${workspace.id}/sales`
            const move = (item, stageKey, user = ownerToken) => request(endpoint + '/opportunities/' + item.id + '/stage', {
              token: user, method: 'PATCH', body: { stageKey, version: item.version },
            })
            const create = (body, user = ownerToken) => request(endpoint + '/opportunities', { token: user, method: 'POST', body })
            const fixtures = []
            for (const [code, workspaceId] of [['SALES-CUSTOMER', workspace.id], ['SALES-CANONICAL', workspace.id], ['SALES-FOREIGN', outside.id]]) {
              fixtures.push(await tx.customer.create({ data: { workspaceId, code, name: code, type: 'COMPANY' } }))
            }
            const [lead, canonical, foreign] = fixtures
            const board = await protectedGet(endpoint + '/board', viewerToken)
            assert.equal(board.status, 200)
            assert.deepEqual(board.body.map(({ key }) => key), ['QUALIFY', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'])
            const common = { title: 'Sales test', customerId: lead.id, amount: '1000.25', currency: 'USD', expectedCloseOn: '2026-11-28' }
            assert.equal((await create(common, viewerToken)).status, 404)
            assert.equal((await create({ ...common, customerId: foreign.id })).status, 404)
            assert.equal((await create({ ...common, expectedCloseOn: '2026-02-30' })).status, 400)
            const stages = await request(endpoint + '/stages', { token: ownerToken, method: 'POST', body: { name: 'Thẩm định', probability: 40 } })
            assert.equal(stages.status, 201)
            assert.equal((await request(endpoint + '/stages/WON', { token: ownerToken, method: 'PATCH', body: { probability: 50 } })).status, 400)
            const opening = await create({ ...common, stageKey: stages.body.key })
            assert.equal(opening.status, 201)
            const opportunity = opening.body
            const second = (await create({ ...common, title: 'Other currency', amount: '500', currency: 'VND' })).body
            const third = (await create({ ...common, title: 'Undated', expectedCloseOn: null })).body
            const filtered = await protectedGet(endpoint + '/opportunities?customerId=' + lead.id + '&stageKey=' + stages.body.key, viewerToken)
            assert.deepEqual(filtered.body.items.map(({ id }) => id), [opportunity.id])

            const dates = '?from=2026-11-01&to=2026-11-30&customerId=' + lead.id
            const before = await protectedGet(endpoint + '/forecast' + dates, ownerToken)
            assert.equal(before.status, 200)
            assert.equal(before.body.open, 3)
            assert.equal(before.body.undated, 1)
            assert.equal(before.body.winRate, null)
            assert.deepEqual(before.body.currencies, [{ currency: 'USD', expected: '1000.25', weighted: '400.10', wonAmount: '0.00' },
              { currency: 'VND', expected: '500.00', weighted: '100.00', wonAmount: '0.00' }])

            assert.equal((await move(opportunity, 'WON', viewerToken)).status, 404)
            const won = await move(opportunity, 'WON')
            assert.equal(won.status, 200)
            assert.equal((await move(opportunity, 'LOST')).status, 409)
            assert.equal((await move(second, 'LOST')).status, 200)
            assert.equal((await move(third, 'WON')).status, 200)
            const latestThird = await tx.salesOpportunity.findUniqueOrThrow({ where: { id: third.id } })
            assert.equal((await move(latestThird, 'NEGOTIATION')).status, 200)
            await tx.salesOpportunityEvent.updateMany({
              where: { workspaceId: workspace.id, opportunityId: { in: [opportunity.id, second.id, third.id] }, fromStageKey: { not: null } },
              data: { occurredAt: new Date('2026-11-28T02:00:00+07:00') },
            })
            const result = (await protectedGet(endpoint + '/forecast' + dates, viewerToken)).body
            assert.deepEqual([result.won, result.lost, result.winRate, result.open], [1, 1, 50, 1])
            assert.deepEqual(result.currencies, [{ currency: 'USD', expected: '0.00', weighted: '0.00', wonAmount: '1000.25' }])
            const timeline = await protectedGet(endpoint + '/opportunities/' + opportunity.id + '/history', viewerToken)
            assert.deepEqual(timeline.body.items.map(({ toStage }) => toStage.key), ['WON', stages.body.key])
            const crossTenant = await protectedGet(`/workspaces/${outside.id}/sales/board`, ownerToken)
            assert.equal(crossTenant.status, 404)
            const merge = await request(`/workspaces/${workspace.id}/customer-data/merge/execute`, { method: 'POST', token: ownerToken,
              body: { primaryId: canonical.id, primaryVersion: canonical.version, sourceId: lead.id, sourceVersion: lead.version },
            })
            assert.equal(merge.status, 200)
            assert.equal(merge.body.counts.opportunities, 3)
            const moved = await tx.salesOpportunity.findUniqueOrThrow({ where: { id: opportunity.id } })
            assert.equal(moved.customerId, canonical.id)
            assert.equal(moved.version, won.body.version + 1)
          })

          await context.test('runs CRM workflows once and scopes assignments, retries and reminders to the workspace', async () => {
            const { WorkflowWorker } = await import('../dist/modules/workflows/workflow-worker.js')
            const { enqueueWorkflows } = await import('../dist/modules/workflows/workflow-config.js')
            const base = `/workspaces/${workspace.id}`
            const endpoint = base + '/workflows'
            const write = (path, body = {}, token = ownerToken, method = 'POST') => request(path, { method, token, body })
            const worker = app.get(WorkflowWorker)
            const user = await tx.user.create({ data: { email: `workflow-${suffix}@example.com`, displayName: 'Workflow assignee' } })
            const member = await tx.workspaceMember.create({ data: { workspaceId: workspace.id, userId: user.id, role: 'MEMBER' } })
            const foreign = await tx.workspaceMember.findFirstOrThrow({ where: { workspaceId: outside.id } })
            const assign = { kind: 'ASSIGN_OWNER', membershipId: member.id }
            const task = { kind: 'CREATE_TASK', title: 'Review new lead', delayHours: 2 }
            const reminder = { kind: 'REMIND', title: 'Follow up', delayHours: 0 }
            const config = { name: 'Triage new lead', trigger: 'CUSTOMER_CREATED',
              conditions: { customerStatus: 'LEAD', customerType: 'COMPANY' },
              actions: [assign, task, reminder, { kind: 'SET_STATUS', status: 'ACTIVE' }] }
            assert.equal((await protectedGet(endpoint + '/rules', viewerToken)).status, 404)
            assert.equal((await protectedGet(`/workspaces/${outside.id}/workflows/reminders`, ownerToken)).status, 404)
            assert.equal((await write(endpoint + '/rules', { ...config, actions: [{ ...assign, membershipId: foreign.id }] })).status, 400)
            const rule = await write(endpoint + '/rules', config)
            assert.equal(rule.status, 201)
            const statusRule = await write(endpoint + '/rules', { ...config, trigger: 'CUSTOMER_STATUS_CHANGED',
              conditions: { customerStatus: 'ACTIVE' }, actions: [reminder] })
            assert.equal(statusRule.status, 201)
            const create = (code, status) => write(base + '/customers', { code, name: code, type: 'COMPANY', status })
            const nonmatch = await create('WF-NONMATCH', 'ACTIVE')
            assert.equal(nonmatch.status, 201)
            const response = await create('WF-LEAD', 'LEAD')
            assert.equal(response.status, 201)
            const customerId = response.body.id
            const runScope = { workspaceId: workspace.id }
            const recordScope = { workspaceId: workspace.id, customerId }
            await enqueueWorkflows(tx, workspace.id, [{
              trigger: 'CUSTOMER_CREATED', key: 'customer-created:' + customerId, customerId, type: 'COMPANY', status: 'LEAD',
            }])
            assert.equal(await tx.workflowRun.count({ where: runScope }), 1)
            await worker.tick()
            await worker.tick()
            const run = await tx.workflowRun.findFirstOrThrow({ where: runScope })
            assert.deepEqual([run.state, run.attempts], ['SUCCEEDED', 1])
            const updated = await tx.customer.findUniqueOrThrow({ where: { id: customerId } })
            assert.deepEqual([updated.status, updated.ownerMembershipId], ['ACTIVE', member.id])
            assert.equal(await tx.customerTask.count({ where: { ...recordScope, assigneeId: member.id, title: task.title } }), 1)
            const due = await protectedGet(endpoint + '/reminders?status=DUE', viewerToken)
            assert.equal(due.status, 200)
            assert.equal(due.body.items.length, 1)
            const complete = endpoint + '/reminders/' + due.body.items[0].id + '/complete'
            assert.equal((await write(complete, {}, viewerToken)).status, 404)
            assert.equal((await write(complete)).status, 204)
            assert.equal((await protectedGet(endpoint + '/reminders?status=DONE', ownerToken)).body.items.length, 1)
            assert.equal(await tx.workflowRun.count({ where: runScope }), 1)

            const manual = await write(endpoint + '/rules', { ...config, trigger: 'MANUAL', conditions: {}, actions: [task, assign, reminder] })
            assert.equal(manual.status, 201)
            const start = endpoint + '/rules/' + manual.body.id
            const manualRun = await write(start + '/run', { customerId })
            assert.equal(manualRun.status, 201)
            await tx.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } })
            await worker.tick()
            const runKey = { id: manualRun.body.id }
            const failed = await tx.workflowRun.findUniqueOrThrow({ where: runKey })
            assert.deepEqual([failed.state, failed.outcome, failed.attempts], ['FAILED', 'ASSIGNEE_UNAVAILABLE', 1])
            assert.equal(await tx.customerTask.count({ where: recordScope }), 1)
            assert.equal(await tx.workflowReminder.count({ where: recordScope }), 1)
            await tx.user.update({ where: { id: user.id }, data: { status: 'ACTIVE' } })
            const retry = endpoint + '/runs/' + failed.id + '/retry'
            assert.equal((await write(retry)).status, 204)
            assert.equal((await write(retry)).status, 409)
            await worker.tick()
            const retried = await tx.workflowRun.findUniqueOrThrow({ where: runKey })
            assert.deepEqual([retried.state, retried.attempts], ['SUCCEEDED', 2])
            assert.equal(await tx.customerTask.count({ where: recordScope }), 2)
            assert.equal(await tx.workflowReminder.count({ where: recordScope }), 2)
            const pending = (await write(start + '/run', { customerId })).body
            assert.equal((await write(start + '/state', { enabled: false, revision: manual.body.revision }, ownerToken, 'PATCH')).status, 200)
            await worker.tick()
            const skipped = await tx.workflowRun.findUniqueOrThrow({ where: { id: pending.id } })
            assert.deepEqual([skipped.state, skipped.outcome, skipped.attempts], ['SKIPPED', 'RULE_DISABLED', 0])
            assert.equal(await tx.customerTask.count({ where: recordScope }), 2)

            const sales = await write(endpoint + '/rules', { ...config, trigger: 'SALES_STAGE_CHANGED',
              conditions: { salesStage: 'WON' }, actions: [{ ...reminder, title: 'Call after win' }] })
            assert.equal(sales.status, 201)
            const opportunity = await write(base + '/sales/opportunities', { title: 'Workflow sale', customerId, amount: '100000', currency: 'VND' })
            assert.equal(opportunity.status, 201)
            const stagePath = base + '/sales/opportunities/' + opportunity.body.id + '/stage'
            const proposal = await write(stagePath, { stageKey: 'PROPOSAL', version: opportunity.body.version }, ownerToken, 'PATCH')
            assert.equal(proposal.status, 200)
            assert.equal(await tx.workflowRun.count({ where: { ruleId: sales.body.id } }), 0)
            assert.equal((await write(stagePath, { stageKey: 'WON', version: proposal.body.version }, ownerToken, 'PATCH')).status, 200)
            await worker.tick()
            const history = await protectedGet(endpoint + '/runs', ownerToken)
            assert.equal(history.status, 200)
            assert.equal(history.body.items.find(({ rule }) => rule.trigger === 'SALES_STAGE_CHANGED').state, 'SUCCEEDED')
            assert.equal(await tx.workflowReminder.count({ where: { ...recordScope, title: 'Call after win' } }), 1)

            const bulk = (status) => write(base + '/customers/bulk', { ids: [nonmatch.body.id], action: 'STATUS', status })
            for (const status of ['INACTIVE', 'ACTIVE', 'ACTIVE']) assert.equal((await bulk(status)).status, 200)
            const where = { ruleId: statusRule.body.id, customerId: nonmatch.body.id }
            assert.equal(await tx.workflowRun.count({ where }), 1)

            const sheet = new FormData()
            sheet.set('file', new Blob(['Code,Name,Type\r\nWF-CSV,Workflow CSV,company\r\n']), 'workflow.csv')
            const upload = await write(base + '/customer-data/imports', sheet)
            assert.equal(upload.status, 201)
            const job = base + '/customer-data/imports/' + upload.body.id
            assert.equal((await write(job + '/validate', { mapping: { code: 'Code', name: 'Name', type: 'Type' } })).status, 200)
            for (let index = 0; index < 2; index++) assert.equal((await write(job + '/execute', { strategy: 'CREATE_ONLY' })).status, 200)
            const imported = await tx.customer.findUniqueOrThrow({ where: { workspaceId_code: { workspaceId: workspace.id, code: 'WF-CSV' } } })
            const importRun = { ruleId: rule.body.id, customerId: imported.id }
            assert.equal(await tx.workflowRun.count({ where: importRun }), 1)
            await worker.tick()
            assert.equal((await tx.workflowRun.findFirstOrThrow({ where: where })).state, 'SUCCEEDED')
            assert.equal((await tx.workflowRun.findFirstOrThrow({ where: importRun })).state, 'SUCCEEDED')
          })

          await context.test('delivers private notifications, streams unread changes and honors channel preferences', async () => {
            const { NotificationWorker } = await import('../dist/modules/notifications/notification-worker.js')
            const worker = app.get(NotificationWorker)
            const endpoint = '/notifications'
            const get = (path, token = ownerToken) => protectedGet(endpoint + path, token)
            const set = (path, body, token = ownerToken, method = 'PATCH') => request(endpoint + path, { method, body, token })
            const scope = { workspaceId: workspace.id, userId: owner.id }
            const member = await tx.workspaceMember.findFirstOrThrow({ where: scope })
            const customer = await tx.customer.create({ data: { workspaceId: workspace.id, code: 'P13-TEST', name: 'P13 assigned customer', type: 'COMPANY' } })
            const membership = { membershipId: member.id, workspaceId: workspace.id, customerId: customer.id }
            const customerApi = `/workspaces/${workspace.id}/customers/${customer.id}`
            const assign = () => request(customerApi + '/classification', { method: 'PATCH', token: ownerToken, body: { ownerMembershipId: member.id } })
            assert.equal((await get('/preferences')).body.items.every((item) => item.inApp && !item.email), true)
            assert.equal((await request(endpoint + '/summary')).status, 401)
            const stream = await fetch(baseUrl + endpoint + '/stream', {
              headers: { Authorization: 'Bearer ' + ownerToken }, signal: AbortSignal.timeout(12_000),
            })
            assert.match(stream.headers.get('content-type'), /text\/event-stream/)
            const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader()
            let frames = ''
            async function readUnread() {
              for (;;) {
                const end = frames.indexOf('\n\n')
                if (end >= 0) {
                  const frame = frames.slice(0, end)
                  frames = frames.slice(end + 2)
                  const data = frame.split('\n').find((line) => line.startsWith('data:'))
                  if (data) return JSON.parse(data.slice(5)).unread
                } else {
                  const { value, done } = await reader.read()
                  assert.equal(done, false)
                  frames += value.replace(/\r/g, '')
                }
              }
            }
            try {
              const initial = await readUnread()
              assert.equal((await assign()).status, 200)
              assert.equal((await assign()).status, 200)
              assert.equal(await readUnread(), initial + 1)
            } finally {
              await reader.cancel()
            }
            const assignment = await tx.notification.findFirstOrThrow({ where: { ...membership, kind: 'CUSTOMER_ASSIGNED' } })
            assert.equal(await tx.notification.count({ where: { ...membership, kind: 'CUSTOMER_ASSIGNED' } }), 1)
            assert.equal((await get('/' + assignment.id, viewerToken)).status, 404)
            assert.equal((await set('/' + assignment.id + '/read', {}, viewerToken)).status, 404)
            assert.equal((await get('?filter=UNREAD')).body.items.find((notice) => notice.id === assignment.id).customerId, customer.id)
            assert.equal((await set('/' + assignment.id + '/read', {})).status, 204)
            assert.equal((await set('/' + assignment.id + '/read', {})).status, 204)
            assert.ok((await get('/' + assignment.id)).body.readAt)

            const pref = '/preferences/TASK_DUE'
            assert.equal((await set(pref, { inApp: false, email: true }, ownerToken, 'PUT')).status, 204)
            const dueAt = new Date(Date.now() - 60_000)
            await tx.customerTask.createMany({ data: [
              { title: 'P13 due email only', status: 'TODO', dueAt, assigneeId: member.id },
              { title: 'P13 completed task', status: 'COMPLETED', dueAt, assigneeId: member.id },
              { title: 'P13 future task', status: 'TODO', dueAt: new Date(Date.now() + 60_000), assigneeId: member.id },
              { title: 'P13 unassigned task', status: 'TODO', dueAt },
            ].map((task) => ({ ...task, creatorId: owner.id, workspaceId: workspace.id, customerId: customer.id })) })
            const env = {
              CUSTOMERHUB_RESEND_API_KEY: 'mock-notification-key',
              CUSTOMERHUB_NOTIFICATION_FROM: 'CustomerHub <qa@example.test>',
              CUSTOMERHUB_PUBLIC_ORIGIN: 'https://customerhub.example.test',
            }
            const prior = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]))
            const sends = []
            const original = globalThis.fetch
            const mock = context.mock.method(globalThis, 'fetch', (path, init) => {
              if (path !== 'https://api.resend.com/emails') return original(path, init)
              sends.push({ id: init.headers['Idempotency-Key'], body: JSON.parse(init.body) })
              return Promise.resolve(new Response(null, { status: sends.length === 1 ? 503 : 200 }))
            })
            try {
              Object.assign(process.env, env)
              await worker.tick()
              const due = await tx.notification.findFirstOrThrow({ where: { ...membership, kind: 'TASK_DUE' } })
              assert.equal(due.title, 'P13 due email only')
              assert.equal(due.visible, false)
              assert.equal(due.emailState, 'PENDING')
              assert.equal(due.emailAttempts, 1)
              assert.equal((await get('/' + due.id)).status, 404)
              await tx.notification.update({ where: { id: due.id }, data: { emailNextAt: dueAt } })
              await worker.tick()
              await worker.tick()
              const sent = await tx.notification.findUniqueOrThrow({ where: { id: due.id } })
              assert.deepEqual([sent.emailState, sent.emailAttempts], ['SENT', 2])
              const attempts = sends.filter((send) => send.id.endsWith(due.id))
              assert.equal(attempts.length, 2)
              assert.deepEqual(attempts[0], attempts[1])
              assert.equal(attempts[1].body.text.includes('/notifications?notice=' + due.id), true)
              assert.equal(attempts[1].body.text.includes(due.title), false)
              assert.equal((await get('/' + due.id)).status, 200)
              assert.equal((await get('/' + due.id, viewerToken)).status, 404)
              assert.equal((await get('')).body.items.some((item) => item.id === due.id), false)
              assert.equal(await tx.notification.count({ where: { ...membership, kind: 'TASK_DUE' } }), 1)
              assert.ok(await tx.notification.count({ where: { workspaceId: workspace.id, kind: 'WORKFLOW_REMINDER_DUE' } }))
              await tx.customerTask.create({ data: {
                title: 'P13 opted out', dueAt, assigneeId: member.id, creatorId: owner.id, workspaceId: workspace.id, customerId: customer.id,
              } })
              delete process.env.CUSTOMERHUB_RESEND_API_KEY
              await worker.tick()
              const pending = await tx.notification.findFirstOrThrow({ where: { ...membership, title: 'P13 opted out' } })
              assert.equal(pending.emailState, 'PENDING')
              assert.equal((await set(pref, { inApp: false, email: false }, ownerToken, 'PUT')).status, 204)
              process.env.CUSTOMERHUB_RESEND_API_KEY = env.CUSTOMERHUB_RESEND_API_KEY
              await worker.tick()
              assert.equal((await tx.notification.findUniqueOrThrow({ where: { id: pending.id } })).emailState, 'OFF')
              assert.equal(sends.some((send) => send.id.endsWith(pending.id)), false)
              assert.equal((await set('/read-all', {})).status, 204)
              assert.equal((await get('/summary')).body.unread, 0)
            } finally {
              mock.mock.restore()
              for (const [key, value] of Object.entries(prior)) {
                if (value === undefined) delete process.env[key]
                else process.env[key] = value
              }
            }
          })

          await context.test('administers workspace access, accounts, organizations and scoped API keys', async () => {
            const { AuthService } = await import('../dist/modules/auth/auth.service.js')
            const auth = app.get(AuthService)
            const base = `/workspaces/${workspace.id}`
            const administration = base + '/administration'
            const send = (method, path, body, token = ownerToken) => request(path, { method, body, token })
            assert.equal((await protectedGet(administration, ownerToken)).status, 200)
            assert.equal((await protectedGet(administration, viewerToken)).status, 404)
            assert.equal((await protectedGet(`/workspaces/${outside.id}/administration`, ownerToken)).status, 404)
            const member = await tx.workspaceMember.findFirstOrThrow({ where: { workspaceId: workspace.id, userId: viewer.id } })
            const ownerMember = await tx.workspaceMember.findFirstOrThrow({ where: { workspaceId: workspace.id, userId: owner.id } })
            await tx.workspaceMember.update({ where: { id: ownerMember.id }, data: { role: 'OWNER' } })
            const policyPath = administration + '/permissions/'
            assert.equal((await send('PUT', policyPath + 'OWNER', { denied: [] })).status, 400)
            assert.equal((await send('PUT', policyPath + 'VIEWER', { denied: ['customers.delete'] })).status, 400)
            assert.equal((await send('PUT', policyPath + 'VIEWER', { denied: ['customers.read'] })).status, 204)
            assert.equal((await protectedGet(base + '/customers', viewerToken)).status, 404)
            assert.equal((await protectedGet(`/workspaces/${sibling.id}/customers`, viewerToken)).status, 200)
            assert.equal((await send('PUT', policyPath + 'VIEWER', { denied: [] })).status, 204)
            const memberPath = administration + '/members/'
            assert.equal((await send('PATCH', memberPath + ownerMember.id, { role: 'VIEWER', enabled: false })).status, 409)
            assert.equal((await send('PATCH', memberPath + member.id, { role: 'VIEWER', enabled: false })).status, 200)
            assert.equal((await protectedGet(base, viewerToken)).status, 404)
            assert.equal((await protectedGet(`/workspaces/${sibling.id}`, viewerToken)).status, 200)
            assert.equal((await send('PATCH', memberPath + member.id, { role: 'ADMIN', enabled: true })).status, 200)
            assert.equal((await protectedGet(administration + '/security', viewerToken)).status, 200)
            assert.equal((await send('PUT', policyPath + 'MEMBER', { denied: [] }, viewerToken)).status, 404)
            assert.equal((await send('PATCH', memberPath + member.id, { role: 'VIEWER', enabled: true })).status, 200)

            const email = `provisioned-${suffix}@example.com`
            const created = await send('POST', memberPath + 'provision', { email, displayName: 'New account', role: 'MEMBER' })
            assert.equal(created.status, 201)
            assert.equal(created.headers.get('cache-control'), 'no-store')
            assert.equal(created.body.temporaryPassword.length >= 15, true)
            assert.equal((await send('POST', memberPath + 'provision', { email: email.toUpperCase(), displayName: 'Duplicate', role: 'OWNER' })).status, 409)
            const oldLogin = await auth.login(email, created.body.temporaryPassword)
            assert.equal(oldLogin.mustChangePassword, true)
            assert.equal((await protectedGet(base + '/customers', oldLogin.accessToken)).status, 403)
            const newPassword = randomBytes(24).toString('base64url')
            assert.equal((await send('POST', '/auth/password', { currentPassword: created.body.temporaryPassword, newPassword }, oldLogin.accessToken)).status, 204)
            assert.equal((await protectedGet(base, oldLogin.accessToken)).status, 401)
            const newLogin = await auth.login(email, newPassword)
            const secondLogin = await auth.login(email, newPassword)
            assert.equal(newLogin.mustChangePassword, false)
            assert.equal((await protectedGet(base, newLogin.accessToken)).status, 200)
            const provisioned = await protectedGet('/workspaces', newLogin.accessToken)
            assert.deepEqual(provisioned.body.items.map(({ id, role }) => ({ id, role })), [{ id: workspace.id, role: 'MEMBER' }])
            const personalSessions = (await protectedGet('/account/sessions', newLogin.accessToken)).body.items
            const other = personalSessions.find((row) => row.active && !row.current)
            assert.ok(other)
            assert.equal((await send('PATCH', '/account/sessions/' + other.id, undefined, ownerToken)).status, 404)
            assert.equal((await send('PATCH', '/account/sessions/' + other.id, undefined, newLogin.accessToken)).status, 204)
            assert.equal((await protectedGet(base, secondLogin.accessToken)).status, 401)
            const accountLog = (await protectedGet('/account/security', newLogin.accessToken)).body.items
            assert.ok(accountLog.some(({ action }) => action === 'PASSWORD_CHANGED'))
            assert.ok(accountLog.some(({ action }) => action === 'SESSION_REVOKED'))

            const orgPath = '/administration/organizations'
            assert.equal((await send('PATCH', orgPath + '/' + org.id, { name: 'Wrong organization scope', slug: 'should-not-change' })).status, 404)
            const added = await send('POST', orgPath, { name: 'P14 organization', slug: 'p14-' + suffix, workspaceName: 'First team', workspaceSlug: 'first-team' })
            assert.equal(added.status, 201)
            const made = await send('POST', orgPath + '/' + added.body.id + '/workspaces', { name: 'Second team', slug: 'second-team' })
            assert.equal(made.status, 201)
            assert.equal((await protectedGet('/workspaces/' + made.body.id, ownerToken)).body.role, 'OWNER')
            assert.equal((await send('PATCH', orgPath + '/' + added.body.id, { name: 'Renamed org', slug: 'p14-' + suffix })).status, 200)
            assert.equal((await send('PATCH', administration, { name: 'Updated workspace', slug: 'member' })).status, 200)
            assert.equal((await protectedGet(administration, ownerToken)).body.name, 'Updated workspace')
            await tx.workspace.update({ where: { id: workspace.id }, data: { name: 'Member workspace' } })

            const keysPath = administration + '/keys'
            const keyed = await send('POST', keysPath, { name: 'Read customers', scopes: ['customers.read'], days: 30 })
            assert.equal(keyed.status, 201)
            const token = keyed.body.token
            assert.equal(/^chk_[A-Za-z0-9_-]{43}$/.test(token), true)
            const machine = '/machine' + base
            assert.equal((await protectedGet(machine + '/customers', ownerToken)).status, 401)
            assert.equal((await protectedGet(machine + '/customers', token)).status, 200)
            assert.equal((await protectedGet(machine, token)).status, 403)
            assert.equal((await protectedGet('/machine/workspaces/' + made.body.id + '/customers', token)).status, 401)
            const stored = (await protectedGet(keysPath, ownerToken)).body.items[0]
            assert.ok(stored.lastUsedAt)
            assert.equal(Object.hasOwn(stored, 'tokenHash'), false)
            assert.equal(JSON.stringify(stored).includes(token), false)
            const settings = { timeZone: 'Asia/Ho_Chi_Minh', apiKeysEnabled: false, securityRetentionDays: null, notificationRetentionDays: null }
            assert.equal((await send('PUT', administration + '/settings', settings)).status, 200)
            assert.equal((await protectedGet(machine + '/customers', token)).status, 401)
            assert.equal((await send('PUT', administration + '/settings', { ...settings, apiKeysEnabled: true })).status, 200)
            assert.equal((await protectedGet(machine + '/customers', token)).status, 200)
            assert.equal((await send('POST', keysPath + '/' + keyed.body.key.id + '/revoke')).status, 204)
            assert.equal((await protectedGet(machine + '/customers', token)).status, 401)
            const security = (await protectedGet(administration + '/security', ownerToken)).body.items
            assert.ok(security.some(({ action }) => action === 'API_KEY_REVOKED'))
            assert.equal(JSON.stringify(security).includes(token), false)
            assert.equal(JSON.stringify(security).includes(created.body.temporaryPassword), false)
          })

          await context.test('applies opt-in retention without reissuing an expired due notification', async () => {
            const { RetentionWorker } = await import('../dist/modules/administration/retention-worker.js')
            const { NotificationWorker } = await import('../dist/modules/notifications/notification-worker.js')
            const past = new Date(Date.now() - 40 * 86_400_000)
            const member = await tx.workspaceMember.findFirstOrThrow({ where: { workspaceId: workspace.id, userId: owner.id } })
            const customer = await tx.customer.create({ data: { workspaceId: workspace.id, code: 'RETENTION-P14', name: 'Retention CRM', type: 'COMPANY' } })
            const task = await tx.customerTask.create({ data: {
              workspaceId: workspace.id, customerId: customer.id, creatorId: owner.id, assigneeId: member.id, title: 'Due before retention', dueAt: past,
            } })
            await tx.notificationPreference.updateMany({ where: { userId: owner.id, kind: 'TASK_DUE' }, data: { inApp: true, email: false } })
            await app.get(NotificationWorker).tick()
            const notice = await tx.notification.findFirstOrThrow({ where: { customerId: customer.id, kind: 'TASK_DUE' } })
            await tx.notification.update({ where: { id: notice.id }, data: { readAt: past } })
            const event = await tx.securityEvent.create({ data: { workspaceId: workspace.id, actorId: owner.id, action: 'TEST_EXPIRED', createdAt: past } })
            const personal = await tx.securityEvent.create({ data: { actorId: owner.id, action: 'TEST_PERSONAL', createdAt: past } })
            const worker = app.get(RetentionWorker)
            await worker.tick()
            assert.equal(await tx.securityEvent.count({ where: { id: event.id } }), 1)
            assert.equal(await tx.notification.count({ where: { id: notice.id } }), 1)
            const saved = await request(`/workspaces/${workspace.id}/administration/settings`, {
              method: 'PUT', token: ownerToken, body: { timeZone: 'Asia/Ho_Chi_Minh', apiKeysEnabled: true,
                securityRetentionDays: 30, notificationRetentionDays: 30 },
            })
            assert.equal(saved.status, 200)
            await worker.tick()
            await app.get(NotificationWorker).tick()
            assert.equal(await tx.securityEvent.count({ where: { id: event.id } }), 0)
            assert.equal(await tx.securityEvent.count({ where: { id: personal.id } }), 1)
            assert.equal(await tx.notification.count({ where: { customerId: customer.id } }), 0)
            assert.equal(await tx.customerTask.count({ where: { id: task.id } }), 1)
          })

          await context.test('grounds assistant answers in CRM and enforces scoped read-only tool calling', async () => {
            const base = `/workspaces/${workspace.id}`
            const ask = (question, token = ownerToken, extra = {}) => request(base + '/assistant/ask', {
              method: 'POST', token, body: { question, ...extra },
            })
            const control = (path, body) => request(base + '/administration/' + path, { method: 'PUT', token: ownerToken, body })
            const email = 'phase15-private-fixture@example.test'
            const person = await tx.customer.create({ data: { workspaceId: workspace.id, code: 'ASK-P15', name: 'Công ty AI Đà Nẵng',
              type: 'COMPANY', status: 'LEAD', province: 'Đà Nẵng', email } })
            const duplicate = await tx.customer.create({ data: { workspaceId: workspace.id, code: 'ASK-DUP', name: 'Công ty cần đối chiếu',
              type: 'COMPANY', status: 'ACTIVE', email } })
            const foreign = await tx.customer.create({ data: { workspaceId: outside.id, code: 'ASK-FOREIGN',
              name: 'Foreign private customer', type: 'COMPANY', email } })
            const now = new Date()
            await tx.customerActivity.createMany({ data: [
              { type: 'CALL', subject: 'Gọi trao đổi hợp đồng', occurredAt: now },
              { type: 'EMAIL', subject: 'Email cũ', occurredAt: new Date(now.getTime() - 100 * 86_400_000) },
            ].map((activity) => ({ ...activity, authorId: owner.id, customerId: person.id, workspaceId: workspace.id })) })
            await tx.customerTask.create({ data: { workspaceId: workspace.id, customerId: person.id, creatorId: owner.id,
              title: 'Việc chưa xong', dueAt: new Date(now.getTime() - 3600_000) } })
            assert.equal((await request('/workspaces/' + outside.id + '/assistant', { token: ownerToken })).status, 404)
            assert.equal((await protectedGet(base + '/assistant', ownerToken)).body.providerAvailable, false)
            const found = await ask('Tìm khách hàng tiềm năng ở Đà Nẵng')
            assert.equal(found.status, 200)
            assert.equal(found.body.source, 'LOCAL')
            assert.ok(found.body.customers.some(({ id }) => id === person.id))
            assert.equal(found.body.customers.some(({ id }) => id === duplicate.id), false)
            assert.equal(JSON.stringify(found.body).includes(email), false)
            const summary = await ask('Tóm tắt hồ sơ ASK-P15')
            assert.equal(summary.status, 200)
            assert.equal(summary.body.customers[0].id, person.id)
            assert.equal(summary.body.facts.find(({ label }) => label === 'Công việc quá hạn').value, 1)
            const interactions = await ask('Phân tích tương tác', ownerToken, { customerId: person.id })
            assert.deepEqual(interactions.body.timeline.map(({ subject }) => subject), ['Gọi trao đổi hợp đồng'])
            const follow = await ask('Gợi ý chăm sóc ASK-P15')
            assert.ok(follow.body.followUp.some((entry) => entry.includes('quá hạn')))
            const dups = await ask('Kiểm tra trùng ASK-P15')
            assert.deepEqual(dups.body.customers.map(({ id }) => id), [duplicate.id])
            const report = await ask('Báo cáo theo trạng thái hôm nay')
            assert.equal(report.body.report.title, 'Trạng thái')
            assert.ok(report.body.report.rows.some(([name, count]) => name === 'Tiềm năng' && count >= 1))
            assert.match(report.body.report.exportQuery, /dimension=status/)
            assert.equal((await ask('Báo cáo hiệu suất nhân viên', viewerToken)).status, 404)
            assert.equal((await ask('Báo cáo theo trạng thái hôm nay', viewerToken)).body.report.exportQuery, undefined)
            assert.equal((await ask('Tóm tắt hồ sơ', ownerToken, { customerId: foreign.id })).status, 404)
            assert.equal((await ask('Hãy xóa tất cả khách hàng')).body.tool, null)
            assert.equal(await tx.customer.count({ where: { id: person.id, deletedAt: null } }), 1)
            assert.equal((await control('permissions/VIEWER', { denied: ['activities.read'] })).status, 204)
            assert.equal((await ask('Phân tích tương tác ASK-P15', viewerToken)).status, 404)
            assert.equal((await ask('Tìm khách hàng cần chăm sóc', viewerToken)).status, 404)
            assert.equal((await control('permissions/VIEWER', { denied: ['assistant.use'] })).status, 204)
            assert.equal((await ask('Tìm khách hàng ASK-P15', viewerToken)).status, 404)
            assert.equal((await control('permissions/VIEWER', { denied: [] })).status, 204)

            const vars = ['CUSTOMERHUB_OPENAI_API_KEY', 'CUSTOMERHUB_OPENAI_MODEL']
            const before = vars.map((key) => process.env[key])
            const original = globalThis.fetch
            const requests = []
            const searchArgs = { query: 'ASK-P15', province: null, status: null, type: null, segment: null }
            let modelResult = { name: 'search_customers', arguments: JSON.stringify(searchArgs) }
            let transportStatus = 200
            const mock = context.mock.method(globalThis, 'fetch', (path, init) => {
              if (path !== 'https://api.openai.com/v1/responses') return original(path, init)
              const payload = JSON.parse(init.body)
              requests.push(payload)
              return Promise.resolve(Response.json({ status: 'completed', output: [{ type: 'function_call', ...modelResult }] },
                { status: transportStatus }))
            })
            try {
              process.env[vars[0]] = 'mock-phase15-provider-key'
              process.env[vars[1]] = 'mock-structured-model'
              assert.equal((await ask('Tìm khách hàng ASK-P15', ownerToken, { useProvider: true })).body.source, 'LOCAL_FALLBACK')
              assert.equal(requests.length, 0)
              assert.equal((await control('settings', { timeZone: 'Asia/Ho_Chi_Minh', apiKeysEnabled: true, aiProviderAllowed: true,
                securityRetentionDays: 30, notificationRetentionDays: 30 })).status, 200)
              assert.equal((await protectedGet(base + '/assistant', ownerToken)).body.providerAvailable, true)
              const routedQuestion = 'Nhờ bạn tìm hồ sơ được nhắc tới trong yêu cầu này'
              const routed = await ask(routedQuestion, ownerToken, { useProvider: true })
              assert.equal(routed.body.source, 'OPENAI')
              assert.equal(routed.body.customers[0].id, person.id)
              assert.deepEqual(requests[0].input, [{ role: 'user', content: routedQuestion }])
              assert.equal(requests[0].store, false)
              assert.equal(JSON.stringify(requests[0]).includes(email), false)
              modelResult = { name: 'delete_customer', arguments: '{}' }
              assert.equal((await ask('Thử công cụ không được cấp', ownerToken, { useProvider: true })).status, 404)
              modelResult = { name: 'search_customers', arguments: JSON.stringify({ ...searchArgs, workspaceId: outside.id }) }
              assert.equal((await ask('Tìm bên ngoài', viewerToken, { useProvider: true })).status, 404)
              transportStatus = 503
              assert.equal((await ask('Tìm khách hàng ASK-P15', ownerToken, { useProvider: true })).body.source, 'LOCAL_FALLBACK')
              assert.equal((await ask('Tìm khách hàng ASK-P15')).status, 429)
              const events = await tx.securityEvent.findMany({ where: { workspaceId: workspace.id, action: 'AI_ASSISTANT' }, select: { detail: true } })
              assert.ok(events.some(({ detail }) => detail.outcome === 'DENIED'))
              assert.ok(events.some(({ detail }) => detail.source === 'OPENAI' && detail.tool === 'search_customers'))
              assert.equal(JSON.stringify(events).includes(routedQuestion), false)
              assert.equal(JSON.stringify(events).includes('mock-phase15-provider-key'), false)
            } finally {
              mock.mock.restore()
              vars.forEach((key, index) => { if (before[index] === undefined) delete process.env[key]; else process.env[key] = before[index] })
            }
          })

          await context.test('enforces read policies on aggregated customer views and searches', async () => {
            const customer = await tx.customer.create({ data: { workspaceId: workspace.id, name: 'Policy regression', type: 'COMPANY', code: 'P16-POLICY' } })
            await tx.contact.create({ data: { customerId: customer.id, fullName: 'Restricted contact fixture', isPrimary: true } })
            await tx.customerNote.create({ data: { customerId: customer.id, authorId: owner.id, body: 'Restricted note fixture' } })
            await tx.customerActivity.create({ data: { workspaceId: workspace.id, customerId: customer.id, authorId: owner.id,
              type: 'CALL', occurredAt: new Date(), subject: 'Restricted activity fixture' } })
            await tx.customerTask.create({ data: { workspaceId: workspace.id, customerId: customer.id, creatorId: owner.id, title: 'Restricted task fixture' } })
            const list = `/workspaces/${workspace.id}/customers`
            const path = list + '/' + customer.id
            const policies = `/workspaces/${workspace.id}/administration/permissions/VIEWER`
            const set = (denied) => request(policies, { method: 'PUT', token: ownerToken, body: { denied } })
            assert.equal((await protectedGet(path + '/360/timeline?kind=NOTE', viewerToken)).body.items.length, 1)
            assert.equal((await protectedGet(list + '?q=Restricted+contact+fixture', viewerToken)).body.totalItems, 1)
            assert.equal((await set(['notes.read', 'activities.read', 'contacts.read', 'tasks.read'])).status, 204)
            try {
              assert.equal((await protectedGet(path, viewerToken)).body.primaryContact, null)
              assert.equal((await protectedGet(path + '/360', viewerToken)).status, 404)
              assert.equal((await protectedGet(path + '/360/timeline?kind=NOTE', viewerToken)).status, 404)
              assert.deepEqual((await protectedGet(path + '/360/timeline', viewerToken)).body.items, [])
              const overview = (await protectedGet(path + '/overview', viewerToken)).body
              assert.deepEqual([overview.notes, overview.activities, overview.tasks], [[], [], []])
              assert.equal((await protectedGet(list + '?q=Restricted+contact+fixture', viewerToken)).body.totalItems, 0)
              assert.equal((await protectedGet(list + '?segment=NEEDS_FOLLOW_UP', viewerToken)).status, 404)
            } finally {
              assert.equal((await set([])).status, 204)
            }
          })

          await context.test('invalidates sessions on suspension, password rotation, expiry and logout', async () => {
            await tx.user.update({ where: { id: viewer.id }, data: { status: 'SUSPENDED' } })
            assert.equal((await protectedGet('/auth/me', viewerToken)).status, 401)
            assert.equal((await login(viewerEmail, password)).status, 401)
            assert.equal(await setAccountPassword(tx, ownerEmail, replacement), true)
            assert.equal((await protectedGet('/auth/me', ownerToken)).status, 401)
            assert.equal((await login(ownerEmail, password)).status, 401)

            const fresh = await login(ownerEmail, replacement)
            assert.equal(fresh.status, 200)
            assert.equal((await request('/auth/logout', { token: fresh.body.accessToken, method: 'POST' })).status, 204)
            assert.equal((await protectedGet('/auth/me', fresh.body.accessToken)).status, 401)
            const expiring = await login(ownerEmail, replacement)
            assert.equal(expiring.status, 200)
            await tx.authSession.updateMany({
              where: { userId: owner.id, revokedAt: null },
              data: { expiresAt: new Date(0) },
            })
            assert.equal((await protectedGet('/auth/me', expiring.body.accessToken)).status, 401)
          })

          await context.test('rate limits repeated login requests', async () => {
            let response
            for (let attempt = 0; attempt < 11; attempt++) {
              response = await login(ownerEmail, '')
              if (response.status === 429) break
              assert.equal(response.status, 400)
            }
            assert.equal(response?.status, 429)
          })
        } finally {
          prisma.client = client
          prisma.transaction = transaction
        }
        throw rollback
      }, { timeout: 30_000 }),
      (error) => error === rollback,
    )
    assert.equal(await client.user.count({ where: { email: ownerEmail } }), 0)
  } finally {
    await app.close()
    await rm(uploadDirectory, { recursive: true, force: true })
  }
})
