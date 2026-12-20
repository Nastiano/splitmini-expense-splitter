import { ArrowLeft, FlaskConical, Plus, Trash2 } from 'lucide-react'
import { useId, useState, type KeyboardEvent } from 'react'
import { ConfirmForm, ExpenseForm, GroupForm, PaymentForm } from './components/Forms.tsx'
import { FrameBar } from './components/FrameBar.tsx'
import { Modal, buttonClass, dangerClass, primaryClass } from './components/Modal.tsx'
import { BalancesPanel, ExpensesPanel, MembersPanel } from './components/Panels.tsx'
import { ThemeToggle } from './components/ThemeToggle.tsx'
import { useSplit } from './hooks/useSplit.ts'
import { today } from './lib/format.ts'
import { useI18n } from './lib/i18n.ts'
import { money } from './lib/format.ts'
import { MAX_GROUPS } from './lib/rules.ts'
import { useSaveFailed } from './lib/saveStatus.ts'
import { splitEqual } from './lib/split.ts'
import type { Expense, Group, Transfer } from './lib/types.ts'

type Dialog =
  | { kind: 'group' }
  | { kind: 'expense' }
  | { kind: 'payment'; initial?: { from: string; to: string; amount: number } }
  | { kind: 'deleteExpense'; expense: Expense }
  | { kind: 'deleteGroup' }

const TABS = ['expenses', 'balances', 'members'] as const
type Tab = (typeof TABS)[number]

function daysAgo(n: number): string {
  return today(new Date(Date.now() - n * 86_400_000))
}

export function App() {
  const { m } = useI18n()
  const split = useSplit(m)
  const saveFailed = useSaveFailed()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [tab, setTab] = useState<Tab>('expenses')
  const id = useId()
  const { group, groups, expenses, repo } = split
  const close = () => setDialog(null)

  function onTabKey(event: KeyboardEvent) {
    const index = TABS.indexOf(tab)
    const next = event.key === 'ArrowRight' ? (index + 1) % TABS.length : event.key === 'ArrowLeft' ? (index + TABS.length - 1) % TABS.length : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : -1
    if (next < 0) return
    event.preventDefault()
    setTab(TABS[next])
    document.getElementById(`${id}-tab-${TABS[next]}`)?.focus()
  }

  // An invented group, created only when the visitor asks for it, to show how the app works.
  const loadExample = () =>
    split.act(async () => {
      const g = await repo.createGroup(m.groups.exampleName, 'USD', ['Ana', 'Beto', 'Caro', 'Dani'])
      const [ana, beto, caro, dani] = g.members.map((x) => x.id)
      const [cabin, groceries, fuel, dinner] = m.groups.exampleExpenses
      const equal = (amount: number, who: string[], offset: number) => splitEqual(amount, who, offset)
      await repo.addExpense(g.id, { kind: 'expense', description: cabin, amount: 24000, paidBy: ana, shares: equal(24000, [ana, beto, caro, dani], 0), date: daysAgo(3) })
      await repo.addExpense(g.id, { kind: 'expense', description: groceries, amount: 8650, paidBy: beto, shares: equal(8650, [ana, beto, caro, dani], 1), date: daysAgo(3) })
      await repo.addExpense(g.id, { kind: 'expense', description: fuel, amount: 6000, paidBy: caro, shares: equal(6000, [ana, caro, dani], 2), date: daysAgo(2) })
      await repo.addExpense(g.id, { kind: 'expense', description: dinner, amount: 15500, paidBy: dani, shares: { [ana]: 4000, [beto]: 5500, [caro]: 3000, [dani]: 3000 }, date: daysAgo(1) })
      await repo.addExpense(g.id, { kind: 'payment', description: '', amount: 2000, paidBy: beto, shares: { [ana]: 2000 }, date: daysAgo(0) })
      split.open(g.id)
    })

  return (
    <>
      <FrameBar />
      <div className="mx-auto grid max-w-[960px] grid-cols-[minmax(0,1fr)] gap-5 px-4 py-6 sm:px-6 sm:py-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{m.title}</h1>
            <p className="mt-1 max-w-[56ch] text-muted">{m.tagline}</p>
          </div>
          <ThemeToggle />
        </header>

        <p className="rounded-lg border border-line bg-raised px-3 py-2 text-sm text-muted" data-testid="mode">{repo.mode === 'supabase' ? m.mode.supabase : m.mode.local}</p>
        {saveFailed && <p className="rounded-lg border border-debt px-3 py-2 text-sm text-debt" role="alert">{m.storageFailed}</p>}

        {split.status === 'loading' && <output className="text-muted">{m.loading}</output>}
        {split.status === 'error' && (
          <div className="grid justify-items-start gap-3" role="alert">
            <p className="text-debt">{m.loadFailed}</p>
            <button type="button" className={buttonClass} onClick={split.retry}>{m.retry}</button>
          </div>
        )}

        {split.status === 'ready' && !split.selected && (
          <section aria-labelledby="groups-title" className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="groups-title" className="text-xl font-bold">{m.groups.title}</h2>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={buttonClass} onClick={loadExample} disabled={groups.length >= MAX_GROUPS}><FlaskConical size={16} aria-hidden="true" />{m.groups.example}</button>
                <button type="button" className={primaryClass} onClick={() => setDialog({ kind: 'group' })} disabled={groups.length >= MAX_GROUPS}><Plus size={16} aria-hidden="true" />{m.groups.new}</button>
              </div>
            </div>
            {groups.length >= MAX_GROUPS && <p className="text-sm text-muted">{m.groups.limit}</p>}
            {groups.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-8 text-center text-muted">{m.groups.empty}</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2" data-testid="groups">
                {groups.map((g) => (
                  <li key={g.id}>
                    <a href={`#/g/${g.id}`} aria-label={m.groups.open(g.name)} className="grid gap-1 rounded-xl border border-line bg-surface p-4 hover:border-accent">
                      <span className="break-words text-lg font-bold">{g.name}</span>
                      <span className="text-sm text-muted">{m.groups.members(g.members.length)} · {g.currency}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {groups.some((g) => g.name === m.groups.exampleName) && <p className="text-sm text-muted">{m.groups.exampleNote}</p>}
          </section>
        )}

        {split.status === 'ready' && split.selected && !group && (
          <div className="grid justify-items-start gap-3">
            <p>{m.group.notFound}</p>
            <a href="#/" className={buttonClass}><ArrowLeft size={16} aria-hidden="true" />{m.group.back}</a>
          </div>
        )}

        {split.status === 'ready' && group && (
          <GroupView
            group={group} expenses={expenses} tab={tab} onTab={setTab} onTabKey={onTabKey} id={id}
            onDialog={setDialog} onAddMember={(name) => split.addMember(group.id, name)} onRemoveMember={(mid) => split.removeMember(group.id, mid)}
          />
        )}
      </div>

      <Modal open={dialog?.kind === 'group'} title={m.groupDialog.title} onClose={close}>
        <GroupForm onCreate={split.createGroup} onClose={close} />
      </Modal>
      <Modal open={dialog?.kind === 'expense'} title={m.expenseDialog.title} onClose={close}>
        {group && <ExpenseForm group={group} expenseCount={expenses.length} onAdd={(input) => split.addExpense(group.id, input, group.currency)} onClose={close} />}
      </Modal>
      <Modal open={dialog?.kind === 'payment'} title={m.paymentDialog.title} onClose={close}>
        {group && dialog?.kind === 'payment' && <PaymentForm group={group} initial={dialog.initial} onAdd={(input) => split.addExpense(group.id, input, group.currency)} onClose={close} />}
      </Modal>
      <Modal open={dialog?.kind === 'deleteExpense'} title={m.expenses.deleteTitle} onClose={close}>
        {group && dialog?.kind === 'deleteExpense' && <ConfirmForm body={m.expenses.deleteBody} confirm={m.delete} onConfirm={() => split.deleteExpense(group.id, dialog.expense.id)} onClose={close} />}
      </Modal>
      <Modal open={dialog?.kind === 'deleteGroup'} title={m.group.deleteTitle} onClose={close}>
        {group && <ConfirmForm body={m.group.deleteBody(group.name)} confirm={m.delete} onConfirm={() => split.deleteGroup(group.id)} onClose={close} />}
      </Modal>
    </>
  )
}

/** The open group: header, tabs and the panel of the selected tab. Dialogs are opened by the app through `onDialog`. */
function GroupView(props: {
  group: Group; expenses: Expense[]; tab: Tab; onTab: (t: Tab) => void; onTabKey: (e: KeyboardEvent) => void; id: string
  onDialog: (d: Dialog) => void; onAddMember: (name: string) => Promise<string | null>; onRemoveMember: (id: string) => Promise<string | null>
}) {
  const { m } = useI18n()
  const total = props.expenses.filter((e) => e.kind === 'expense').reduce((sum, e) => sum + e.amount, 0)
  return (
    <div className="grid gap-5">
      <div className="grid gap-3">
        <a href="#/" className="inline-flex min-h-10 items-center gap-2 justify-self-start text-sm font-semibold text-accent hover:underline"><ArrowLeft size={16} aria-hidden="true" />{m.group.back}</a>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-words text-2xl font-extrabold">{props.group.name}</h2>
            <p className="text-muted">{m.groups.members(props.group.members.length)} · {props.group.currency} · {m.group.total}: <span className="money font-semibold text-ink">{money(total, props.group.currency, m.locale)}</span></p>
          </div>
          <button type="button" className={dangerClass} onClick={() => props.onDialog({ kind: 'deleteGroup' })}><Trash2 size={16} aria-hidden="true" />{m.group.delete}</button>
        </div>
      </div>

      <div role="tablist" aria-label={m.group.tabs.label} className="flex flex-wrap gap-1 border-b border-line">
        {TABS.map((key) => (
          <button
            key={key} id={`${props.id}-tab-${key}`} type="button" role="tab" aria-selected={props.tab === key} aria-controls={`${props.id}-panel`}
            tabIndex={props.tab === key ? 0 : -1} onClick={() => props.onTab(key)} onKeyDown={props.onTabKey}
            className={`-mb-px min-h-11 border-b-2 px-4 text-sm font-semibold ${props.tab === key ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {m.group.tabs[key]}
          </button>
        ))}
      </div>

      <div id={`${props.id}-panel`} role="tabpanel" aria-labelledby={`${props.id}-tab-${props.tab}`} className="min-w-0">
        {props.tab === 'expenses' && <ExpensesPanel group={props.group} expenses={props.expenses} onAdd={() => props.onDialog({ kind: 'expense' })} onDelete={(expense) => props.onDialog({ kind: 'deleteExpense', expense })} />}
        {props.tab === 'balances' && <BalancesPanel group={props.group} expenses={props.expenses} onRecord={(t: Transfer) => props.onDialog({ kind: 'payment', initial: t })} />}
        {props.tab === 'members' && <MembersPanel group={props.group} expenses={props.expenses} onAdd={props.onAddMember} onRemove={props.onRemoveMember} />}
      </div>
    </div>
  )
}
