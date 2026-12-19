import { expect, test } from '@playwright/test'

// Task detail popup on the Plans view (mobile bottom sheet + desktop dialog).
// The row keeps only checkbox, priority dot, title and due date on phones;
// tapping it opens the full detail popup with every action inside. Desktop
// keeps the hover icons and gets the same details as a centered dialog.

const nav = (page: import('@playwright/test').Page) =>
  page.getByRole('navigation', { name: 'Main' })

async function openSeededPlans(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    localStorage.setItem('cortex-ui', JSON.stringify({ state: { view: 'plans' }, version: 0 }))
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill(process.env.E2E_EMAIL || 'e2e@cortex.test')
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD || 'e2e-password-1')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(/\/app/, { timeout: 30_000 })
  const row = page.locator('div[role="button"][aria-label^="Task details:"]').filter({ hasText: 'Scaling Laws' }).first()
  await row.waitFor({ timeout: 30_000 })
  return row
}

test.describe(() => {
  test('plans: tapping a task row opens the detail dialog (desktop)', async ({ page }) => {
    const row = await openSeededPlans(page)

    // hover icons stay on desktop
    await expect(row.getByRole('button', { name: /Pomodoro on/ })).toHaveCount(1)
    await expect(row.getByRole('button', { name: 'Snooze to tomorrow' })).toHaveCount(1)

    await row.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Read "Scaling Laws for Precision"')
    for (const label of ['Status', 'Priority', 'Due', 'Estimate']) {
      await expect(dialog.getByText(label, { exact: true })).toBeVisible()
    }
    // status-agnostic: earlier specs may have toggled the seeded task
    await expect(dialog.getByRole('button', { name: /Mark as done|Reopen task/ })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Snooze to tomorrow' })).toBeVisible()
  })

  test('plans: phone rows hide the icons and open a bottom sheet', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    const row = await openSeededPlans(page)

    // the three inline icons are gone at phone width; the row keeps the date
    await expect(row.getByRole('button', { name: /Pomodoro on/ })).toBeHidden()
    await expect(row.getByRole('button', { name: 'Snooze to tomorrow' })).toBeHidden()
    await expect(row).toContainText(/[A-Z][a-z]{2} \d{1,2}/)

    await row.click()
    const sheet = page.locator('[data-vaul-drawer]').first()
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText('Read "Scaling Laws for Precision"')
    await expect(sheet.getByText('Status', { exact: true })).toBeVisible()
    await expect(sheet.getByRole('button', { name: /Mark as done|Reopen task/ })).toBeVisible()
  })
})
