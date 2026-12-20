/**
 * Splits `amount` equally between the members. When it does not divide exactly, the leftover minor
 * units go one each to the first members, starting at `offset` (so the app can rotate who gets the
 * extra cent from one expense to the next). The parts always add up to `amount`.
 */
export function splitEqual(amount: number, memberIds: string[], offset = 0): Record<string, number> {
  const count = memberIds.length
  if (count === 0) return {}
  const base = Math.floor(amount / count)
  const extra = amount - base * count
  const shares: Record<string, number> = {}
  memberIds.forEach((id, index) => {
    const position = (((index - offset) % count) + count) % count
    shares[id] = base + (position < extra ? 1 : 0)
  })
  return shares
}

export type SharesProblem = 'noShares' | 'negative' | 'sumMismatch'

/** Checks custom shares: none negative, at least one above zero, and they add up to the amount. */
export function checkShares(amount: number, shares: Record<string, number>): SharesProblem | null {
  const values = Object.values(shares)
  if (values.some((v) => !Number.isSafeInteger(v) || v < 0)) return 'negative'
  if (!values.some((v) => v > 0)) return 'noShares'
  if (values.reduce((a, b) => a + b, 0) !== amount) return 'sumMismatch'
  return null
}
