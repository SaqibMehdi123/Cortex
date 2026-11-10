import { expect, test } from '@playwright/test'

// The full account journey with a fresh user: signup, email verification
// (dev fallback, the code travels in the URL), and the workspace greeting.
// A valid code signs the user in server-side and routes straight into the
// workspace, so the journey ends there; the plain login form is exercised
// separately by workspace.spec.ts. A unique email per run keeps this
// repeatable against a shared QA database.

const uniqueEmail = () => `e2e-${Date.now()}-${Math.floor(Math.random() * 1000)}@cortex.test`

test('signup, verify, land in the signed-in workspace', async ({ page }) => {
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
  // Verify & continue posts the code, signs the user in, and routes into
  // /app. Wait for the destination itself: the verify URL would match any
  // broader pattern instantly and a forced navigation would abort the
  // in-flight verify request.
  await page.getByRole('button', { name: 'Verify & continue' }).click()
  await page.waitForURL(/\/app/, { timeout: 30_000 })

  // ── the workspace ──
  await expect(page.getByText(/Good (morning|afternoon|evening)/)).toBeVisible({ timeout: 30_000 })
})
