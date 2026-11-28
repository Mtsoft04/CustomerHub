import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ArchiveDialog, RecordEditor } from '../customers/CustomerDialogs'
import { SectionHeading } from '../workspaces/PortalUi'
import { PasswordFields } from '../session/PasswordSetup'
import type { SessionRequest } from '../session/api'
import { AdminList, SecurityEvents } from './AdminUi'
import '../customers/customers.css'
import './administration.css'

type SessionRow = { id: string; createdAt: string; expiresAt: string; revokedAt: string | null; active: boolean; current: boolean }
const format = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

export function AccountRoute({ request, changePassword, onSessionEnd }: {
  request: SessionRequest; changePassword: (currentPassword: string, newPassword: string) => Promise<void>; onSessionEnd: (notice: string) => void
}) {
  const [security, setSecurity] = useState(false)
  const [changing, setChanging] = useState(false)
  const [revoking, setRevoking] = useState<SessionRow>()
  const cache = useQueryClient()
  const path = '/account/sessions'
  return <div className="admin-page">
    <SectionHeading title="Tài khoản và bảo mật" />
    <div className="admin-actions" aria-label="Khu vực tài khoản">
      <Button variant={security ? 'outline' : 'default'} aria-pressed={!security} onClick={() => setSecurity(false)}>Phiên đăng nhập</Button>
      <Button variant={security ? 'default' : 'outline'} aria-pressed={security} onClick={() => setSecurity(true)}>Nhật ký tài khoản</Button>
      <Button variant="outline" onClick={() => setChanging(true)}>Đổi mật khẩu</Button>
    </div>
    <section className="admin-panel" aria-label={security ? 'Nhật ký tài khoản' : 'Phiên đăng nhập'}>
      <div className="admin-heading"><h2>{security ? 'Nhật ký tài khoản' : 'Phiên đăng nhập'}</h2></div>
      {security ? <SecurityEvents request={request} path="/account/security" /> : <AdminList<SessionRow> request={request} path={path}
        empty="Chưa có phiên đăng nhập." render={(row) => <>
          <div><strong>{row.current ? 'Phiên hiện tại' : 'Phiên đăng nhập'}</strong> <Badge variant="outline">
            {row.active ? 'Đang hoạt động' : row.revokedAt ? 'Đã thu hồi' : 'Đã hết hiệu lực'}</Badge>
            <p className="hub-muted">Bắt đầu {format.format(new Date(row.createdAt))} · Hết hạn {format.format(new Date(row.expiresAt))}</p>
          </div>
          {row.active && <Button variant="outline" onClick={() => setRevoking(row)}>Thu hồi phiên</Button>}
        </>} />}
    </section>
    {revoking && <ArchiveDialog title="Thu hồi phiên?" description={revoking.current ? 'Bạn sẽ đăng xuất khỏi phiên hiện tại.' : 'Phiên đã chọn sẽ mất quyền truy cập.'}
      confirmLabel="Thu hồi" close={() => setRevoking(undefined)} archive={async () => {
        await request(path + '/' + revoking.id, { method: 'PATCH' })
        if (revoking.current) onSessionEnd('Đã thu hồi phiên đăng nhập.')
        else await cache.invalidateQueries({ queryKey: [path] })
      }} />}
    {changing && <RecordEditor title="Đổi mật khẩu" description="Sau khi đổi mật khẩu, bạn cần đăng nhập lại trên các thiết bị."
      close={() => setChanging(false)} save={async (form) => {
        const current = String(form.get('currentPassword') ?? '')
        const replacement = String(form.get('newPassword') ?? '')
        if (replacement !== form.get('confirmation')) throw new Error('Mật khẩu xác nhận chưa khớp.')
        await changePassword(current, replacement)
      }}>
      <PasswordFields />
    </RecordEditor>}
  </div>
}
