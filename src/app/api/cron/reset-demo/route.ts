import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { resetDemoContent } from '@/lib/demo-seed'

// GET /api/cron/reset-demo, the daily reset of the shared demo account.
//
// Every "Try the demo" visitor shares one account, and their clicks drift the
// seeded content (tasks get completed, cards reviewed, the mindmap dragged).
// This puts everything back each night. Same CRON_SECRET contract as the
// morning briefing and feed sync crons: production FAILS CLOSED without it,
// unauthenticated dev calls are allowed for local testing.
//
//   curl "https://cortex.scrutinies.dev/api/cron/reset-demo?key=$CRON_SECRET"
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const secret = (process.env.CRON_SECRET || '').trim()
  const authHeader = req.headers.get('authorization') || ''
  const keyParam = searchParams.get('key') || ''
  const isProd = process.env.NODE_ENV === 'production'

  const authorized =
    !isProd ||
    (secret.length > 0 && (authHeader === `Bearer ${secret}` || keyParam === secret))
  if (!authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const user = await resetDemoContent(db)
    return NextResponse.json({ ok: true, demo: user.email, resetAt: new Date().toISOString() })
  } catch (e) {
    console.error('[cron/reset-demo] failed:', e)
    return NextResponse.json({ error: 'Reset failed' }, { status: 500 })
  }
}
