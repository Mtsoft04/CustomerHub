import { ThemeToggle } from '@/components/ThemeToggle'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, CircleAlert, Eye, EyeOff, Mail, LockKeyhole, UserRound } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import lounge from '@/assets/workspace-lounge.webp'
import { ApiError, apiRequest } from './api'
import type { Session } from './api'
import { Brand } from './Brand'

function authError(error: unknown, registering: boolean): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Email hoặc mật khẩu chưa đúng, hoặc tài khoản chưa được kích hoạt.'
    if (error.status === 429) return 'Bạn đã thử quá nhiều lần. Vui lòng chờ một phút rồi thử lại.'
    if (error.status === 409 && registering) return 'Không thể đăng ký bằng email này. Nếu đã có tài khoản, hãy đăng nhập.'
    if (error.status === 400) return registering ? 'Vui lòng kiểm tra họ tên, email và mật khẩu.' : 'Vui lòng kiểm tra định dạng email và mật khẩu.'
  }

  return 'Không thể kết nối đến CustomerHub. Vui lòng thử lại.'
}

export function Login({ onLogin, notice }: { onLogin: (session: Session) => void; notice: string }) {
  const navigate = useNavigate()
  const [registering, setRegistering] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const activeAttempt = useRef(false)
  const firstField = useRef<HTMLInputElement>(null)
  const moveFocus = useRef(false)
  const submitLabel = registering ? 'Tạo tài khoản' : 'Đăng nhập'
  const pendingLabel = registering ? 'Đang đăng ký…' : 'Đang đăng nhập…'

  useEffect(() => {
    if (!moveFocus.current) return
    firstField.current?.focus()
    moveFocus.current = false
  }, [registering])

  function switchMode() {
    moveFocus.current = true
    setRegistering((current) => !current)
    setShowPassword(false)
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (activeAttempt.current) return
    const form = event.currentTarget
    const values = new FormData(form)
    const email = String(values.get('email') ?? '').trim()
    const password = String(values.get('password') ?? '')
    const displayName = String(values.get('displayName') ?? '').trim()
    if (registering && password !== values.get('confirmation')) {
      setError('Mật khẩu xác nhận chưa khớp.')
      return
    }
    activeAttempt.current = true
    setPending(true)
    setError('')

    try {
      const session = await apiRequest<Session>(registering ? '/auth/register' : '/auth/login', {
        method: 'POST',
        signal: AbortSignal.timeout(12_000),
        body: JSON.stringify(registering ? { email, password, displayName } : { email, password }),
      })
      form.reset()
      if (registering) navigate('/', { replace: true })
      onLogin(session)
    } catch (error) {
      setError(authError(error, registering))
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
            <h1>{registering ? 'Đăng ký' : 'Đăng nhập'}</h1>
            <p>{registering ? 'Tạo tài khoản và sở hữu không gian làm việc riêng.' : 'Truy cập không gian làm việc của bạn.'}</p>
          </div>

          {!registering && notice && <p className="hub-notice" role="status">{notice}</p>}
          <form key={registering ? 'register' : 'login'} className="hub-form" onSubmit={submit} aria-busy={pending}>
            {registering && (
              <div className="hub-field">
                <label htmlFor="register-name">Họ và tên</label>
                <div className="hub-input-wrap">
                  <UserRound aria-hidden="true" size={18} />
                  <Input id="register-name" name="displayName" ref={firstField} autoComplete="name" placeholder="Nhập họ và tên"
                    maxLength={100} required disabled={pending} />
                </div>
              </div>
            )}
            <div className="hub-field">
              <label htmlFor="login-email">Email công việc</label>
              <div className="hub-input-wrap">
                <Mail aria-hidden="true" size={18} />
                <Input id="login-email" name="email" ref={registering ? undefined : firstField} type="email" autoComplete="username"
                  placeholder="ten@congty.vn" maxLength={254} required disabled={pending} />
              </div>
            </div>
            <div className="hub-field">
              <label htmlFor="login-password">Mật khẩu</label>
              <div className="hub-input-wrap hub-password-wrap">
                <LockKeyhole aria-hidden="true" size={18} />
                <Input id="login-password" name="password" type={showPassword ? 'text' : 'password'}
                  autoComplete={registering ? 'new-password' : 'current-password'} placeholder="Nhập mật khẩu"
                  minLength={registering ? 15 : undefined} maxLength={registering ? 128 : undefined}
                  aria-describedby={registering ? 'register-password-hint' : undefined} required disabled={pending} />
                <Button className="hub-password-toggle" type="button" variant="ghost" size="icon"
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-controls="login-password"
                  onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </Button>
              </div>
              {registering && <p id="register-password-hint" className="hub-field-hint">Dùng ít nhất 15 ký tự.</p>}
            </div>

            {registering && (
              <div className="hub-field">
                <label htmlFor="register-confirmation">Xác nhận mật khẩu</label>
                <div className="hub-input-wrap">
                  <LockKeyhole aria-hidden="true" size={18} />
                  <Input id="register-confirmation" name="confirmation" type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password" placeholder="Nhập lại mật khẩu" maxLength={128} required disabled={pending} />
                </div>
              </div>
            )}

            {error && (
              <Alert className="hub-form-error" variant="destructive">
                <CircleAlert aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <Button className="hub-submit" type="submit" disabled={pending}>
              {pending ? pendingLabel : submitLabel}
              {!pending && <ArrowRight aria-hidden="true" />}
            </Button>
          </form>
        </div>
        <footer className="hub-login-footer">
          {registering && <span>Đã có tài khoản? </span>}
          <button className="hub-login-switch" type="button" onClick={switchMode} disabled={pending}>
            {registering ? 'Quay lại đăng nhập' : 'Cần tài khoản?'}
          </button>
        </footer>
      </div>

      <aside className="hub-login-visual" aria-hidden="true">
        <img src={lounge} alt="" fetchPriority="high" width={1122} height={1402} />
        <div className="hub-visual-caption">Quản lý quan hệ<br />khách hàng.</div>
      </aside>
    </main>
  )
}
