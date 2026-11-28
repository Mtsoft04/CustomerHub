import { useEffect, useState } from 'react'
import { ThemeProvider } from 'next-themes'
import { BrowserRouter } from 'react-router-dom'
import { PasswordSetup } from './features/session/PasswordSetup'
import { Login } from './features/session/Login'
import type { Session } from './features/session/api'
import { WorkspacePortal } from './features/workspaces/WorkspacePortal'
import './App.css'

const nonceValue = document.querySelector<HTMLMetaElement>('meta[name="customerhub-csp-nonce"]')?.content
const nonce = nonceValue && /^[a-f0-9]{32}$/.test(nonceValue) ? nonceValue : undefined

function App() {
  const [{ session, notice }, setIdentity] = useState<{ session: Session | null; notice: string }>({
    session: null,
    notice: '',
  })

  function endSession(previous: Session, message: string) {
    setIdentity((current) => current.session === previous ? { session: null, notice: message } : current)
  }

  useEffect(() => {
    if (!session) return
    const timer = window.setTimeout(() => {
      endSession(session, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')
    }, Math.max(0, Date.parse(session.expiresAt) - Date.now()))
    return () => window.clearTimeout(timer)
  }, [session])

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem nonce={nonce}>
      <BrowserRouter>
        {session?.mustChangePassword ? (
          <PasswordSetup session={session} onSessionEnd={(message) => endSession(session, message)} />
        ) : session ? (
          <WorkspacePortal session={session} onSessionEnd={(message) => endSession(session, message)} />
        ) : (
          <Login notice={notice} onLogin={(nextSession) => setIdentity({ session: nextSession, notice: '' })} />
        )}
      </BrowserRouter>
    </ThemeProvider>
  )
}

export default App
