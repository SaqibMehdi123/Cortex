import { expect, test } from '@playwright/test'

// Workspace flows against the seeded e2e account (scripts/e2e-seed.mjs): the
// SM-2 review loop, the mindmap canvas (add + subtree delete), and the
// library reader. The session is opened the normal way: the login form.

const nav = (page: import('@playwright/test').Page) =>
  page.getByRole('navigation', { name: 'Main' })

async function openSeededWorkspace(page: import('@playwright/test').Page) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(process.env.E2E_EMAIL || 'e2e@cortex.test')
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD || 'e2e-password-1')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(/\/app/, { timeout: 30_000 })
  await expect(page.getByText(/Good (morning|afternoon|evening)/)).toBeVisible({ timeout: 30_000 })
}

test.describe(() => {
  test('flashcards: a due card reviews end to end', async ({ page }) => {
    await openSeededWorkspace(page)

    await nav(page).getByRole('button', { name: 'Flashcards' }).click()
    await expect(page.getByText(/due today|All caught up/)).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: 'Start review' }).click()
    await expect(page.getByText('Question', { exact: true })).toBeVisible({ timeout: 30_000 })

    // flip, then grade "good", the SM-2 way
    await page.getByText('tap to reveal · or press Space').click()
    await page.getByRole('button', { name: /^Good/ }).click()

    // the queue header advances
    await expect(page.getByText(/done · \d+ left/)).toBeVisible({ timeout: 30_000 })
  })

  test('mindmaps: double-click adds a node, rename it, delete it', async ({ page }) => {
    await openSeededWorkspace(page)

    await nav(page).getByRole('button', { name: 'Mindmaps' }).click()
    await expect(page.getByText('How learning works').first()).toBeVisible({ timeout: 30_000 })

    // double-click empty canvas (top-left corner, away from every node) → a
    // new root node "New idea" appears with the rename editor open
    const canvas = page.locator('svg.canvas-bg')
    await expect(canvas).toBeVisible({ timeout: 30_000 })
    await canvas.dblclick({ position: { x: 40, y: 40 }, force: true })
    await expect(page.getByText('New idea').first()).toBeVisible({ timeout: 30_000 })

    // the editor opens focused (typing must never delete a node, so the
    // Delete key is ignored while it has focus, a deliberate safety rule)
    const rename = page.getByLabel('Rename node')
    await expect(rename).toBeFocused()
    await rename.fill('E2E test node')
    await expect(page.getByText('E2E test node').first()).toBeVisible()

    // deselect, then select the node again and delete it from the toolbar.
    // The node card is a foreignObject inside the canvas svg, so force the
    // click: the hit target is the card wrapper, not the inner text span.
    await page.keyboard.press('Escape')
    await expect(page.getByLabel('Rename node')).toHaveCount(0)
    await page.getByText('E2E test node').first().click({ force: true })
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByText('E2E test node')).toHaveCount(0, { timeout: 30_000 })
  })

  test('library: the seeded document opens in the reader', async ({ page }) => {
    await openSeededWorkspace(page)

    await nav(page).getByRole('button', { name: 'Library' }).click()
    await page.getByText('How to study so it sticks').first().click()
    // text mode renders the pasted article body
    await expect(page.getByText('Most study time is spent on the weakest technique')).toBeVisible({ timeout: 30_000 })
  })
})
