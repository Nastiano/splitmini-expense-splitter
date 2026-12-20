import { formatMoney } from './money.ts'

export const money = (minor: number, currency: string, locale: string) => formatMoney(minor, currency, locale)

/** "2026-12-01" shown in the visitor's language, without time-zone shifts. */
export function formatDate(date: string, locale: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)))
}

/** Today in the visitor's own calendar, as YYYY-MM-DD. */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
