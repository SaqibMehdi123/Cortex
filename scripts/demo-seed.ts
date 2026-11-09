// Seeds / resets the shared demo account ("Try the demo" button).
// Idempotent: wipes the demo user's content and rebuilds it, so it is safe to
// re-run any time. Production also does this daily via /api/cron/reset-demo.
//
// Run (QA / local, with the embedded QA postgres up):
//   DATABASE_URL=postgresql://cortex:cortex@localhost:54329/cortex \
//     bun scripts/demo-seed.ts
//
// Login as the demo user on the landing or login page with one click, or by
// hand: demo@cortex.test / try-cortex-demo (no email verification needed).
import { PrismaClient } from '@prisma/client'
import { resetDemoContent, DEMO_EMAIL, DEMO_PASSWORD } from '../src/lib/demo-seed'

const url = process.env.DATABASE_URL || ''
if (!/^postgres(ql)?:\/\//i.test(url)) {
  console.error('DATABASE_URL must be a postgres URL (the demo seeds a real database)')
  process.exit(1)
}

const db = new PrismaClient()
const user = await resetDemoContent(db)
console.log(`demo ready: ${user.email} / ${DEMO_PASSWORD} (${DEMO_EMAIL}), content reset`)
await db.$disconnect()
