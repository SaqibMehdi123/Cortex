import { defineConfig } from '@playwright/test'

// Cortex end-to-end smoke tests. They run against a REAL server (standalone
// build) on a REAL Postgres, so they click through the same surfaces a user
// does: signup → verify → login, the demo button, flashcard review, and the
// mindmap canvas. Prerequisites the runner (CI or local) must provide:
//   - Postgres reachable at DATABASE_URL, schema pushed
//   - server on :3000 (E2E_BASE_URL overrides)
//   - demo content seeded: GET /api/cron/reset-demo?key=$CRON_SECRET
//     (dev servers allow this unauthenticated; prod servers need CRON_SECRET)
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
    viewport: { width: 1600, height: 900 },
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    // Keep the recording evidence CI leaves behind small.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
})
