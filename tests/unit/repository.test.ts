import { beforeEach, describe, expect, it } from 'vitest'
import { fromExpenseRow, fromGroupRow, LimitError, LocalRepository, MemberInUseError, ValidationError, type ExpenseInput } from '../../src/lib/repository.ts'

let n: number
const repo = () => new LocalRepository(localStorage, () => Date.parse('2026-12-20T12:00:00Z'), () => `id${++n}`)
beforeEach(() => {
  n = 0
})

const expenseFor = (g: { members: { id: string }[] }, over: Partial<ExpenseInput> = {}): ExpenseInput => ({
  kind: 'expense', description: 'Dinner', amount: 3000, paidBy: g.members[0].id, shares: Object.fromEntries(g.members.map((m) => [m.id, 1000])), date: '2026-12-01', ...over,
})

describe('LocalRepository', () => {
  it('starts empty: no invented data', async () => {
    expect(await repo().groups()).toEqual([])
  })

  it('creates a group with trimmed, ordered members and keeps it across instances', async () => {
    const group = await repo().createGroup('  Trip  to Rome ', 'EUR', [' Ana ', 'Beto', 'Caro'])
    expect(group.name).toBe('Trip to Rome')
    expect(group.members.map((m) => m.name)).toEqual(['Ana', 'Beto', 'Caro'])
    expect(await repo().groups()).toEqual([group])
  })

  it('refuses invalid groups', async () => {
    const r = repo()
    await expect(r.createGroup('', 'USD', ['A', 'B'])).rejects.toMatchObject({ code: 'groupName' })
    await expect(r.createGroup('T', 'USD', ['A'])).rejects.toMatchObject({ code: 'members' })
    await expect(r.createGroup('T', 'USD', ['A', 'a'])).rejects.toMatchObject({ code: 'memberDuplicate' })
    await expect(r.createGroup('T', 'XXX', ['A', 'B'])).rejects.toBeInstanceOf(ValidationError)
  })

  it('limits groups to 10', async () => {
    const r = repo()
    for (let i = 0; i < 10; i++) await r.createGroup(`G${i}`, 'USD', ['A', 'B'])
    await expect(r.createGroup('G10', 'USD', ['A', 'B'])).rejects.toBeInstanceOf(LimitError)
  })

  it('adds members, refusing duplicates, blanks and more than 12', async () => {
    const r = repo()
    const g = await r.createGroup('T', 'USD', ['A', 'B'])
    await r.addMember(g.id, ' Caro ')
    await expect(r.addMember(g.id, 'caro')).rejects.toMatchObject({ code: 'memberDuplicate' })
    await expect(r.addMember(g.id, '  ')).rejects.toMatchObject({ code: 'memberName' })
    for (let i = 4; i <= 12; i++) await r.addMember(g.id, `P${i}`)
    await expect(r.addMember(g.id, 'P13')).rejects.toBeInstanceOf(LimitError)
    expect((await r.groups())[0].members).toHaveLength(12)
  })

  it('stores expenses newest first and validates them', async () => {
    const r = repo()
    const g = await r.createGroup('T', 'USD', ['A', 'B', 'C'])
    await r.addExpense(g.id, expenseFor(g, { description: 'Old', date: '2026-11-01' }))
    await r.addExpense(g.id, expenseFor(g, { description: 'First today' }))
    await r.addExpense(g.id, expenseFor(g, { description: 'Second today' }))
    expect((await r.expenses(g.id)).map((e) => e.description)).toEqual(['Second today', 'First today', 'Old'])
    await expect(r.addExpense(g.id, expenseFor(g, { amount: 3001 }))).rejects.toMatchObject({ code: 'sumMismatch' })
    await expect(r.addExpense(g.id, expenseFor(g, { paidBy: 'nobody' }))).rejects.toMatchObject({ code: 'payer' })
    expect(await r.expenses(g.id)).toHaveLength(3)
  })

  it('limits expenses to 500 per group', async () => {
    const r = repo()
    const g = await r.createGroup('T', 'USD', ['A', 'B'])
    const input = expenseFor(g, { amount: 200, shares: { [g.members[0].id]: 100, [g.members[1].id]: 100 } })
    for (let i = 0; i < 500; i++) await r.addExpense(g.id, input)
    await expect(r.addExpense(g.id, input)).rejects.toBeInstanceOf(LimitError)
  })

  it('protects members who appear in an expense, and lets unused ones go', async () => {
    const r = repo()
    const g = await r.createGroup('T', 'USD', ['A', 'B', 'C'])
    await r.addExpense(g.id, expenseFor(g, { amount: 1000, shares: { [g.members[0].id]: 500, [g.members[1].id]: 500 } }))
    await expect(r.removeMember(g.id, g.members[1].id)).rejects.toBeInstanceOf(MemberInUseError)
    await r.removeMember(g.id, g.members[2].id)
    expect((await r.groups())[0].members.map((m) => m.name)).toEqual(['A', 'B'])
  })

  it('deletes an expense, and a group with all its expenses', async () => {
    const r = repo()
    const g = await r.createGroup('T', 'USD', ['A', 'B', 'C'])
    const h = await r.createGroup('U', 'USD', ['A', 'B'])
    await r.addExpense(g.id, expenseFor(g))
    await r.addExpense(h.id, expenseFor(h, { amount: 2000, shares: { [h.members[0].id]: 1000, [h.members[1].id]: 1000 } }))
    const [e] = await r.expenses(g.id)
    await r.deleteExpense(g.id, e.id)
    expect(await r.expenses(g.id)).toEqual([])
    await r.addExpense(g.id, expenseFor(g))
    await r.deleteGroup(g.id)
    expect((await r.groups()).map((x) => x.name)).toEqual(['U'])
    expect(await r.expenses(g.id)).toEqual([])
    expect(await r.expenses(h.id)).toHaveLength(1)
  })

  it('drops corrupt stored data piece by piece instead of trusting it', async () => {
    const r = repo()
    const g = await r.createGroup('T', 'USD', ['A', 'B'])
    await r.addExpense(g.id, expenseFor(g, { amount: 200, shares: { [g.members[0].id]: 100, [g.members[1].id]: 100 } }))
    const data = JSON.parse(localStorage.getItem('splitmini.data.v1')!)
    data.groups.push({ id: 'x', name: '', currency: 'USD', members: [] }, 42, { id: 'y', name: 'Bad currency', currency: 'ZZZ', members: [] })
    data.expenses.push({ ...data.expenses[0], id: 'bad1', amount: 999 }, { ...data.expenses[0], id: 'bad2', shares: { ghost: 200 } }, null, 'junk')
    localStorage.setItem('splitmini.data.v1', JSON.stringify(data))
    expect((await repo().groups()).map((x) => x.name)).toEqual(['T'])
    expect(await repo().expenses(g.id)).toHaveLength(1)
    localStorage.setItem('splitmini.data.v1', '{not json')
    expect(await repo().groups()).toEqual([])
  })
})

describe('Supabase row mapping', () => {
  it('maps groups, putting members in the order they were added', () => {
    expect(
      fromGroupRow({
        id: 'g', name: 'Trip', currency: 'USD', created_at: '2026-12-01T00:00:00Z',
        splitmini_members: [{ id: 'b', name: 'Beto', created_at: '2026-12-01T00:00:02Z' }, { id: 'a', name: 'Ana', created_at: '2026-12-01T00:00:01Z' }],
      }),
    ).toEqual({ id: 'g', name: 'Trip', currency: 'USD', createdAt: '2026-12-01T00:00:00Z', members: [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Beto' }] })
  })
  it('maps expenses and their shares', () => {
    expect(
      fromExpenseRow({
        id: 'e', group_id: 'g', kind: 'expense', description: 'Dinner', amount: 1000, paid_by: 'a', spent_on: '2026-12-01', created_at: '2026-12-01T10:00:00Z',
        splitmini_shares: [{ member_id: 'a', amount: 500 }, { member_id: 'b', amount: 500 }],
      }),
    ).toEqual({ id: 'e', groupId: 'g', kind: 'expense', description: 'Dinner', amount: 1000, paidBy: 'a', shares: { a: 500, b: 500 }, date: '2026-12-01', createdAt: '2026-12-01T10:00:00Z' })
  })
})
