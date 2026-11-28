import { Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { NotificationKind } from '../../generated/prisma/enums.js'
import { emailEnabled } from './notification-worker.js'

const pageSize = 25

function recipientScope(userId: string) {
  return { membership: { userId, disabledAt: null, user: { status: 'ACTIVE' as const } } }
}

const noticeSelect = {
  id: true, title: true, kind: true, createdAt: true, readAt: true, workspaceId: true,
  membership: { select: { workspace: { select: { name: true } } } },
  customer: { select: { id: true, deletedAt: true, mergedIntoId: true } },
} satisfies Prisma.NotificationSelect

function present({ membership, customer, ...row }: Prisma.NotificationGetPayload<{ select: typeof noticeSelect }>) {
  return { ...row, workspaceName: membership.workspace.name,
    customerId: customer.mergedIntoId ?? (customer.deletedAt ? null : customer.id) }
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, after?: string, filter?: 'ALL' | 'UNREAD') {
    const scope = { ...recipientScope(userId), visible: true }
    const anchor = after ? await this.prisma.client.notification.findFirst({
      where: { ...scope, id: after }, select: { id: true, createdAt: true },
    }) : null
    if (after && !anchor) throw new NotFoundException()
    const rows = await this.prisma.client.notification.findMany({
      where: { ...scope, readAt: filter === 'UNREAD' ? null : undefined,
        ...(anchor ? { OR: [{ createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } }] } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: pageSize + 1,
      select: noticeSelect,
    })
    return {
      items: rows.slice(0, pageSize).map(present),
      nextCursor: rows.length > pageSize ? rows[pageSize - 1].id : null,
    }
  }

  async summary(userId: string) {
    const where = { ...recipientScope(userId), visible: true }
    const unread = await this.prisma.client.notification.count({ where: { ...where, readAt: null } })
    const version = await this.prisma.client.notification.aggregate({ where, _max: { createdAt: true, readAt: true } })
    return { unread, version: version._max }
  }

  async read(userId: string, id?: string) {
    const where = { ...recipientScope(userId), visible: id ? undefined : true, id,
      ...(id ? { OR: [{ visible: true }, { emailState: 'SENT' as const }] } : {}) }
    const updated = await this.prisma.client.notification.updateMany({
      where: { ...where, readAt: null }, data: { readAt: new Date() },
    })
    if (id && !updated.count && !await this.prisma.client.notification.count({ where })) throw new NotFoundException()
  }

  async detail(userId: string, id: string) {
    const notice = await this.prisma.client.notification.findFirst({
      where: { ...recipientScope(userId), id, OR: [{ visible: true }, { emailState: 'SENT' }] }, select: noticeSelect,
    })
    if (!notice) throw new NotFoundException()
    return present(notice)
  }

  async preferences(userId: string) {
    const saved = await this.prisma.client.notificationPreference.findMany({
      where: { userId }, select: { kind: true, email: true, inApp: true },
    })
    return { emailAvailable: emailEnabled(),
      items: Object.values(NotificationKind).map((kind) => saved.find((item) => item.kind === kind) ?? { kind, email: false, inApp: true }),
    }
  }

  async savePreference(userId: string, kind: NotificationKind, values: { email: boolean; inApp: boolean }) {
    await this.prisma.transaction(async (tx) => {
      await tx.notificationPreference.upsert({
        where: { userId_kind: { userId, kind } }, create: { ...values, userId, kind }, update: values,
      })
      if (!values.email) await tx.notification.updateMany({
        where: { ...recipientScope(userId), kind, emailState: 'PENDING' }, data: { emailState: 'OFF' },
      })
    })
  }
}
