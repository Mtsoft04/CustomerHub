import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common'
import { PrismaService } from '../../database/prisma.service.js'

@Injectable()
export class RetentionWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer?: ReturnType<typeof setInterval>
  private readonly logger = new Logger(RetentionWorker.name)
  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return
    this.timer = setInterval(() => void this.tick().catch(() => this.logger.error('Retention processing failed')), 3_600_000)
    this.timer.unref()
  }

  onApplicationShutdown() { clearInterval(this.timer) }

  async tick() {
    const now = new Date()
    await this.prisma.client.$executeRaw`
      DELETE FROM security_events WHERE id IN (
        SELECT event.id FROM security_events event
        JOIN workspace_admin_settings settings ON settings.workspace_id = event.workspace_id
        WHERE event.created_at < ${now}::timestamptz - settings.security_retention_days * interval '1 day'
        ORDER BY event.created_at, event.id LIMIT 500
      )
    `
    // Keep the event identity of expired due reminders so they are never reissued.
    await this.prisma.client.$executeRaw`
      WITH expired AS (
        DELETE FROM notifications WHERE id IN (
          SELECT notice.id FROM notifications notice
          JOIN workspace_admin_settings settings ON settings.workspace_id = notice.workspace_id
          WHERE notice.read_at < ${now}::timestamptz - settings.notification_retention_days * interval '1 day'
            AND notice.email_state <> 'PENDING'
          ORDER BY notice.read_at, notice.id LIMIT 500
        )
        RETURNING membership_id, event_key, kind
      )
      INSERT INTO notification_delivery_receipts (membership_id, event_key)
      SELECT membership_id, event_key FROM expired WHERE kind <> 'CUSTOMER_ASSIGNED'
      ON CONFLICT DO NOTHING
    `
  }
}
