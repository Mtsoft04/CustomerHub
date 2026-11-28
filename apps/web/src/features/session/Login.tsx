import { ThemeToggle } from '@/components/ThemeToggle'
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, CircleAlert, Eye, EyeOff, Mail, LockKeyhole } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import lounge from '@/assets/workspace-lounge.webp'
import { ApiError, apiRequest } from './api'
import type { Session } from './api'
import { Brand } from './Brand'

function loginError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Email hoặc mật khẩu chưa đúng, hoặc tài khoản chưa được kích hoạt.'
    if (error.status === 429) return 'Bạn đã thử quá nhiều lần. Vui lòng chờ một phút rồi thử lại.'
    if (error.status === 400) return 'Vui lòng kiểm tra định dạng email và mật khẩu.'
  }

  return 'Không thể kết nối đến CustomerHub. Vui lòng thử lại.'
}

export function Login({ onLogin, notice }: { onLogin: (session: Session) => void; notice: string }) {
  const [showPassword, setShowPassword] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const activeAttempt = useRef(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (activeAttempt.current) return
    const form = event.currentTarget
    const values = new FormData(form)
    activeAttempt.current = true
    setPending(true)
    setError('')

    try {
      const session = await apiRequest<Session>('/auth/login', {
        method: 'POST',
        signal: AbortSignal.timeout(12_000),
        body: JSON.stringify({ email: String(values.get('email') ?? '').trim(), password: values.get('password') }),
      })
      form.reset()
      onLogin(session)
    } catch (error) {
      setError(loginError(error))
    } finally {
      activeAttempt.current = false
      setPending(false)
    }
  }

  return (
    <main className="hub-login">
      <div className="hub-login-side">
        <header className="hub-login-brand"><Brand /><ThemeToggle /></header>
        <div className="hub-login-content">
          <div className="hub-login-heading">
            <h1>Đăng nhập</h1>
            <p>Truy cập không gian làm việc của bạn.</p>
          </div>

          {notice && <p className="hub-notice" role="status">{notice}</p>}
          <form className="hub-form" onSubmit={submit} aria-busy={pending}>
            <div className="hub-field">
              <label htmlFor="login-email">Email công việc</label>
              <div className="hub-input-wrap">
                <Mail aria-hidden="true" size={18} />
                <Input id="login-email" name="email" type="email" autoComplete="username"
                  placeholder="ten@congty.vn" maxLength={254} required disabled={pending} />
              </div>
            </div>
            <div className="hub-field">
              <label htmlFor="login-password">Mật khẩu</label>
              <div className="hub-input-wrap hub-password-wrap">
                <LockKeyhole aria-hidden="true" size={18} />
                <Input id="login-password" name="password" type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password" placeholder="Nhập mật khẩu" required disabled={pending} />
                <Button className="hub-password-toggle" type="button" variant="ghost" size="icon"
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-controls="login-password"
                  onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </Button>
              </div>
            </div>

            {error && (
              <Alert className="hub-form-error" variant="destructive">
                <CircleAlert aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <Button className="hub-submit" type="submit" disabled={pending}>
              {pending ? 'Đang đăng nhập…' : 'Đăng nhập'}
              {!pending && <ArrowRight aria-hidden="true" />}
            </Button>
          </form>
        </div>
        <footer className="hub-login-footer">Cần tài khoản? <strong>Liên hệ quản trị viên của bạn.</strong></footer>
      </div>

      <aside className="hub-login-visual" aria-hidden="true">
        <img src={lounge} alt="" fetchPriority="high" width={1122} height={1402} />
        <div className="hub-visual-caption">Quản lý quan hệ<br />khách hàng.</div>
      </aside>
    </main>
  )
}
