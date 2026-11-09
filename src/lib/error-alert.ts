// ─── Operator error alerts ──────────────────────────────────────────────────
//
// When the site breaks, the operator gets an email. No third party, no new
// dependency: the alert rides the same mailer chain (Resend → SendGrid →
// SMTP → Brevo) that auth codes use, and it is wired into Next.js through
// src/instrumentation.ts (onRequestError covers every route handler and
// server component) plus /api/client-error for window.onerror on the client.
//
// Deliberately conservative:
//   - one email per fingerprint per ALERT_MIN_GAP_MS, so one exploding
//     route cannot fill the inbox (the rest are counted, not sent)
//   - a hard cap of ALERT_MAX_PER_DAY emails per calendar day, the final
//     backstop against an alert storm during an outage
//   - every path is try/catch wrapped: alerting must never become the error

import { sendEmail } from '@/lib/mailer'

const ALERT_MIN_GAP_MS = 10 * 60_000 // same fingerprint: at most one email / 10 min
const ALERT_MAX_PER_DAY = 20 // absolute ceiling, whatever is on fire

// A send that failed is retried once after 60s: provider blips during a
// deploy are common and the first error after a deploy is the interesting one.
const RETRY_AFTER_MS = 60_000

const fingerprintCounts = new Map<string, { lastSent: number; lastFailed?: number; total: number }>()
let dayKey = ''
let sentToday = 0

function todayKey(): string {
  return new Date().toISOString().slice(0, 10)
}

/**
 * Groups a message into a stable fingerprint: strips numbers, uuids, emails
 * and long hex ids so "Product 404 for user abc-123" and "…for user def-456"
 * share one bucket and one email.
 */
function fingerprint(origin: string, message: string): string {
  const base = message
    .slice(0, 300)
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
    .replace(/[0-9a-f]{16,}/gi, '<hash>')
    .replace(/[\w.+-]+@[\w.-]+/g, '<email>')
    .replace(/\d+/g, '<n>')
  return `${origin}:${base}`
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

async function sendAlert(subject: string, html: string): Promise<boolean> {
  const to = (process.env.OPERATOR_ALERT_EMAIL || '').trim()
  if (!to) return false // nothing configured: console is the only channel
  try {
    const result = await sendEmail(to, subject, html)
    return result.delivered
  } catch {
    return false
  }
}

/**
 * Report an error to the operator. Safe to call from anywhere; never throws.
 * `origin` is 'server' (instrumentation onRequestError) or 'client'
 * (/api/client-error). `meta` adds context shown in the email and folded
 * into the fingerprint so the same bug on two routes alerts separately.
 */
export async function reportError(
  origin: 'server' | 'client',
  error: unknown,
  meta?: { path?: string; route?: string; stack?: string }
): Promise<void> {
  try {
    const message = error instanceof Error ? error.message : String(error ?? 'unknown error')
    const stack = (meta?.stack || (error instanceof Error ? error.stack : '') || '').slice(0, 2500)
    const path = (meta?.path || meta?.route || 'unknown').slice(0, 300)
    const key = fingerprint(origin, `${path}|${message}`)
    const now = Date.now()

    const today = todayKey()
    if (today !== dayKey) {
      dayKey = today
      sentToday = 0
      fingerprintCounts.clear()
    }

    const entry = fingerprintCounts.get(key) ?? { lastSent: 0, total: 0 }
    entry.total += 1

    // Hard daily ceiling: an outage storm stays at ALERT_MAX_PER_DAY emails.
    if (sentToday >= ALERT_MAX_PER_DAY) {
      console.error(`[error-alert] daily cap reached, not emailing (${sentToday} sent today):`, message)
      return
    }
    // Same fingerprint: retry a failed send once, then hold the gap.
    const recentlySent = now - entry.lastSent < ALERT_MIN_GAP_MS
    const failedRecently = entry.lastFailed && now - entry.lastFailed < RETRY_AFTER_MS
    if (recentlySent || failedRecently) {
      console.error(`[error-alert] throttled (seen ${entry.total}x): ${path} — ${message}`)
      return
    }

    const sent = await sendAlert(
      `Cortex error on ${path}`,
      [
        `<p style="font:14px/1.5 -apple-system,sans-serif"><b>${escapeHtml(origin)}</b> error at <code>${escapeHtml(path)}</code></p>`,
        `<p style="font:14px/1.5 -apple-system,sans-serif"><code>${escapeHtml(message)}</code></p>`,
        stack ? `<pre style="font:11px/1.4 monospace;background:#f6f6f6;padding:12px;border-radius:8px;white-space:pre-wrap;word-break:break-word">${escapeHtml(stack)}</pre>` : '',
        `<p style="font:12px/1.5 -apple-system,sans-serif;color:#888">occurrences: ${entry.total} · ${new Date().toISOString()}</p>`,
      ].join('')
    )

    if (sent) {
      entry.lastSent = now
      sentToday += 1
    } else {
      // Not configured, or every mail provider is down: mark it so the retry
      // logic above holds the next attempt for RETRY_AFTER_MS.
      entry.lastFailed = now
    }
    fingerprintCounts.set(key, entry)
  } catch (e) {
    // Last resort: alerting itself failed. Never let it escape.
    console.error('[error-alert] reportError failed', e)
  }
}

/**
 * Called once per server process (src/instrumentation.ts register()). Catches
 * process-level failures (standalone/VPS deployments) that never reach
 * onRequestError. On Vercel the platform reports these separately, so the
 * handlers are registered only when they exist and are not already wired.
 */
export function initErrorAlerts(): void {
  const wired = process.env.__CORTEX_ERROR_ALERTS__
  if (wired) return
  ;(process.env as Record<string, string | undefined>).__CORTEX_ERROR_ALERTS__ = '1'
  process.on('uncaughtException', (err) => {
    void reportError('server', err, { path: 'process:uncaughtException' })
  })
  process.on('unhandledRejection', (reason) => {
    void reportError('server', reason, { path: 'process:unhandledRejection' })
  })
}
