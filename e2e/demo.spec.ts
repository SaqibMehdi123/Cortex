import { expect, test } from '@playwright/test'

// The demo surfaces: the landing hero button, the login page card, and the
// one-click session. The demo account must be seeded before this suite runs
// (GET /api/cron/reset-demo with the cron secret, done by the runner).

test.describe('demo entry points', () => {
  test('landing hero "Try the demo" opens a filled workspace', async ({ page }) => {
    await page.goto('/')
    const demo = page.getByRole('button', { name: 'Try the demo' })
    await expect(demo).toBeVisible()
    await demo.click()
    await page.waitForURL(/\/app/, { timeout: 30_000 })
    await expect(page.getByText(/Good (morning|afternoon|evening)/)).toBeVisible({ timeout: 30_000 })
    // The seeded demo content is actually there, not an empty shell. The
    // title appears twice on the Library screen (hero button + card), take the first.
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('button', { name: 'Library' })
      .click()
    await expect(page.getByText('How to study so it sticks').first()).toBeVisible({ timeout: 30_000 })
  })

  test('login page offers the demo too', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByText('Just exploring? No account needed.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Try the demo' }).first()).toBeVisible()
  })
})
