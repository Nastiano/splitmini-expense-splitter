/** Largest amount accepted in minor units: far below 2^53, so sums never lose precision. */
export const MAX_MINOR = 99_999_999_999

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CLP', 'MXN', 'ARS', 'BRL', 'JPY'] as const

/** Digits after the decimal point for a currency (2 for USD, 0 for CLP and JPY). */
export function decimals(currency: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

/**
 * Reads what a person typed ("12", "12.5", "12,50") into minor units. Returns null when it is not a
 * positive amount with at most the currency's decimals. Thousands separators are not accepted: they
 * are ambiguous between "1,234" and "1,23".
 */
export function parseAmount(text: string, currency: string): number | null {
  const digits = decimals(currency)
  const clean = text.trim().replace(/\s/g, '')
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(clean)
  if (!match) return null
  const [, whole, fraction = ''] = match
  if (fraction.length > digits) return null
  const minor = Number(whole + fraction.padEnd(digits, '0'))
  if (!Number.isSafeInteger(minor) || minor <= 0 || minor > MAX_MINOR) return null
  return minor
}

/** Minor units as an editable string with the currency's decimals ("1250" → "12.50"). */
export function toInput(minor: number, currency: string): string {
  const digits = decimals(currency)
  return (minor / 10 ** digits).toFixed(digits)
}

export function formatMoney(minor: number, currency: string, locale: string): string {
  const digits = decimals(currency)
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(minor / 10 ** digits)
}
