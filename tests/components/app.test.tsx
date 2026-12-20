import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Root } from '../../src/Root.tsx'

type User = ReturnType<typeof userEvent.setup>

beforeEach(() => {
  window.location.hash = ''
  vi.restoreAllMocks()
})

async function setup() {
  const user = userEvent.setup()
  const utils = render(<Root />)
  await screen.findByRole('heading', { name: 'Your groups' })
  return { user, ...utils }
}

async function createGroup(user: User, name: string, people: string[], currency = 'USD') {
  await user.click(screen.getByRole('button', { name: 'New group' }))
  const dialog = await screen.findByRole('dialog', { name: 'New group' })
  const d = within(dialog)
  await user.type(d.getByLabelText('Group name'), name)
  await user.selectOptions(d.getByLabelText('Currency'), currency)
  for (let i = 0; i < people.length; i++) {
    if (i >= 2) await user.click(d.getByRole('button', { name: 'Add person' }))
    await user.type(d.getByLabelText(`Person ${i + 1}`), people[i])
  }
  await user.click(d.getByRole('button', { name: 'Create group' }))
}

async function addExpense(user: User, description: string, amount: string) {
  await user.click(screen.getByRole('button', { name: 'Add expense' }))
  const dialog = await screen.findByRole('dialog', { name: 'Add expense' })
  const d = within(dialog)
  await user.type(d.getByLabelText('What was it for?'), description)
  await user.type(d.getByLabelText(/^Amount/), amount)
  return d
}

const openTab = (user: User, name: string) => user.click(screen.getByRole('tab', { name }))
const balance = (name: string) => screen.getByTestId('balances').querySelector(`[data-member="${name}"]`)!.textContent

describe('groups', () => {
  it('starts empty with an invitation, and nothing invented', async () => {
    await setup()
    expect(screen.getByText(/No groups yet/)).toBeTruthy()
    expect(screen.queryByTestId('groups')).toBeNull()
    expect(screen.getByTestId('mode').textContent).toMatch(/Local mode/)
  })

  it('creates a group and opens it', async () => {
    const { user } = await setup()
    await createGroup(user, 'Trip to Rome', ['Ana', 'Beto', 'Caro'], 'EUR')
    expect(await screen.findByRole('heading', { name: 'Trip to Rome' })).toBeTruthy()
    expect(screen.getByText(/3 people · EUR/)).toBeTruthy()
    expect(window.location.hash).toMatch(/^#\/g\//)
    expect(screen.getByText(/No expenses yet/)).toBeTruthy()
  })

  it('explains why a group cannot be created', async () => {
    const { user } = await setup()
    await createGroup(user, 'Trip', ['Ana', 'ana'])
    expect((await screen.findByRole('alert')).textContent).toMatch(/same name/)
    await user.clear(screen.getByLabelText('Person 2'))
    await user.click(screen.getByRole('button', { name: 'Create group' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/between 2 and 12/)
  })

  it('loads a clearly marked example and shows the right balances', async () => {
    const { user } = await setup()
    await user.click(screen.getByRole('button', { name: 'Load example group' }))
    expect(await screen.findByRole('heading', { name: 'Example: weekend trip' })).toBeTruthy()
    expect(screen.getAllByTestId('expense')).toHaveLength(5)
    await openTab(user, 'Balances')
    expect(balance('Ana')).toBe('Anais owed $78.38')
    expect(balance('Beto')).toBe('Betoowes $30.13')
    expect(balance('Caro')).toBe('Caroowes $71.63')
    expect(balance('Dani')).toBe('Daniis owed $23.38')
    const transfers = screen.getAllByTestId('transfer').map((t) => t.textContent)
    expect(transfers).toHaveLength(3)
    expect(transfers[0]).toContain('Caro pays Ana')
    expect(transfers[0]).toContain('$71.63')
    await user.click(screen.getByRole('link', { name: 'All groups' }))
    expect(await screen.findByText(/example group is invented/)).toBeTruthy()
  })

  it('deletes a group after confirmation', async () => {
    const { user } = await setup()
    await createGroup(user, 'Gone soon', ['Ana', 'Beto'])
    await screen.findByRole('heading', { name: 'Gone soon' })
    await user.click(screen.getByRole('button', { name: 'Delete group' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete this group?' })
    expect(dialog.textContent).toContain('Gone soon')
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await screen.findByRole('heading', { name: 'Your groups' })
    expect(screen.getByText(/No groups yet/)).toBeTruthy()
  })

  it('keeps groups across a reload', async () => {
    const first = await setup()
    await createGroup(first.user, 'Kept', ['Ana', 'Beto'])
    await screen.findByRole('heading', { name: 'Kept' })
    first.unmount()
    window.location.hash = ''
    await setup()
    expect(screen.getByText('Kept')).toBeTruthy()
  })
})

describe('expenses', () => {
  async function trip(user: User) {
    await createGroup(user, 'Trip', ['Ana', 'Beto'])
    await screen.findByRole('heading', { name: 'Trip' })
  }

  it('splits equally, gives the odd cent to the first person and updates the balances', async () => {
    const { user } = await setup()
    await trip(user)
    const d = await addExpense(user, 'Dinner', '10.01')
    await user.click(d.getByRole('button', { name: 'Add expense' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add expense' })).toBeNull())
    const row = screen.getByTestId('expense')
    expect(row.textContent).toContain('Dinner')
    expect(row.textContent).toContain('$10.01')
    expect(row.textContent).toContain('Paid by Ana')
    expect(row.textContent).toContain('split between 2')
    await openTab(user, 'Balances')
    expect(balance('Ana')).toBe('Anais owed $5.00')
    expect(balance('Beto')).toBe('Betoowes $5.00')
  })

  it('splits only between the chosen people', async () => {
    const { user } = await setup()
    await createGroup(user, 'Trip', ['Ana', 'Beto', 'Caro'])
    await screen.findByRole('heading', { name: 'Trip' })
    const d = await addExpense(user, 'Taxi', '9')
    await user.click(d.getByRole('checkbox', { name: 'Caro' }))
    await user.click(d.getByRole('button', { name: 'Add expense' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add expense' })).toBeNull())
    expect(screen.getByTestId('expense').textContent).toContain('split between 2')
    await openTab(user, 'Balances')
    expect(balance('Caro')).toBe('Carois settled')
  })

  it('splits by amounts, showing what is left to assign, and refuses a wrong total', async () => {
    const { user } = await setup()
    await trip(user)
    const d = await addExpense(user, 'Tickets', '100')
    await user.click(d.getByRole('radio', { name: 'By amounts' }))
    await user.type(d.getByLabelText('Amount for Ana'), '60')
    expect(d.getByTestId('assigned').textContent).toBe('$40.00 left to assign')
    await user.click(d.getByRole('button', { name: 'Add expense' }))
    expect((await d.findByRole('alert')).textContent).toMatch(/must add up/)
    await user.type(d.getByLabelText('Amount for Beto'), '45')
    expect(d.getByTestId('assigned').textContent).toBe('$5.00 over the total')
    await user.clear(d.getByLabelText('Amount for Beto'))
    await user.type(d.getByLabelText('Amount for Beto'), '40')
    expect(d.getByTestId('assigned').textContent).toBe('Matches the total')
    await user.click(d.getByRole('button', { name: 'Add expense' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add expense' })).toBeNull())
    await openTab(user, 'Balances')
    expect(balance('Ana')).toBe('Anais owed $40.00')
    expect(balance('Beto')).toBe('Betoowes $40.00')
  })

  it('says what is wrong with the amount or the description', async () => {
    const { user } = await setup()
    await trip(user)
    const d = await addExpense(user, 'Lunch', '12.345')
    await user.click(d.getByRole('button', { name: 'Add expense' }))
    expect((await d.findByRole('alert')).textContent).toMatch(/up to 2 decimals/)
    await user.clear(d.getByLabelText(/^Amount/))
    await user.type(d.getByLabelText(/^Amount/), '12.34')
    await user.clear(d.getByLabelText('What was it for?'))
    await user.click(d.getByRole('button', { name: 'Add expense' }))
    expect((await d.findByRole('alert')).textContent).toMatch(/Describe the expense/)
    await user.click(d.getByRole('checkbox', { name: 'Ana' }))
    await user.click(d.getByRole('checkbox', { name: 'Beto' }))
    await user.type(d.getByLabelText('What was it for?'), 'Lunch')
    await user.click(d.getByRole('button', { name: 'Add expense' }))
    expect((await d.findByRole('alert')).textContent).toMatch(/at least one person/)
  })

  it('does not accept decimals in a currency without them', async () => {
    const { user } = await setup()
    await createGroup(user, 'Viaje', ['Ana', 'Beto'], 'CLP')
    await screen.findByRole('heading', { name: 'Viaje' })
    const d = await addExpense(user, 'Bus', '1500.5')
    await user.click(d.getByRole('button', { name: 'Add expense' }))
    expect((await d.findByRole('alert')).textContent).toMatch(/whole amount/)
  })

  it('deletes an entry after confirmation and recalculates', async () => {
    const { user } = await setup()
    await user.click(screen.getByRole('button', { name: 'Load example group' }))
    await screen.findByRole('heading', { name: 'Example: weekend trip' })
    await user.click(screen.getByRole('button', { name: 'Delete Cabin' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete this entry?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.getAllByTestId('expense')).toHaveLength(4))
    expect(screen.queryByText('Cabin')).toBeNull()
  })

  it('records a suggested payment and the group ends up settled', async () => {
    const { user } = await setup()
    await trip(user)
    const d = await addExpense(user, 'Dinner', '20')
    await user.click(d.getByRole('button', { name: 'Add expense' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add expense' })).toBeNull())
    await openTab(user, 'Balances')
    expect(screen.getByTestId('transfer').textContent).toContain('Beto pays Ana')
    await user.click(screen.getByRole('button', { name: 'Record payment' }))
    const dialog = await screen.findByRole('dialog', { name: 'Record payment' })
    expect(within(dialog).getByLabelText(/^Amount/)).toHaveProperty('value', '10.00')
    await user.click(within(dialog).getByRole('button', { name: 'Record payment' }))
    await waitFor(() => expect(screen.getByTestId('settled')).toBeTruthy())
    expect(balance('Ana')).toContain('settled')
    await openTab(user, 'Expenses')
    expect(screen.getAllByTestId('expense').map((e) => e.dataset.kind).sort()).toEqual(['expense', 'payment'])
    expect(screen.getByText('Beto paid Ana')).toBeTruthy()
  })

  it('refuses a payment from someone to themselves', async () => {
    const { user } = await setup()
    await trip(user)
    const d = await addExpense(user, 'Dinner', '20')
    await user.click(d.getByRole('button', { name: 'Add expense' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add expense' })).toBeNull())
    await openTab(user, 'Balances')
    await user.click(screen.getByRole('button', { name: 'Record payment' }))
    const dialog = await screen.findByRole('dialog', { name: 'Record payment' })
    await user.selectOptions(within(dialog).getByLabelText('Paid to'), 'Beto')
    await user.click(within(dialog).getByRole('button', { name: 'Record payment' }))
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/two different people/)
  })
})

describe('people', () => {
  it('adds a person, and only lets go of people without expenses', async () => {
    const { user } = await setup()
    await createGroup(user, 'Trip', ['Ana', 'Beto'])
    await screen.findByRole('heading', { name: 'Trip' })
    const d = await addExpense(user, 'Dinner', '10')
    await user.click(d.getByRole('button', { name: 'Add expense' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add expense' })).toBeNull())
    await openTab(user, 'People')
    await user.type(screen.getByLabelText('Name'), 'Caro')
    await user.click(screen.getByRole('button', { name: 'Add person' }))
    expect(await screen.findByText('Caro')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Remove Ana' })).toBeNull()
    expect(screen.getAllByText(/Appears in an expense/)).toHaveLength(2)
    await user.type(screen.getByLabelText('Name'), 'caro')
    await user.click(screen.getByRole('button', { name: 'Add person' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/same name/)
    await user.click(screen.getByRole('button', { name: 'Remove Caro' }))
    await waitFor(() => expect(screen.queryByText('Caro')).toBeNull())
  })
})

describe('shell', () => {
  it('shows a group that does not exist as not found', async () => {
    window.location.hash = '#/g/nope'
    render(<Root />)
    expect(await screen.findByText(/does not exist/)).toBeTruthy()
  })

  it('warns visibly when the browser refuses to save', async () => {
    const { user } = await setup()
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await user.click(screen.getByRole('button', { name: 'New group' }))
    const dialog = await screen.findByRole('dialog', { name: 'New group' })
    await user.type(within(dialog).getByLabelText('Group name'), 'X')
    await user.type(within(dialog).getByLabelText('Person 1'), 'A')
    await user.type(within(dialog).getByLabelText('Person 2'), 'B')
    await user.click(within(dialog).getByRole('button', { name: 'Create group' }))
    try {
      expect((await screen.findAllByRole('alert')).some((a) => /refused to save/.test(a.textContent ?? ''))).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })

  it('switches to Spanish and remembers it', async () => {
    const { user } = await setup()
    await user.click(screen.getByRole('button', { name: 'ES' }))
    expect(await screen.findByRole('heading', { name: 'Tus grupos' })).toBeTruthy()
    expect(localStorage.getItem('splitmini.lang')).toBe('es')
    expect(document.documentElement.lang).toBe('es')
  })
})
