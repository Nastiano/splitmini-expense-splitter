// Takes the README screenshots from the production build served by `npm run preview`.
// They show the invented example group that the visitor loads with one button.
import { chromium, devices } from '@playwright/test'

const URL = 'http://127.0.0.1:4187/splitmini-expense-splitter/'
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH })

async function shoot(context, file, tab, fullPage) {
  const page = await context.newPage()
  await page.goto(URL)
  await page.getByRole('button', { name: 'Load example group' }).click()
  await page.getByRole('tab', { name: tab }).waitFor()
  await page.getByRole('tab', { name: tab }).click()
  await page.getByTestId(tab === 'Balances' ? 'transfers' : 'expenses').waitFor()
  await page.waitForTimeout(500)
  await page.screenshot({ path: file, fullPage })
  await page.close()
}

const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' })
await shoot(desktop, 'docs/screenshot.png', 'Balances', false)
const phone = await browser.newContext({ ...devices['iPhone 17'], colorScheme: 'light' })
await shoot(phone, 'docs/screenshot-phone.png', 'Expenses', true)
await browser.close()
