import { ArrowRight, HandCoins, Plus, Trash2, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { balances, suggestTransfers } from '../lib/balances.ts'
import { formatDate, money } from '../lib/format.ts'
import { useI18n } from '../lib/i18n.ts'
import { MAX_MEMBERS } from '../lib/rules.ts'
import type { Expense, Group, Transfer } from '../lib/types.ts'
import { buttonClass, errorClass, fieldClass, primaryClass } from './Modal.tsx'

export function ExpensesPanel({ group, expenses, onAdd, onDelete }: { group: Group; expenses: Expense[]; onAdd: () => void; onDelete: (e: Expense) => void }) {
  const { m } = useI18n()
  const name = (id: string) => group.members.find((x) => x.id === id)?.name ?? '?'
  return (
    <section aria-labelledby="expenses-title" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="expenses-title" className="text-lg font-semibold">{m.expenses.title}</h2>
        <button type="button" className={primaryClass} onClick={onAdd}><Plus size={16} aria-hidden="true" />{m.expenses.add}</button>
      </div>
      {expenses.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-muted">{m.expenses.empty}</p>
      ) : (
        <ul className="tape rounded-xl border border-line bg-surface" data-testid="expenses">
          {expenses.map((e) => {
            const receiver = Object.keys(e.shares)[0]
            const title = e.kind === 'payment' ? m.expenses.payment(name(e.paidBy), name(receiver)) : e.description
            return (
              <li key={e.id} className="flex items-center gap-3 p-3 sm:p-4" data-testid="expense" data-kind={e.kind}>
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-raised text-accent" aria-hidden="true">
                  {e.kind === 'payment' ? <HandCoins size={18} /> : <Users size={18} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold">{title}{e.kind === 'payment' && <span className="sr-only"> ({m.expenses.paymentLabel})</span>}</p>
                  <p className="text-sm text-muted">
                    {formatDate(e.date, m.locale)}
                    {e.kind === 'expense' && ` · ${m.expenses.paidBy(name(e.paidBy))} · ${m.expenses.split(Object.keys(e.shares).length)}`}
                  </p>
                </div>
                <p className="money shrink-0 font-semibold">{money(e.amount, group.currency, m.locale)}</p>
                <button type="button" className={`${buttonClass} px-2.5`} aria-label={m.expenses.delete(title)} onClick={() => onDelete(e)}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function BalancesPanel({ group, expenses, onRecord }: { group: Group; expenses: Expense[]; onRecord: (t: Transfer) => void }) {
  const { m } = useI18n()
  const net = balances(group.members.map((x) => x.id), expenses)
  const transfers = suggestTransfers(net)
  const name = (id: string) => group.members.find((x) => x.id === id)?.name ?? '?'
  const fmt = (v: number) => money(v, group.currency, m.locale)
  return (
    <div className="grid gap-6">
      <section aria-labelledby="balances-title" className="grid gap-3">
        <h2 id="balances-title" className="text-lg font-semibold">{m.balances.title}</h2>
        {expenses.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-6 text-center text-muted">{m.balances.empty}</p>
        ) : (
          <ul className="tape rounded-xl border border-line bg-surface" data-testid="balances">
            {group.members.map((x) => {
              const v = net[x.id] ?? 0
              return (
                <li key={x.id} className="flex items-center justify-between gap-3 p-3 sm:p-4" data-testid="balance" data-member={x.name}>
                  <span className="min-w-0 break-words font-semibold">{x.name}</span>
                  <span className={`money text-right font-semibold ${v > 0 ? 'text-credit' : v < 0 ? 'text-debt' : 'text-muted'}`}>
                    <span className="text-sm font-normal">{v > 0 ? m.balances.owed : v < 0 ? m.balances.owes : m.balances.even}</span>
                    {v !== 0 && <> {fmt(Math.abs(v))}</>}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      {expenses.length > 0 && (
        <section aria-labelledby="settle-title" className="grid gap-3">
          <h2 id="settle-title" className="text-lg font-semibold">{m.balances.settleTitle}</h2>
          {transfers.length === 0 ? (
            <p className="text-credit" data-testid="settled">{m.balances.settled}</p>
          ) : (
            <>
              <p className="text-sm text-muted">{m.balances.note}</p>
              <ul className="tape rounded-xl border border-line bg-surface" data-testid="transfers">
                {transfers.map((t) => (
                  <li key={`${t.from}-${t.to}`} className="flex flex-wrap items-center gap-3 p-3 sm:p-4" data-testid="transfer">
                    <ArrowRight size={18} className="shrink-0 text-accent" aria-hidden="true" />
                    <p className="min-w-0 flex-1 break-words">{m.balances.transfer(name(t.from), name(t.to))}</p>
                    <p className="money font-semibold">{fmt(t.amount)}</p>
                    <button type="button" className={buttonClass} onClick={() => onRecord(t)}>{m.balances.record}</button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  )
}

export function MembersPanel({ group, expenses, onAdd, onRemove }: { group: Group; expenses: Expense[]; onAdd: (name: string) => Promise<string | null>; onRemove: (id: string) => Promise<string | null> }) {
  const { m } = useI18n()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const used = new Set(expenses.flatMap((e) => [e.paidBy, ...Object.keys(e.shares)]))

  async function add(e: FormEvent) {
    e.preventDefault()
    const failure = await onAdd(name)
    setError(failure)
    if (!failure) setName('')
  }

  return (
    <section aria-labelledby="members-title" className="grid gap-3">
      <h2 id="members-title" className="text-lg font-semibold">{m.members.title}</h2>
      <ul className="tape rounded-xl border border-line bg-surface" data-testid="members">
        {group.members.map((x) => (
          <li key={x.id} className="flex items-center gap-3 p-3 sm:p-4">
            <span className="min-w-0 flex-1 break-words font-semibold">{x.name}</span>
            {used.has(x.id) ? (
              <span className="text-sm text-muted">{m.members.inUse}</span>
            ) : (
              <button type="button" className={`${buttonClass} px-2.5`} aria-label={m.members.remove(x.name)} onClick={async () => setError(await onRemove(x.id))}>
                <Trash2 size={16} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {group.members.length < MAX_MEMBERS ? (
        <form onSubmit={add} className="flex flex-wrap items-end gap-2" noValidate>
          <label className="grid min-w-[12rem] flex-1 gap-1 text-sm font-semibold">
            {m.members.name}
            <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoComplete="off" />
          </label>
          <button type="submit" className={primaryClass}><Plus size={16} aria-hidden="true" />{m.members.add}</button>
        </form>
      ) : (
        <p className="text-sm text-muted">{m.members.limit}</p>
      )}
      <p className="text-sm text-muted">{m.members.removeHint}</p>
      {error && <p className={errorClass} role="alert">{error}</p>}
    </section>
  )
}
