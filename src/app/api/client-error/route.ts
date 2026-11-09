import { NextRequest, NextResponse } from 'next/server'
import { rateLimit, clientIp } from '@/lib/rate-limit'
import { reportError } from '@/lib/error-alert'

// POST /api/client-error, the browser reports a window.onerror or an
// unhandled promise rejection. The payload is attacker-controlled by
// definition (any visitor can POST here), so it is length-capped, rate
// limited per IP, and its only consumer is the throttled operator email
// (src/lib/error-alert.ts). Nothing is stored, nothing echoes back.
export async function POST(req: NextRequest) {
  const verdict = await rateLimit(`client-error:${clientIp(req.headers)}`, { limit: 10, windowMs: 5 * 60_000 })
  if (!verdict.allowed) {
    return NextResponse.json({ error: 'Too many reports' }, { status: 429, headers: { 'Retry-After': String(verdict.retryAfter) } })
  }

  try {
    const body = (await req.json()) as { message?: unknown; stack?: unknown; path?: unknown }
    const message = typeof body.message === 'string' ? body.message.slice(0, 500) : 'unknown client error'
    const stack = typeof body.stack === 'string' ? body.stack.slice(0, 2000) : undefined
    const path = typeof body.path === 'string' ? body.path.slice(0, 300) : 'unknown'
    await reportError('client', new Error(message), { path, stack })
  } catch {
    // Malformed body: still a 2xx, the browser should never see an error
    // response for fire-and-forget reporting.
  }
  return NextResponse.json({ ok: true })
}
