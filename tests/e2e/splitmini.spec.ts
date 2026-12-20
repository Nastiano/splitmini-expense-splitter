import { expect, test, type Page } from '@playwright/test'

function trackErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  return errors
}

const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)

async function createGroup(page: Page, name: string, people: string[], currency = 'USD') {
  await page.getByRole('button', { name: 'New group' }).click()
  const dialog = page.getByRole('dialog', { name: 'New group' })
  await dialog.getByLabel('Group name').fill(name)
  await dialog.getByLabel('Currency').selectOption(currency)
  for (let i = 0; i < people.length; i++) {
    if (i >= 2) await dialog.getByRole('button', { name: 'Add person' }).click()
    await dialog.getByLabel(`Person ${i + 1}`, { exact: true }).fill(people[i])
  }
  await dialog.getByRole('button', { name: 'Create group' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
}

test('a whole trip: create a group, add expenses, read the balances and settle up', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('./')
  await expect(page.getByText(/No groups yet/)).toBeVisible()
  await createGroup(page, 'Mountain weekend', ['Ana', 'Beto', 'Caro'])

  await page.getByRole('button', { name: 'Add expense' }).click()
  let dialog = page.getByRole('dialog', { name: 'Add expense' })
  await dialog.getByLabel('What was it for?').fill('Cabin')
  await dialog.getByLabel(/^Amount/).fill('90')
  await dialog.getByRole('button', { name: 'Add expense' }).click()
  await expect(page.getByTestId('expense')).toHaveCount(1)

  await page.getByRole('button', { name: 'Add expense' }).click()
  dialog = page.getByRole('dialog', { name: 'Add expense' })
  await dialog.getByLabel('What was it for?').fill('Food')
  await dialog.getByLabel(/^Amount/).fill('30')
  await dialog.getByLabel('Paid by').selectOption({ label: 'Beto' })
  await dialog.getByRole('checkbox', { name: 'Caro' }).uncheck()
  await dialog.getByRole('button', { name: 'Add expense' }).click()
  await expect(page.getByTestId('expense')).toHaveCount(2)

  await page.getByRole('tab', { name: 'Balances' }).click()
  // Ana paid 90 and owes 30 + 15; Beto paid 30 and owes 30 + 15; Caro owes 30.
  await expect(page.locator('[data-member="Ana"]')).toContainText('is owed $45.00')
  await expect(page.locator('[data-member="Beto"]')).toContainText('owes $15.00')
  await expect(page.locator('[data-member="Caro"]')).toContainText('owes $30.00')
  await expect(page.getByTestId('transfer')).toHaveCount(2)
  await expect(page.getByTestId('transfer').first()).toContainText('Caro pays Ana')

  // Recording both suggested payments settles the group.
  for (const remaining of [1, 0]) {
    await page.getByRole('button', { name: 'Record payment' }).first().click()
    await page.getByRole('dialog', { name: 'Record payment' }).getByRole('button', { name: 'Record payment' }).click()
    await expect(page.getByTestId('transfer')).toHaveCount(remaining)
  }
  await expect(page.getByTestId('settled')).toBeVisible()
  await fits(page)
  expect(errors).toEqual([])
})

test('the example group shows real balances, and the page fits the screen', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('./')
  await page.getByRole('button', { name: 'Load example group' }).click()
  await expect(page.getByRole('heading', { name: 'Example: weekend trip' })).toBeVisible()
  await expect(page.getByTestId('expense')).toHaveCount(5)
  await fits(page)
  await page.getByRole('tab', { name: 'Balances' }).click()
  await expect(page.locator('[data-member="Caro"]')).toContainText('owes $71.63')
  await expect(page.getByTestId('transfer')).toHaveCount(3)
  await fits(page)
  await page.getByRole('tab', { name: 'People' }).click()
  await fits(page)
  expect(errors).toEqual([])
})

test('amounts that are wrong are explained, not guessed', async ({ page }) => {
  await page.goto('./')
  await createGroup(page, 'Viaje', ['Ana', 'Beto'], 'CLP')
  await page.getByRole('button', { name: 'Add expense' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add expense' })
  await dialog.getByLabel('What was it for?').fill('Bus')
  await dialog.getByLabel(/^Amount/).fill('1500.50')
  await dialog.getByRole('button', { name: 'Add expense' }).click()
  await expect(dialog.getByRole('alert')).toContainText('whole amount')
  await dialog.getByLabel(/^Amount/).fill('1500')
  await dialog.getByRole('button', { name: 'Add expense' }).click()
  await expect(page.getByTestId('expense')).toContainText('1,500')
})

test('data survives a reload, and a group can be deleted', async ({ page }) => {
  await page.goto('./')
  await createGroup(page, 'Kept', ['Ana', 'Beto'])
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Kept' })).toBeVisible()
  await page.getByRole('button', { name: 'Delete group' }).click()
  await page.getByRole('dialog', { name: 'Delete this group?' }).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText(/No groups yet/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/No groups yet/)).toBeVisible()
})

test('dark theme and Spanish apply and are remembered', async ({ page }) => {
  await page.goto('./')
  const toggle = page.getByRole('button', { name: /^Theme:/ })
  for (let i = 0; i < 3 && (await page.locator('html').getAttribute('data-theme')) !== 'dark'; i++) await toggle.click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'ES' }).click()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Tus grupos' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})
