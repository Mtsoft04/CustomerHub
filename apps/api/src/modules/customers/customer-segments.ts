import type { Prisma } from '../../generated/prisma/client.js'

export const customerSegments = ['NEW', 'ENGAGED', 'NEEDS_FOLLOW_UP', 'UNASSIGNED'] as const
export type CustomerSegment = typeof customerSegments[number]

export function daysAgo(date: Date, days: number) {
  return new Date(date.getTime() - days * 86_400_000)
}

export function openTasks() {
  return { deletedAt: null, status: { in: ['TODO', 'IN_PROGRESS'] } } satisfies Prisma.CustomerTaskWhereInput
}

export function segmentConditions(now: Date): Record<CustomerSegment, Prisma.CustomerWhereInput> {
  const from = daysAgo(now, 30)
  const recent = { deletedAt: null, occurredAt: { gte: from, lte: now } }
  return {
    NEW: { createdAt: { gte: from, lte: now } },
    ENGAGED: { activities: { some: recent } },
    NEEDS_FOLLOW_UP: {
      OR: [
        { tasks: { some: { ...openTasks(), dueAt: { lt: now } } } },
        { createdAt: { lt: from }, activities: { none: recent } },
      ],
    },
    UNASSIGNED: { ownerMembershipId: null },
  }
}
