import { useCallback, useEffect, useState } from 'react'
import { decimals } from '../lib/money.ts'
import { createRepository, LimitError, MemberInUseError, NotFoundError, ValidationError, type ExpenseInput, type Repository } from '../lib/repository.ts'
import type { Messages } from '../lib/i18n.ts'
import { reportSave } from '../lib/saveStatus.ts'
import type { Expense, Group } from '../lib/types.ts'

export function parseHash(hash: string): string | null {
  const match = /^#\/g\/([A-Za-z0-9-]{1,64})$/.exec(hash)
  return match ? match[1] : null
}

export function errorText(m: Messages, error: unknown, currency = 'USD'): string {
  if (error instanceof ValidationError) {
    const entry = m.errors[error.code]
    return typeof entry === 'function' ? entry(decimals(currency)) : entry
  }
  if (error instanceof LimitError) return m.errors[error.what === 'groups' ? 'limitGroups' : error.what === 'members' ? 'limitMembers' : 'limitExpenses']
  if (error instanceof MemberInUseError) return m.errors.inUse
  if (error instanceof NotFoundError) return m.errors.notFound
  return m.actionFailed
}

export type Status = 'loading' | 'ready' | 'error'

export function useSplit(m: Messages, makeRepository: () => Repository = createRepository) {
  const [repo] = useState(makeRepository)
  const [groups, setGroups] = useState<Group[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [selected, setSelected] = useState<string | null>(() => parseHash(window.location.hash))

  const load = useCallback(async (groupId: string | null) => {
    const list = await repo.groups()
    setGroups(list)
    setExpenses(groupId && list.some((g) => g.id === groupId) ? await repo.expenses(groupId) : [])
  }, [repo])

  const init = useCallback(async () => {
    try {
      await repo.start()
      await load(parseHash(window.location.hash))
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [repo, load])

  useEffect(() => {
    ;(async () => {
      await init()
    })()
  }, [init])

  useEffect(() => {
    const onHash = () => {
      const id = parseHash(window.location.hash)
      setSelected(id)
      load(id).catch(() => setStatus('error'))
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [load])

  /** Runs a change, then reloads. Returns the message to show when it fails, or null when it worked. */
  const act = useCallback(
    async (change: () => Promise<unknown>, currency?: string): Promise<string | null> => {
      try {
        await change()
        reportSave(true)
        await load(selected)
        return null
      } catch (error) {
        const known = error instanceof ValidationError || error instanceof LimitError || error instanceof MemberInUseError || error instanceof NotFoundError
        if (!known && repo.mode === 'local') reportSave(false)
        return errorText(m, error, currency)
      }
    },
    [load, m, repo, selected],
  )

  const open = useCallback((id: string | null) => {
    window.location.hash = id ? `#/g/${id}` : '#/'
  }, [])

  const group = groups.find((g) => g.id === selected) ?? null

  return {
    repo, status, groups, group, selected, expenses, open, act,
    retry: () => {
      setStatus('loading')
      void init()
    },
    createGroup: (name: string, currency: string, people: string[]) => act(async () => open((await repo.createGroup(name, currency, people)).id)),
    deleteGroup: (id: string) => act(async () => { await repo.deleteGroup(id); open(null) }),
    addMember: (groupId: string, name: string) => act(() => repo.addMember(groupId, name)),
    removeMember: (groupId: string, memberId: string) => act(() => repo.removeMember(groupId, memberId)),
    addExpense: (groupId: string, input: ExpenseInput, currency: string) => act(() => repo.addExpense(groupId, input), currency),
    deleteExpense: (groupId: string, id: string) => act(() => repo.deleteExpense(groupId, id)),
  }
}
