import { describe, expect, it } from 'vitest'
import { balances, suggestTransfers } from '../../src/lib/balances.ts'
import { decimals, formatMoney, parseAmount, toInput } from '../../src/lib/money.ts'
import { validateExpense, validateGroup, isValidDate } from '../../src/lib/rules.ts'
import { checkShares, splitEqual } from '../../src/lib/split.ts'
import type { Expense } from '../../src/lib/types.ts'

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

describe('money', () => {
  it('knows how many decimals a currency has', () => {
    expect(decimals('USD')).toBe(2)
    expect(decimals('CLP')).toBe(0)
    expect(decimals('JPY')).toBe(0)
  })
  it('reads typed amounts into whole minor units without float errors', () => {
    expect(parseAmount('12', 'USD')).toBe(1200)
    expect(parseAmount('12.5', 'USD')).toBe(1250)
    expect(parseAmount(' 12,50 ', 'USD')).toBe(1250)
    expect(parseAmount('0.1', 'USD')).toBe(10)
    expect(parseAmount('19.99', 'USD')).toBe(1999)
    expect(parseAmount('1500', 'CLP')).toBe(1500)
  })
  it('rejects what is not a positive amount', () => {
    for (const bad of ['', 'abc', '0', '0.00', '-5', '1.234', '1,234.50', '1e3', '12.', '.5', '1 2.5x', '999999999999']) expect(parseAmount(bad, 'USD'), bad).toBeNull()
    expect(parseAmount('10.5', 'CLP')).toBeNull()
  })
  it('formats and round-trips', () => {
    expect(formatMoney(123456, 'USD', 'en-US')).toBe('$1,234.56')
    expect(formatMoney(1500, 'CLP', 'es-CL')).toContain('1.500')
    expect(toInput(1250, 'USD')).toBe('12.50')
    expect(toInput(1500, 'CLP')).toBe('1500')
    expect(parseAmount(toInput(1999, 'USD'), 'USD')).toBe(1999)
  })
})

describe('splitEqual', () => {
  it('splits evenly when it can', () => {
    expect(splitEqual(900, ['a', 'b', 'c'])).toEqual({ a: 300, b: 300, c: 300 })
  })
  it('gives the leftover cents to the first members, and the parts always add up', () => {
    expect(splitEqual(1000, ['a', 'b', 'c'])).toEqual({ a: 334, b: 333, c: 333 })
    expect(splitEqual(1001, ['a', 'b', 'c'])).toEqual({ a: 334, b: 334, c: 333 })
    for (let amount = 1; amount < 200; amount++) for (let n = 1; n <= 12; n++) {
      const ids = Array.from({ length: n }, (_, i) => `m${i}`)
      const shares = splitEqual(amount, ids)
      expect(sum(shares)).toBe(amount)
      expect(Math.max(...Object.values(shares)) - Math.min(...Object.values(shares))).toBeLessThanOrEqual(1)
    }
  })
  it('rotates who gets the extra cent', () => {
    expect(splitEqual(1000, ['a', 'b', 'c'], 1)).toEqual({ a: 333, b: 334, c: 333 })
    expect(splitEqual(1000, ['a', 'b', 'c'], 5)).toEqual({ a: 333, b: 333, c: 334 })
    expect(splitEqual(1000, ['a', 'b', 'c'], -1)).toEqual({ a: 333, b: 333, c: 334 })
  })
  it('handles one person and nobody', () => {
    expect(splitEqual(500, ['a'])).toEqual({ a: 500 })
    expect(splitEqual(500, [])).toEqual({})
  })
})

describe('checkShares', () => {
  it('accepts shares that add up and refuses the rest', () => {
    expect(checkShares(1000, { a: 600, b: 400 })).toBeNull()
    expect(checkShares(1000, { a: 1000, b: 0 })).toBeNull()
    expect(checkShares(1000, { a: 600, b: 300 })).toBe('sumMismatch')
    expect(checkShares(1000, { a: 1100, b: -100 })).toBe('negative')
    expect(checkShares(1000, { a: 1.5, b: 998.5 })).toBe('negative')
    expect(checkShares(1000, {})).toBe('noShares')
    expect(checkShares(1000, { a: 0 })).toBe('noShares')
  })
})

const expense = (paidBy: string, amount: number, shares: Record<string, number>, kind: Expense['kind'] = 'expense'): Expense => ({
  id: Math.random().toString(36), groupId: 'g', kind, description: 'x', amount, paidBy, shares, date: '2026-12-01', createdAt: '2026-12-01T00:00:00Z',
})

describe('balances', () => {
  it('is paid minus owed, and always adds up to zero', () => {
    const e = [expense('a', 3000, { a: 1000, b: 1000, c: 1000 }), expense('b', 1200, { a: 600, c: 600 })]
    const net = balances(['a', 'b', 'c'], e)
    expect(net).toEqual({ a: 3000 - 1000 - 600, b: 1200 - 1000, c: -1000 - 600 })
    expect(sum(net)).toBe(0)
  })
  it('counts a payment as the payer paying the receiver back', () => {
    const e = [expense('a', 3000, { a: 1500, b: 1500 }), expense('b', 1500, { a: 1500 }, 'payment')]
    expect(balances(['a', 'b'], e)).toEqual({ a: 0, b: 0 })
  })
  it('starts everyone at zero', () => expect(balances(['a', 'b'], [])).toEqual({ a: 0, b: 0 }))
})

describe('suggestTransfers', () => {
  const apply = (net: Record<string, number>, t: ReturnType<typeof suggestTransfers>) => {
    const left = { ...net }
    for (const x of t) { left[x.from] += x.amount; left[x.to] -= x.amount }
    return left
  }
  it('settles a simple case with one transfer', () => {
    expect(suggestTransfers({ a: 1000, b: -1000 })).toEqual([{ from: 'b', to: 'a', amount: 1000 }])
  })
  it('needs fewer transfers than people, and leaves everyone at zero', () => {
    const net = { a: 5000, b: -2000, c: -1500, d: -1500 }
    const t = suggestTransfers(net)
    expect(t).toHaveLength(3)
    expect(Object.values(apply(net, t)).every((v) => v === 0)).toBe(true)
  })
  it('is stable and never creates more than n-1 transfers (random cases)', () => {
    let seed = 7
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (let round = 0; round < 300; round++) {
      const n = 2 + Math.floor(rnd() * 10)
      const ids = Array.from({ length: n }, (_, i) => `m${i}`)
      const exps: Expense[] = []
      for (let k = 0; k < 8; k++) {
        const amount = 1 + Math.floor(rnd() * 100000)
        const who = ids.filter(() => rnd() > 0.4)
        if (who.length === 0) continue
        exps.push(expense(ids[Math.floor(rnd() * n)], amount, splitEqual(amount, who, k)))
      }
      const net = balances(ids, exps)
      expect(sum(net)).toBe(0)
      const t = suggestTransfers(net)
      expect(t.length).toBeLessThanOrEqual(n - 1)
      expect(Object.values(apply(net, t)).every((v) => v === 0)).toBe(true)
      expect(t.every((x) => x.amount > 0 && x.from !== x.to)).toBe(true)
      expect(suggestTransfers(net)).toEqual(t)
    }
  })
  it('returns nothing when all is even', () => expect(suggestTransfers({ a: 0, b: 0 })).toEqual([]))
})

describe('rules', () => {
  const group = { members: [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Beto' }] }
  const ok = { kind: 'expense' as const, description: 'Dinner', amount: 1000, paidBy: 'a', shares: { a: 500, b: 500 }, date: '2026-12-01' }
  it('validates groups', () => {
    expect(validateGroup('Trip', ['Ana', 'Beto'])).toBeNull()
    expect(validateGroup('  ', ['Ana', 'Beto'])).toBe('groupName')
    expect(validateGroup('Trip', ['Ana'])).toBe('members')
    expect(validateGroup('Trip', Array.from({ length: 13 }, (_, i) => `P${i}`))).toBe('members')
    expect(validateGroup('Trip', ['Ana', ' '])).toBe('memberName')
    expect(validateGroup('Trip', ['Ana', ' ana '])).toBe('memberDuplicate')
    expect(validateGroup('x'.repeat(41), ['Ana', 'Beto'])).toBe('groupName')
  })
  it('validates dates for real', () => {
    expect(isValidDate('2026-02-28')).toBe(true)
    expect(isValidDate('2026-02-30')).toBe(false)
    expect(isValidDate('2024-02-29')).toBe(true)
    expect(isValidDate('26-1-1')).toBe(false)
    expect(isValidDate('1999-01-01')).toBe(false)
  })
  it('validates expenses', () => {
    expect(validateExpense(group, ok)).toBeNull()
    expect(validateExpense(group, { ...ok, description: ' ' })).toBe('description')
    expect(validateExpense(group, { ...ok, amount: 0 })).toBe('amount')
    expect(validateExpense(group, { ...ok, amount: 10.5 })).toBe('amount')
    expect(validateExpense(group, { ...ok, paidBy: 'zzz' })).toBe('payer')
    expect(validateExpense(group, { ...ok, date: '2026-13-01' })).toBe('date')
    expect(validateExpense(group, { ...ok, shares: { zzz: 1000 } })).toBe('participants')
    expect(validateExpense(group, { ...ok, shares: {} })).toBe('participants')
    expect(validateExpense(group, { ...ok, shares: { a: 600, b: 500 } })).toBe('sumMismatch')
  })
  it('validates payments between two different people', () => {
    const pay = { kind: 'payment' as const, description: '', amount: 500, paidBy: 'b', shares: { a: 500 }, date: '2026-12-01' }
    expect(validateExpense(group, pay)).toBeNull()
    expect(validateExpense(group, { ...pay, shares: { b: 500 } })).toBe('samePerson')
    expect(validateExpense(group, { ...pay, shares: { a: 250, b: 250 } })).toBe('samePerson')
  })
})
