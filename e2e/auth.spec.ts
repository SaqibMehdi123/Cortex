import { expect, test } from '@playwright/test'

// The full account journey with a fresh user: signup, email verification
// (dev fallback, the code travels in the URL), sign in, and the workspace
// greeting. A unique email per run keeps this repeatable against a shared QA
// database.

const uniqueEmail = () => `e2e-${Date.now()}-${Math.floor(Math.random() * 1000)}@cortex.test`

test('signup, verify, sign in, land in the workspace', async ({ page }) => {
  const email = uniqueEmail()

  // ── signup ──
  await page.goto('/signup')
  await page.getByLabel('Name').fill('E2E Runner')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('e2e-password-1')
  await page.getByRole('button', { name: 'Create account' }).click()

  // ── verify: dev fallback carries the 6-digit code in the URL ──
  await page.waitForURL(/\/verify\?/, { timeout: 30_000 })
  const url = new URL(page.url())
  const devCode = url.searchParams.get('dev')
  if (devCode) {
    await page.getByLabel('Verification code').fill(devCode)
  } else {
    // No dev param: read it from the on-page dev fallback banner instead.
    const banner = page.getByText(/your code/i)
    const text = await banner.textContent()
    const match = text?.match(/\b(\d{6})\b/)
    expect(match, 'expected a dev fallback code in the URL or on the page').toBeTruthy()
    await page.getByLabel('Verification code').fill(match![1])
  }
  await page.getByRole('button', { name: 'Verify & continue' }).click()

  // ── sign in with the new account ──
  await page.waitForURL(/\/(login|verify)/, { timeout: 30_000 })
  if (page.url().includes('/verify')) {
    // The verification success screen can keep the user on /verify until they
    // click through; both routes lead back to /login.
    await page.goto('/login')
  }
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('e2e-password-1')
  await page.getByRole('button', { name: 'Sign in' }).click()

  // ── the workspace ──
  await page.waitForURL(/\/app/, { timeout: 30_000 })
  await expect(page.getByText(/Good (morning|afternoon|evening)/)).toBeVisible({ timeout: 30_000 })
})
