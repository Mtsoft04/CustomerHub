import { Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  const label = dark ? 'Bật giao diện sáng' : 'Bật giao diện tối'
  return <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={label}
    title={label} onClick={() => setTheme(dark ? 'light' : 'dark')}>
    {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
  </Button>
}
