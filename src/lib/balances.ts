import type { Expense, Transfer } from './types.ts'

/** Net balance per member: what they paid minus what they owe. Positive means the group owes them. */
export function balances(memberIds: string[], expenses: Expense[]): Record<string, number> {
  const net: Record<string, number> = Object.fromEntries(memberIds.map((id) => [id, 0]))
  for (const e of expenses) {
    net[e.paidBy] = (net[e.paidBy] ?? 0) + e.amount
    for (const [id, share] of Object.entries(e.shares)) net[id] = (net[id] ?? 0) - share
  }
  return net
}

/**
 * The fewest simple transfers that settle everyone: the biggest debtor pays the biggest creditor until
 * nobody owes anything. At most (people with a balance − 1) transfers. Ties break by id, so the result
 * is stable.
 */
export function suggestTransfers(net: Record<string, number>): Transfer[] {
  const owes = Object.entries(net).filter(([, v]) => v < 0).map(([id, v]) => ({ id, left: -v }))
  const owed = Object.entries(net).filter(([, v]) => v > 0).map(([id, v]) => ({ id, left: v }))
  const order = (a: { id: string; left: number }, b: { id: string; left: number }) => b.left - a.left || a.id.localeCompare(b.id)
  const transfers: Transfer[] = []
  while (owes.length > 0 && owed.length > 0) {
    owes.sort(order)
    owed.sort(order)
    const debtor = owes[0]
    const creditor = owed[0]
    const amount = Math.min(debtor.left, creditor.left)
    transfers.push({ from: debtor.id, to: creditor.id, amount })
    debtor.left -= amount
    creditor.left -= amount
    if (debtor.left === 0) owes.shift()
    if (creditor.left === 0) owed.shift()
  }
  return transfers
}
