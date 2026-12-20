/** Money is always a whole number of minor units (cents), never a float. */
export interface Member {
  id: string
  name: string
}

export interface Group {
  id: string
  name: string
  currency: string
  members: Member[]
  createdAt: string
}

export type ExpenseKind = 'expense' | 'payment'

/**
 * An expense: `paidBy` put `amount` in, and each member in `shares` owes their part (the parts add up to `amount`).
 * A payment (settling up) is the same record with one share: `paidBy` gave `amount` to the only member in `shares`.
 */
export interface Expense {
  id: string
  groupId: string
  kind: ExpenseKind
  description: string
  amount: number
  paidBy: string
  shares: Record<string, number>
  /** Calendar date, YYYY-MM-DD. */
  date: string
  createdAt: string
}

export interface Transfer {
  from: string
  to: string
  amount: number
}
