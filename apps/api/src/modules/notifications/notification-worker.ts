import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'

const dueTasks = Prisma.sql`
  SELECT task.workspace_id, task.customer_id, task.assignee_id AS membership_id, task.title,
         task.due_at, task.id, 'TASK_DUE'::notification_kind AS kind,
         'task:' || task.id || ':' || extract(epoch FROM task.due_at) AS event_key
  FROM customer_tasks task
  JOIN customers c ON (c.id, c.workspace_id) = (task.customer_id, task.workspace_id)
  WHERE task.status IN ('TODO', 'IN_PROGRESS') AND task.deleted_at IS NULL
    AND c.deleted_at IS NULL AND c.merged_into_id IS NULL
`

const dueReminders = Prisma.sql`
  SELECT reminder.workspace_id, reminder.customer_id, coalesce(owner.id, actor.id) AS membership_id,
         reminder.title, reminder.due_at, reminder.id, 'WORKFLOW_REMINDER_DUE'::notification_kind AS kind,
         'reminder:' || reminder.id AS event_key
  FROM workflow_reminders reminder
  JOIN customers c ON (c.id, c.workspace_id) = (reminder.customer_id, reminder.workspace_id)
  JOIN workflow_runs run ON (run.id, run.workspace_id) = (reminder.run_id, reminder.workspace_id)
  LEFT JOIN workspace_members owner ON (owner.id, owner.workspace_id) = (c.owner_membership_id, c.workspace_id)
    AND owner.disabled_at IS NULL
    AND EXISTS (SELECT 1 FROM users WHERE id = owner.user_id AND status = 'ACTIVE' AND NOT must_change_password)
  LEFT JOIN workspace_members actor ON (actor.user_id, actor.workspace_id) = (run.actor_id, reminder.workspace_id)
  WHERE reminder.completed_at IS NULL
    AND c.deleted_at IS NULL AND c.merged_into_id IS NULL
`

function mailSettings() {
  const key = process.env.CUSTOMERHUB_RESEND_API_KEY?.trim()
  const from = process.env.CUSTOMERHUB_NOTIFICATION_FROM?.trim()
  const origin = process.env.CUSTOMERHUB_PUBLIC_ORIGIN?.trim()
  const url = origin ? URL.parse(origin) : null
  return key && from && url && url.protocol === 'https:' && url.origin === origin ? { key, from, origin } : null
}

export function emailEnabled() { return mailSettings() !== null }

@Injectable()
export class NotificationWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer?: ReturnType<typeof setInterval>
  private running = false
  private readonly logger = new Logger(NotificationWorker.name)
  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return
    const run = () => void this.tick().catch(() => this.logger.error('Notification processing failed'))
    this.timer = setInterval(run, 15_000)
    this.timer.unref()
    run()
  }

  onApplicationShutdown() { clearInterval(this.timer) }

  async tick() {
    if (this.running) return
    this.running = true
    try {
      const now = new Date()
      for (const source of [dueTasks, dueReminders]) {
        await this.prisma.client.$executeRaw`
          INSERT INTO notifications (workspace_id, customer_id, membership_id, title, kind, event_key, visible, email_state)
          SELECT due.workspace_id, due.customer_id, due.membership_id, due.title, due.kind, due.event_key,
                 coalesce(preference.in_app, true),
                 CASE WHEN preference.email THEN 'PENDING' ELSE 'OFF' END::notification_email_state
          FROM (${source}) due
          JOIN workspace_members member ON (member.id, member.workspace_id) = (due.membership_id, due.workspace_id)
          JOIN users ON users.id = member.user_id AND users.status = 'ACTIVE' AND member.disabled_at IS NULL AND NOT users.must_change_password
          LEFT JOIN notification_preferences preference ON (preference.user_id, preference.kind) = (users.id, due.kind)
          WHERE due.due_at <= ${now} AND NOT EXISTS (
            SELECT 1 FROM notifications prior WHERE prior.membership_id = due.membership_id AND prior.event_key = due.event_key
          ) AND NOT EXISTS (
            SELECT 1 FROM notification_delivery_receipts prior WHERE prior.membership_id = due.membership_id AND prior.event_key = due.event_key
          )
          ORDER BY due.due_at, due.id
          LIMIT 100
          ON CONFLICT (membership_id, event_key) DO NOTHING
        `
      }
      await this.deliverEmail()
    } finally {
      this.running = false
    }
  }

  private async deliverEmail() {
    const config = mailSettings()
    if (!config) return
    // Stop within the provider's 24-hour idempotency window, even after downtime.
    const cutoff = new Date(Date.now() - 12 * 3600_000)
    const queue = this.prisma.client.notification
    await queue.updateMany({
      where: { emailState: 'PENDING', createdAt: { lt: cutoff } }, data: { emailState: 'FAILED' },
    })
    const due = await queue.findMany({
      where: { emailState: 'PENDING', emailNextAt: { lte: new Date() } },
      select: { id: true, kind: true, emailAttempts: true, membership: { select: { disabledAt: true, user: { select: {
        status: true, mustChangePassword: true, email: true, notificationPreferences: { select: { kind: true, email: true } },
      } } } } },
      take: 10, orderBy: [{ emailNextAt: 'asc' }, { id: 'asc' }],
    })
    for (const row of due) {
      const where = { id: row.id, emailState: 'PENDING' as const, emailAttempts: row.emailAttempts }
      const pass = row.membership.user
      if (row.membership.disabledAt || pass.mustChangePassword || pass.status !== 'ACTIVE' || !pass.notificationPreferences.some(({ kind, email }) => kind === row.kind && email)) {
        await queue.updateMany({ where, data: { emailState: 'OFF' } })
        continue
      }
      if (row.emailAttempts >= 3) {
        await queue.updateMany({ where, data: { emailState: 'FAILED' } })
        continue
      }
      const attempts = row.emailAttempts + 1
      const claim = await queue.updateMany({ where, data: {
        emailAttempts: attempts, emailNextAt: new Date(Date.now() + 60_000 * attempts),
      } })
      if (!claim.count) continue
      let emailState: 'SENT' | 'FAILED' | 'PENDING' = attempts >= 3 ? 'FAILED' : 'PENDING'
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5_000),
          headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json',
            'Idempotency-Key': `customerhub-notification/${row.id}` },
          body: JSON.stringify({ from: config.from, to: [pass.email], subject: 'Thông báo CustomerHub',
            text: `Bạn có thông báo mới trong CustomerHub.\n\n${config.origin}/notifications?notice=${row.id}` }),
        })
        await response.body?.cancel()
        if (response.ok) emailState = 'SENT'
        else if (response.status < 500 && ![408, 409, 429].includes(response.status)) emailState = 'FAILED'
      } catch {
        // The lease permits a retry with the same provider key after a timeout.
      }
      await queue.updateMany({ where: { ...where, emailAttempts: attempts }, data: { emailState } })
    }
  }
}
