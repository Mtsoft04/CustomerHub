import type { Prisma } from '../../generated/prisma/client.js'

export async function notifyAssignment(tx: Prisma.TransactionClient, input: {
  workspaceId: string
  customerId: string
  membershipId: string
  version: number
  title: string
}) {
  const recipient = await tx.workspaceMember.findUnique({
    where: { id: input.membershipId, workspaceId: input.workspaceId, disabledAt: null, user: { status: 'ACTIVE' } },
    select: { user: { select: { notificationPreferences: {
      where: { kind: 'CUSTOMER_ASSIGNED' }, select: { inApp: true, email: true },
    } } } },
  })
  if (!recipient) return
  const [preference] = recipient.user.notificationPreferences
  if (preference && !preference.inApp && !preference.email) return
  await tx.notification.createMany({ skipDuplicates: true, data: {
    workspaceId: input.workspaceId, membershipId: input.membershipId, customerId: input.customerId,
    kind: 'CUSTOMER_ASSIGNED', eventKey: `assignment:${input.customerId}:${input.version}`,
    title: [...input.title].slice(0, 180).join(''), visible: preference?.inApp ?? true,
    emailState: preference?.email ? 'PENDING' : 'OFF',
  } })
}
