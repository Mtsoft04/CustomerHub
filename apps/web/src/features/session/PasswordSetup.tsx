import { useState, type FormEvent } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Brand } from './Brand'
import { ApiError, apiRequest, type Session } from './api'

export function PasswordFields() {
  return <>
    <label className="grid gap-2"><span>Mật khẩu hiện tại</span><Input name="currentPassword" type="password"
      autoComplete="current-password" required maxLength={128} /></label>
    <label className="grid gap-2"><span>Mật khẩu mới</span><Input name="newPassword" type="password"
      autoComplete="new-password" required minLength={15} maxLength={128} /></label>
    <label className="grid gap-2"><span>Xác nhận mật khẩu</span><Input name="confirmation" type="password"
      autoComplete="new-password" required minLength={15} maxLength={128} /></label>
  </>
}

export function PasswordSetup({ session, onSessionEnd }: { session: Session; onSessionEnd: (notice: string) => void }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    if (form.get('newPassword') !== form.get('confirmation')) { setError('Mật khẩu xác nhận chưa khớp.'); return }
    setPending(true)
    setError('')
    try {
      await apiRequest<void>('/auth/password', { method: 'POST',
        body: JSON.stringify({ currentPassword: form.get('currentPassword'), newPassword: form.get('newPassword') }) }, session.accessToken)
      onSessionEnd('Đã đặt mật khẩu mới. Vui lòng đăng nhập lại.')
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 401
        ? 'Mật khẩu hiện tại không đúng hoặc phiên đã hết hạn.' : 'Không thể đổi mật khẩu. Hãy dùng mật khẩu mới ít nhất 15 ký tự.')
    } finally {
      setPending(false)
    }
  }

  return <main className="hub-login">
    <div className="hub-login-side">
      <header className="hub-login-brand"><Brand /><ThemeToggle /></header>
      <div className="hub-login-content">
        <div className="hub-login-heading"><h1>Đặt mật khẩu mới</h1>
          <p>Dùng mật khẩu tạm làm mật khẩu hiện tại. Mật khẩu mới cần ít nhất 15 ký tự.</p></div>
        <form className="hub-form" onSubmit={(event) => void submit(event)}>
          <fieldset className="hub-form" disabled={pending}><PasswordFields /></fieldset>
          {error && <p className="hub-problem" role="alert">{error}</p>}
          <Button type="submit" disabled={pending}>Lưu mật khẩu</Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={async () => {
            try { await apiRequest<void>('/auth/logout', { method: 'POST', signal: AbortSignal.timeout(6000) }, session.accessToken) }
            finally { onSessionEnd('') }
          }}>Đăng xuất</Button>
        </form>
      </div>
    </div>
  </main>
}
