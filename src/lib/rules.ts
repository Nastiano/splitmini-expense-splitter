import { MAX_MINOR } from './money.ts'
import { checkShares, type SharesProblem } from './split.ts'
import type { ExpenseKind, Group } from './types.ts'

export const MAX_GROUPS = 10
export const MAX_MEMBERS = 12
export const MAX_EXPENSES = 500
export const MIN_MEMBERS = 2

export type RuleError =
  | 'groupName'
  | 'members'
  | 'memberName'
  | 'memberDuplicate'
  | 'description'
  | 'amount'
  | 'payer'
  | 'participants'
  | 'date'
  | SharesProblem
  | 'samePerson'

export interface ExpenseInput {
  kind: ExpenseKind
  description: string
  amount: number
  paidBy: string
  shares: Record<string, number>
  date: string
}

const clean = (s: string) => s.trim().replace(/\s+/g, ' ')

export function validName(name: string, max: number): boolean {
  const n = clean(name)
  return n.length >= 1 && n.length <= max
}

export function sameName(a: string, b: string): boolean {
  return clean(a).toLocaleLowerCase() === clean(b).toLocaleLowerCase()
}

export function normaliseName(name: string): string {
  return clean(name)
}

export function validateGroup(name: string, memberNames: string[]): RuleError | null {
  if (!validName(name, 40)) return 'groupName'
  if (memberNames.length < MIN_MEMBERS || memberNames.length > MAX_MEMBERS) return 'members'
  for (let i = 0; i < memberNames.length; i++) {
    if (!validName(memberNames[i], 30)) return 'memberName'
    if (memberNames.slice(0, i).some((other) => sameName(other, memberNames[i]))) return 'memberDuplicate'
  }
  return null
}

export function isValidDate(text: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return y >= 2000 && y <= 2100 && date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
}

export function validateExpense(group: Pick<Group, 'members'>, input: ExpenseInput): RuleError | null {
  const ids = new Set(group.members.map((m) => m.id))
  if (input.kind === 'expense' && !validName(input.description, 80)) return 'description'
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_MINOR) return 'amount'
  if (!ids.has(input.paidBy)) return 'payer'
  if (!isValidDate(input.date)) return 'date'
  const participants = Object.keys(input.shares)
  if (participants.length === 0 || participants.some((id) => !ids.has(id))) return 'participants'
  if (input.kind === 'payment' && (participants.length !== 1 || participants[0] === input.paidBy)) return 'samePerson'
  return checkShares(input.amount, input.shares)
}
