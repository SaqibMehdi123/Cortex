import { NextRequest, NextResponse } from 'next/server'
import { rateLimit, clientIp } from '@/lib/rate-limit'
import { createSessionToken, SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from '@/lib/auth'
import { db } from '@/lib/db'
import { DEMO_EMAIL } from '@/lib/demo-seed'

// POST /api/auth/demo, one click into the shared demo workspace.
//
// The demo account is a normal user created by scripts/demo-seed.ts (and
// re-seeded daily by /api/cron/reset-demo), so a visitor can poke a filled
// workspace before committing to signup. Its data drifts during the day and
// self-heals on the nightly reset; it is free-plan, so any AI use burns the
// demo's meter, not a real user's.
//
// Guards: rate limited per IP (this endpoint hands out sessions to strangers),
// disabled entirely with DEMO_MODE=false, and a 503 when the account has not
// been seeded yet instead of a confusing success into an empty workspace.
export async function POST(req: NextRequest) {
  if ((process.env.DEMO_MODE || '').trim().toLowerCase() === 'false') {
    return NextResponse.json({ error: 'The demo is disabled on this deployment.' }, { status: 404 })
  }

  // Generous on purpose: a classroom or an office NAT shares one IP, and the
  // endpoint only opens a low-value demo session. It is a ceiling against
  // scripted abuse, not a per-user meter.
  const verdict = await rateLimit(`demo:${clientIp(req.headers)}`, { limit: 30, windowMs: 10 * 60_000 })
  if (!verdict.allowed) {
    return NextResponse.json({ error: 'Too many demo sign-ins, try again shortly.' }, { status: 429, headers: { 'Retry-After': String(verdict.retryAfter) } })
  }

  const found = await db.user.findUnique({
    where: { email: DEMO_EMAIL },
    select: { id: true, tokenVersion: true },
  })
  if (!found) {
    return NextResponse.json({ error: 'The demo is warming up, try again in a minute.' }, { status: 503 })
  }

  const res = NextResponse.json({ ok: true })
  res.cookies.set(SESSION_COOKIE, await createSessionToken(found.id, found.tokenVersion), SESSION_COOKIE_OPTIONS)
  return res
}
