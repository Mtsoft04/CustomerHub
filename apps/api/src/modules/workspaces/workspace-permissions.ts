import { WorkspaceRole } from '../../generated/prisma/enums.js'

const readPermissions = [
  'customers.read', 'contacts.read', 'activities.read', 'notes.read', 'tasks.read', 'attachments.read', 'analytics.read', 'sales.read', 'workflows.reminders_read', 'assistant.use',
] as const

const memberPermissions = [
  'customers.create', 'customers.update', 'customers.relationships_write', 'contacts.create', 'contacts.update', 'activities.create',
  'activities.update', 'notes.create', 'notes.update', 'tasks.create', 'tasks.update', 'attachments.upload', 'sales.write', 'workflows.reminders_complete',
] as const

const adminPermissions = [
  'customers.delete', 'customers.restore', 'customers.bulk_update', 'customers.assign',
  'customers.import', 'customers.export', 'customers.merge', 'customers.manage_classification',
  'customers.manage_custom_fields', 'contacts.delete', 'contacts.restore', 'activities.delete',
  'notes.delete', 'tasks.delete', 'attachments.delete', 'audit_logs.read', 'analytics.staff', 'analytics.export', 'customers.360_transactions', 'integrations.manage', 'sales.stages', 'workflows.manage',
] as const

export type WorkspacePermission =
  (typeof readPermissions | typeof memberPermissions | typeof adminPermissions)[number] | 'administration.read' | 'administration.manage'

export const editablePermissions = [...readPermissions, ...memberPermissions, ...adminPermissions]

export function permits(role: WorkspaceRole, permission: WorkspacePermission): boolean {
  if (!Object.values(WorkspaceRole).includes(role)) return false
  if (permission === 'administration.manage') return role === WorkspaceRole.OWNER
  if (permission === 'administration.read') return role === WorkspaceRole.ADMIN || role === WorkspaceRole.OWNER
  if ((readPermissions as readonly string[]).includes(permission)) return true
  if (role === WorkspaceRole.VIEWER) return false
  if ((memberPermissions as readonly string[]).includes(permission)) {
    return role === WorkspaceRole.MEMBER || role === WorkspaceRole.ADMIN || role === WorkspaceRole.OWNER
  }
  return (role === WorkspaceRole.ADMIN || role === WorkspaceRole.OWNER)
    && (adminPermissions as readonly string[]).includes(permission)
}

export function allows(role: WorkspaceRole, permission: WorkspacePermission, denied: string[] = []) {
  return permits(role, permission) && (role === WorkspaceRole.OWNER || !denied.includes(permission))
}
