import { Monitor, Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../lib/i18n.ts'

type Theme = 'light' | 'dark' | 'system'
const KEY = 'splitmini.theme'
const NEXT: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' }

function stored(): Theme {
  try {
    const value = localStorage.getItem(KEY)
    if (value === 'light' || value === 'dark') return value
  } catch {
    // Storage unavailable: follow the system.
  }
  return 'system'
}

export function ThemeToggle() {
  const { m } = useI18n()
  const [theme, setTheme] = useState<Theme>(stored)
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', theme)
    try {
      if (theme === 'system') localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, theme)
    } catch {
      // The choice lasts for this visit only.
    }
  }, [theme])
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor
  return (
    <button
      type="button"
      onClick={() => setTheme(NEXT[theme])}
      className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-raised px-3 text-sm font-semibold hover:border-accent"
      aria-label={`${m.theme.label}: ${m.theme[theme]}`}
      title={`${m.theme.label}: ${m.theme[theme]}`}
    >
      <Icon size={16} aria-hidden="true" />
      <span className="hidden sm:inline">{m.theme[theme]}</span>
    </button>
  )
}
