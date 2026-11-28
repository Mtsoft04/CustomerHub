import type { Meta, StoryObj } from '@storybook/react-vite'
import { AuditEntry } from './CustomerAudit'

const meta = { title: 'Customers/Audit entry', component: AuditEntry } satisfies Meta<typeof AuditEntry>
export default meta
type Story = StoryObj<typeof meta>

export const FictionalStatusChange: Story = {
  args: {
    event: {
      id: 'fictional-audit-entry', action: 'STATUS_CHANGE', entityType: 'customer',
      actor: { displayName: 'Người dùng minh họa' }, createdAt: '2026-01-01T00:00:00.000Z',
      before: { status: 'LEAD', email: '[REDACTED]' }, after: { status: 'ACTIVE', email: '[REDACTED]' },
      changedFields: ['status', 'email'],
    },
  },
}
