import { Plus, X } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { today } from '../lib/format.ts'
import { useI18n } from '../lib/i18n.ts'
import { CURRENCIES, decimals, formatMoney, parseAmount, toInput } from '../lib/money.ts'
import { MAX_MEMBERS } from '../lib/rules.ts'
import { splitEqual } from '../lib/split.ts'
import type { Group } from '../lib/types.ts'
import type { ExpenseInput } from '../lib/repository.ts'
import { buttonClass, errorClass, fieldClass, labelClass, primaryClass } from './Modal.tsx'

type Submit<T extends unknown[]> = (...args: T) => Promise<string | null>

function FormShell({ onSubmit, onCancel, submit, error, pending, children }: { onSubmit: (e: FormEvent) => void; onCancel: () => void; submit: string; error: string | null; pending: boolean; children: ReactNode }) {
  const { m } = useI18n()
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      {children}
      {error && <p className={errorClass} role="alert">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={buttonClass} onClick={onCancel}>{m.cancel}</button>
        <button type="submit" className={primaryClass} disabled={pending}>{submit}</button>
      </div>
    </form>
  )
}

export function GroupForm({ onCreate, onClose }: { onCreate: Submit<[string, string, string[]]>; onClose: () => void }) {
  const { m, lang } = useI18n()
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState(lang === 'es' ? 'CLP' : 'USD')
  const [people, setPeople] = useState(['', ''])
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setPending(true)
    const failure = await onCreate(name, currency, people.filter((p) => p.trim() !== ''))
    setPending(false)
    if (failure) setError(failure)
    else onClose()
  }

  return (
    <FormShell onSubmit={submit} onCancel={onClose} submit={m.groupDialog.create} error={error} pending={pending}>
      <label className={labelClass}>
        {m.groupDialog.name}
        <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" />
      </label>
      <label className={labelClass}>
        {m.groupDialog.currency}
        <select className={fieldClass} value={currency} onChange={(e) => setCurrency(e.target.value)}>
          {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">{m.groupDialog.people}</legend>
        {people.map((person, i) => (
          <div key={i} className="flex gap-2">
            <input className={fieldClass} aria-label={m.groupDialog.person(i + 1)} value={person} maxLength={30} autoComplete="off" onChange={(e) => setPeople(people.map((p, j) => (j === i ? e.target.value : p)))} />
            {people.length > 2 && (
              <button type="button" className={buttonClass} aria-label={m.groupDialog.removePerson(i + 1)} onClick={() => setPeople(people.filter((_, j) => j !== i))}>
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
        {people.length < MAX_MEMBERS && (
          <button type="button" className={`${buttonClass} justify-self-start`} onClick={() => setPeople([...people, ''])}>
            <Plus size={16} aria-hidden="true" />{m.groupDialog.addPerson}
          </button>
        )}
        <p className="text-sm text-muted">{m.groupDialog.hint}</p>
      </fieldset>
    </FormShell>
  )
}

function shareValue(text: string, currency: string): number | null {
  return text.trim() === '' ? 0 : parseAmount(text, currency)
}

export function ExpenseForm({ group, expenseCount, onAdd, onClose }: { group: Group; expenseCount: number; onAdd: Submit<[ExpenseInput]>; onClose: () => void }) {
  const { m, lang } = useI18n()
  const [description, setDescription] = useState('')
  const [amountText, setAmountText] = useState('')
  const [paidBy, setPaidBy] = useState(group.members[0]?.id ?? '')
  const [date, setDate] = useState(today())
  const [mode, setMode] = useState<'equal' | 'custom'>('equal')
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(group.members.map((x) => x.id)))
  const [custom, setCustom] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const bad = m.errors.amount(decimals(group.currency))
  const fmt = (minor: number) => formatMoney(minor, group.currency, m.locale)

  const total = parseAmount(amountText, group.currency)
  const assigned = group.members.reduce((sum, x) => sum + (shareValue(custom[x.id] ?? '', group.currency) ?? 0), 0)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (total === null) return setError(bad)
    let shares: Record<string, number> = {}
    if (mode === 'equal') {
      shares = splitEqual(total, group.members.filter((x) => chosen.has(x.id)).map((x) => x.id), expenseCount)
    } else {
      for (const x of group.members) {
        const value = shareValue(custom[x.id] ?? '', group.currency)
        if (value === null) return setError(bad)
        if (value > 0) shares[x.id] = value
      }
    }
    setPending(true)
    const failure = await onAdd({ kind: 'expense', description, amount: total, paidBy, shares, date })
    setPending(false)
    if (failure) setError(failure)
    else onClose()
  }

  return (
    <FormShell onSubmit={submit} onCancel={onClose} submit={m.expenseDialog.add} error={error} pending={pending}>
      <label className={labelClass}>
        {m.expenseDialog.description}
        <input className={fieldClass} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={80} autoComplete="off" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>
          {m.expenseDialog.amount} ({group.currency})
          <input className={`${fieldClass} money`} inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} autoComplete="off" placeholder={toInput(0, group.currency)} />
        </label>
        <label className={labelClass}>
          {m.expenseDialog.date}
          <input className={fieldClass} type="date" value={date} min="2000-01-01" max="2100-12-31" onChange={(e) => setDate(e.target.value)} lang={lang} />
        </label>
      </div>
      <label className={labelClass}>
        {m.expenseDialog.paidBy}
        <select className={fieldClass} value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
          {group.members.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">{m.expenseDialog.splitBetween}</legend>
        <div className="flex flex-wrap gap-2">
          {(['equal', 'custom'] as const).map((value) => (
            <label key={value} className={`${buttonClass} cursor-pointer ${mode === value ? 'border-accent bg-surface' : ''}`}>
              <input type="radio" name="split-mode" className="sr-only" checked={mode === value} onChange={() => setMode(value)} />
              {m.expenseDialog[value]}
            </label>
          ))}
        </div>
        {mode === 'equal' ? (
          <>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {group.members.map((x) => (
                <label key={x.id} className="flex min-h-10 items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={chosen.has(x.id)} onChange={(e) => setChosen((prev) => { const next = new Set(prev); if (e.target.checked) next.add(x.id); else next.delete(x.id); return next })} />
                  {x.name}
                </label>
              ))}
            </div>
            <p className="text-sm text-muted">{m.expenseDialog.equalNote}</p>
          </>
        ) : (
          <>
            <div className="grid gap-2">
              {group.members.map((x) => (
                <label key={x.id} className="grid grid-cols-[1fr_8rem] items-center gap-2 text-sm">
                  <span>{x.name}<span className="sr-only"> — {m.expenseDialog.shareOf(x.name)}</span></span>
                  <input className={`${fieldClass} money`} inputMode="decimal" aria-label={m.expenseDialog.shareOf(x.name)} value={custom[x.id] ?? ''} onChange={(e) => setCustom({ ...custom, [x.id]: e.target.value })} autoComplete="off" placeholder={toInput(0, group.currency)} />
                </label>
              ))}
            </div>
            {total !== null && (
              <output className={`text-sm ${assigned === total ? 'text-credit' : 'text-debt'}`} data-testid="assigned">
                {assigned === total ? m.expenseDialog.even : assigned < total ? m.expenseDialog.remaining(fmt(total - assigned)) : m.expenseDialog.over(fmt(assigned - total))}
              </output>
            )}
          </>
        )}
      </fieldset>
    </FormShell>
  )
}

export function PaymentForm({ group, initial, onAdd, onClose }: { group: Group; initial?: { from: string; to: string; amount: number }; onAdd: Submit<[ExpenseInput]>; onClose: () => void }) {
  const { m, lang } = useI18n()
  const [from, setFrom] = useState(initial?.from ?? group.members[0]?.id ?? '')
  const [to, setTo] = useState(initial?.to ?? group.members[1]?.id ?? '')
  const [amountText, setAmountText] = useState(initial ? toInput(initial.amount, group.currency) : '')
  const [date, setDate] = useState(today())
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const amount = parseAmount(amountText, group.currency)
    if (amount === null) return setError(m.errors.amount(decimals(group.currency)))
    setPending(true)
    const failure = await onAdd({ kind: 'payment', description: '', amount, paidBy: from, shares: { [to]: amount }, date })
    setPending(false)
    if (failure) setError(failure)
    else onClose()
  }

  const people = group.members.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)
  return (
    <FormShell onSubmit={submit} onCancel={onClose} submit={m.paymentDialog.add} error={error} pending={pending}>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>{m.paymentDialog.from}<select className={fieldClass} value={from} onChange={(e) => setFrom(e.target.value)}>{people}</select></label>
        <label className={labelClass}>{m.paymentDialog.to}<select className={fieldClass} value={to} onChange={(e) => setTo(e.target.value)}>{people}</select></label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>{m.paymentDialog.amount} ({group.currency})<input className={`${fieldClass} money`} inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} autoComplete="off" /></label>
        <label className={labelClass}>{m.paymentDialog.date}<input className={fieldClass} type="date" value={date} min="2000-01-01" max="2100-12-31" onChange={(e) => setDate(e.target.value)} lang={lang} /></label>
      </div>
    </FormShell>
  )
}

export function ConfirmForm({ body, confirm, onConfirm, onClose }: { body: string; confirm: string; onConfirm: () => Promise<string | null>; onClose: () => void }) {
  const { m } = useI18n()
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setPending(true)
    const failure = await onConfirm()
    setPending(false)
    if (failure) setError(failure)
    else onClose()
  }
  return (
    <form onSubmit={submit} className="grid gap-4">
      <p>{body}</p>
      {error && <p className={errorClass} role="alert">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={buttonClass} onClick={onClose}>{m.cancel}</button>
        <button type="submit" className="inline-flex min-h-10 items-center justify-center rounded-lg bg-debt px-4 text-sm font-semibold text-bg hover:brightness-110 disabled:opacity-50" disabled={pending}>{confirm}</button>
      </div>
    </form>
  )
}
