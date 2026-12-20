import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { CURRENCIES } from './money.ts'
import { MAX_EXPENSES, MAX_GROUPS, MAX_MEMBERS, normaliseName, sameName, validateExpense, validateGroup, validName, type ExpenseInput, type RuleError } from './rules.ts'
import type { Expense, Group, Member } from './types.ts'

export type { ExpenseInput }

export interface Repository {
  readonly mode: 'supabase' | 'local'
  start(): Promise<void>
  groups(): Promise<Group[]>
  createGroup(name: string, currency: string, memberNames: string[]): Promise<Group>
  deleteGroup(id: string): Promise<void>
  addMember(groupId: string, name: string): Promise<void>
  /** Refuses (MemberInUseError) when the member appears in any expense or payment. */
  removeMember(groupId: string, memberId: string): Promise<void>
  /** Newest first: by date, then by when it was added. */
  expenses(groupId: string): Promise<Expense[]>
  addExpense(groupId: string, input: ExpenseInput): Promise<void>
  deleteExpense(groupId: string, id: string): Promise<void>
}

export class ValidationError extends Error {
  readonly code: RuleError
  constructor(code: RuleError) {
    super(code)
    this.code = code
  }
}

export class LimitError extends Error {
  readonly what: 'groups' | 'members' | 'expenses'
  constructor(what: 'groups' | 'members' | 'expenses') {
    super(`limit_${what}`)
    this.what = what
  }
}

export class MemberInUseError extends Error {
  constructor() {
    super('member_in_use')
  }
}

export class NotFoundError extends Error {
  constructor() {
    super('not_found')
  }
}

const byNewest = (a: Expense, b: Expense) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)

// ---------- Local mode ----------

const KEY = 'splitmini.data.v1'

interface Stored {
  groups: Group[]
  expenses: Expense[]
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function readGroup(v: unknown): Group | null {
  if (!isObject(v) || typeof v.id !== 'string' || typeof v.name !== 'string' || typeof v.currency !== 'string' || !Array.isArray(v.members)) return null
  if (!(CURRENCIES as readonly string[]).includes(v.currency) || !validName(v.name, 40)) return null
  const members: Member[] = []
  for (const m of v.members) if (isObject(m) && typeof m.id === 'string' && typeof m.name === 'string' && validName(m.name, 30)) members.push({ id: m.id, name: m.name })
  return { id: v.id, name: v.name, currency: v.currency, members, createdAt: typeof v.createdAt === 'string' ? v.createdAt : '' }
}

function readExpense(v: unknown, groups: Map<string, Group>): Expense | null {
  if (!isObject(v) || typeof v.id !== 'string' || typeof v.groupId !== 'string' || !isObject(v.shares)) return null
  const group = groups.get(v.groupId)
  if (!group) return null
  const input: ExpenseInput = {
    kind: v.kind === 'payment' ? 'payment' : 'expense',
    description: typeof v.description === 'string' ? v.description : '',
    amount: v.amount as number,
    paidBy: v.paidBy as string,
    shares: v.shares as Record<string, number>,
    date: v.date as string,
  }
  if (validateExpense(group, input)) return null
  return { id: v.id, groupId: v.groupId, ...input, createdAt: typeof v.createdAt === 'string' ? v.createdAt : '' }
}

/** Local mode: everything stays in this browser. Corrupt entries are dropped one by one, never trusted. */
export class LocalRepository implements Repository {
  readonly mode = 'local' as const
  private readonly storage: Storage
  private readonly now: () => number
  private readonly newId: () => string
  private last = 0

  constructor(storage: Storage, now: () => number = Date.now, newId: () => string = () => crypto.randomUUID()) {
    this.storage = storage
    this.now = now
    this.newId = newId
  }

  private load(): Stored {
    try {
      const raw = JSON.parse(this.storage.getItem(KEY) ?? 'null') as unknown
      if (!isObject(raw) || !Array.isArray(raw.groups)) return { groups: [], expenses: [] }
      const groups = raw.groups.map(readGroup).filter((g): g is Group => g !== null).slice(0, MAX_GROUPS)
      const index = new Map(groups.map((g) => [g.id, g]))
      const expenses = (Array.isArray(raw.expenses) ? raw.expenses : []).map((e) => readExpense(e, index)).filter((e): e is Expense => e !== null)
      return { groups, expenses }
    } catch {
      return { groups: [], expenses: [] }
    }
  }

  private save(data: Stored) {
    this.storage.setItem(KEY, JSON.stringify(data))
  }

  private stamp() {
    // Two writes in the same millisecond still sort in the order they happened.
    this.last = Math.max(this.now(), this.last + 1)
    return new Date(this.last).toISOString()
  }

  async start() {}

  async groups() {
    return this.load().groups
  }

  async createGroup(name: string, currency: string, memberNames: string[]) {
    const names = memberNames.map(normaliseName)
    const problem = (CURRENCIES as readonly string[]).includes(currency) ? validateGroup(name, names) : 'groupName'
    if (problem) throw new ValidationError(problem)
    const data = this.load()
    if (data.groups.length >= MAX_GROUPS) throw new LimitError('groups')
    const group: Group = { id: this.newId(), name: normaliseName(name), currency, members: names.map((n) => ({ id: this.newId(), name: n })), createdAt: this.stamp() }
    this.save({ ...data, groups: [...data.groups, group] })
    return group
  }

  async deleteGroup(id: string) {
    const data = this.load()
    this.save({ groups: data.groups.filter((g) => g.id !== id), expenses: data.expenses.filter((e) => e.groupId !== id) })
  }

  async addMember(groupId: string, name: string) {
    const data = this.load()
    const group = data.groups.find((g) => g.id === groupId)
    if (!group) throw new NotFoundError()
    const clean = normaliseName(name)
    if (!validName(clean, 30)) throw new ValidationError('memberName')
    if (group.members.some((m) => sameName(m.name, clean))) throw new ValidationError('memberDuplicate')
    if (group.members.length >= MAX_MEMBERS) throw new LimitError('members')
    this.save({ ...data, groups: data.groups.map((g) => (g.id === groupId ? { ...g, members: [...g.members, { id: this.newId(), name: clean }] } : g)) })
  }

  async removeMember(groupId: string, memberId: string) {
    const data = this.load()
    const group = data.groups.find((g) => g.id === groupId)
    if (!group) throw new NotFoundError()
    const used = data.expenses.some((e) => e.groupId === groupId && (e.paidBy === memberId || memberId in e.shares))
    if (used) throw new MemberInUseError()
    this.save({ ...data, groups: data.groups.map((g) => (g.id === groupId ? { ...g, members: g.members.filter((m) => m.id !== memberId) } : g)) })
  }

  async expenses(groupId: string) {
    return this.load().expenses.filter((e) => e.groupId === groupId).sort(byNewest)
  }

  async addExpense(groupId: string, input: ExpenseInput) {
    const data = this.load()
    const group = data.groups.find((g) => g.id === groupId)
    if (!group) throw new NotFoundError()
    const clean: ExpenseInput = { ...input, description: normaliseName(input.description), shares: { ...input.shares } }
    const problem = validateExpense(group, clean)
    if (problem) throw new ValidationError(problem)
    if (data.expenses.filter((e) => e.groupId === groupId).length >= MAX_EXPENSES) throw new LimitError('expenses')
    const expense: Expense = { id: this.newId(), groupId, ...clean, createdAt: this.stamp() }
    this.save({ ...data, expenses: [...data.expenses, expense] })
  }

  async deleteExpense(groupId: string, id: string) {
    const data = this.load()
    this.save({ ...data, expenses: data.expenses.filter((e) => !(e.id === id && e.groupId === groupId)) })
  }
}

// ---------- Live mode (Supabase) ----------

export interface GroupRow {
  id: string
  name: string
  currency: string
  created_at: string
  splitmini_members: { id: string; name: string; created_at: string }[]
}

export interface ExpenseRow {
  id: string
  group_id: string
  kind: 'expense' | 'payment'
  description: string
  amount: number
  paid_by: string
  spent_on: string
  created_at: string
  splitmini_shares: { member_id: string; amount: number }[]
}

export const fromGroupRow = (r: GroupRow): Group => ({
  id: r.id,
  name: r.name,
  currency: r.currency,
  createdAt: r.created_at,
  members: [...r.splitmini_members].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.name.localeCompare(b.name)).map((m) => ({ id: m.id, name: m.name })),
})

export const fromExpenseRow = (r: ExpenseRow): Expense => ({
  id: r.id,
  groupId: r.group_id,
  kind: r.kind,
  description: r.description,
  amount: Number(r.amount),
  paidBy: r.paid_by,
  shares: Object.fromEntries(r.splitmini_shares.map((s) => [s.member_id, Number(s.amount)])),
  date: r.spent_on,
  createdAt: r.created_at,
})

type Failure = { message: string; code?: string }

function check<T>(result: { data: T; error: Failure | null }, limit?: LimitError['what']): T {
  const { error } = result
  if (error) {
    if (error.code === '54000' && limit) throw new LimitError(limit)
    if (error.code === '23503') throw new MemberInUseError()
    throw new Error(error.message)
  }
  return result.data
}

/** Live mode: Supabase, one anonymous workspace per visitor, isolated by Row Level Security. */
export class SupabaseRepository implements Repository {
  readonly mode = 'supabase' as const
  private readonly db: SupabaseClient
  constructor(db: SupabaseClient) {
    this.db = db
  }

  async start() {
    if ((await this.db.auth.getSession()).data.session) return
    check(await this.db.auth.signInAnonymously())
  }

  async groups() {
    const rows = check(await this.db.from('splitmini_groups').select('id, name, currency, created_at, splitmini_members(id, name, created_at)').order('created_at')) as GroupRow[]
    return rows.map(fromGroupRow)
  }

  async createGroup(name: string, currency: string, memberNames: string[]) {
    const names = memberNames.map(normaliseName)
    const problem = (CURRENCIES as readonly string[]).includes(currency) ? validateGroup(name, names) : 'groupName'
    if (problem) throw new ValidationError(problem)
    const created = check(await this.db.from('splitmini_groups').insert({ name: normaliseName(name), currency }).select('id').single(), 'groups') as { id: string }
    // Not one transaction: if the members cannot be saved, the empty group is removed again.
    const added = await this.db.from('splitmini_members').insert(names.map((n) => ({ group_id: created.id, name: n })))
    if (added.error) {
      await this.db.from('splitmini_groups').delete().eq('id', created.id)
      check({ data: null, error: added.error }, 'members')
    }
    const all = await this.groups()
    const group = all.find((g) => g.id === created.id)
    if (!group) throw new NotFoundError()
    return group
  }

  async deleteGroup(id: string) {
    check(await this.db.from('splitmini_groups').delete().eq('id', id))
  }

  async addMember(groupId: string, name: string) {
    const clean = normaliseName(name)
    if (!validName(clean, 30)) throw new ValidationError('memberName')
    const result = await this.db.from('splitmini_members').insert({ group_id: groupId, name: clean })
    if (result.error?.code === '23505') throw new ValidationError('memberDuplicate')
    check(result, 'members')
  }

  async removeMember(groupId: string, memberId: string) {
    check(await this.db.from('splitmini_members').delete().eq('id', memberId).eq('group_id', groupId))
  }

  async expenses(groupId: string) {
    const rows = check(
      await this.db
        .from('splitmini_expenses')
        .select('id, group_id, kind, description, amount, paid_by, spent_on, created_at, splitmini_shares(member_id, amount)')
        .eq('group_id', groupId)
        .order('spent_on', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(MAX_EXPENSES),
    ) as ExpenseRow[]
    return rows.map(fromExpenseRow)
  }

  async addExpense(groupId: string, input: ExpenseInput) {
    const clean: ExpenseInput = { ...input, description: normaliseName(input.description) }
    const group = (await this.groups()).find((g) => g.id === groupId)
    if (!group) throw new NotFoundError()
    const problem = validateExpense(group, clean)
    if (problem) throw new ValidationError(problem)
    check(
      await this.db.rpc('splitmini_add_expense', {
        p_group_id: groupId, p_kind: clean.kind, p_description: clean.description, p_amount: clean.amount,
        p_paid_by: clean.paidBy, p_spent_on: clean.date, p_shares: clean.shares,
      }),
      'expenses',
    )
  }

  async deleteExpense(groupId: string, id: string) {
    check(await this.db.from('splitmini_expenses').delete().eq('id', id).eq('group_id', groupId))
  }
}

export function createRepository(): Repository {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  return url && key
    ? new SupabaseRepository(createClient(url, key, { auth: { persistSession: true, storageKey: 'splitmini.auth' } }))
    : new LocalRepository(window.localStorage)
}
