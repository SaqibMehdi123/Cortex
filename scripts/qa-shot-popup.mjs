// Screenshots the task-detail popup against the local QA stack (server on
// :3000, seeded e2e account). Produces a phone bottom-sheet shot and a
// desktop dialog shot for visual review. Plain ESM, run with node.
import { chromium } from '@playwright/test'
import fs from 'node:fs'

const BASE = process.env.E2E_BASE_URL || 'http://localhost:3000'
const OUT = process.env.SHOT_DIR || '.qa-shots'

async function openPlans(page) {
  await page.addInitScript(() => {
    localStorage.setItem('cortex-ui', JSON.stringify({ state: { view: 'plans' }, version: 0 }))
  })
  await page.goto(`${BASE}/login`)
  await page.getByLabel('Email').fill(process.env.E2E_EMAIL || 'e2e@cortex.test')
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD || 'e2e-password-1')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(/\/app/, { timeout: 30_000 })
  const row = page
    .locator('div[role="button"][aria-label^="Task details:"]')
    .filter({ hasText: 'Scaling Laws' })
    .first()
  await row.waitFor({ timeout: 30_000 })
  return row
}

fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()

// 1. phone bottom sheet
{
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } })
  const row = await openPlans(page)
  await row.click()
  const sheet = page.locator('[data-vaul-drawer]').first()
  await sheet.waitFor({ timeout: 15_000 })
  await page.waitForTimeout(700) // let the slide-up animation settle
  await page.screenshot({ path: `${OUT}/sheet.png` })
  await page.close()
  console.log('phone sheet shot saved')
}

// 2. desktop dialog
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const row = await openPlans(page)
  await row.click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor({ timeout: 15_000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${OUT}/dialog.png` })
  await page.close()
  console.log('desktop dialog shot saved')
}

await browser.close()
