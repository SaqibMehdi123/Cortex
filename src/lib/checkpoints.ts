// ─── Retention engine: document-level memory scheduling ────────────────────
//
// Flashcards schedule FACTS; checkpoints schedule DOCUMENTS. After a
// document is read, the AI distills 3-5 checkpoints — the passages that
// carry the argument, each with one recall question. Every checkpoint keeps
// its own SM-2 state (src/lib/sm2.ts); the document's memory health is the
// worst state of its checkpoints. The point: the library resurfaces material
// at the moment it is about to be forgotten — a 90-second refresh instead of
// a full re-read.

export type RetentionHealth = 'fresh' | 'fading' | 'stale'

export interface RetentionSummary {
  health: RetentionHealth
  dueCount: number
  nextDueAt: Date | null
}

/** A checkpoint overdue by more than this makes the whole document "stale". */
const STALE_AFTER_MS = 3 * 86_400_000
/** "Fading" horizon: something due now, or due within this window. */
const FADING_WITHIN_MS = 2 * 86_400_000

/**
 * Document memory health from its checkpoints' due dates.
 *   stale  — something is overdue by more than 3 days (it is rotting)
 *   fading — something is due now, or due within 2 days
 *   fresh  — nothing due on the near horizon
 */
export function docRetention(dueAts: Date[], now: Date = new Date()): RetentionSummary {
  let dueCount = 0
  let stale = false
  let fading = false
  let nextDueAt: Date | null = null
  for (const d of dueAts) {
    const t = new Date(d).getTime()
    if (t <= now.getTime()) {
      dueCount++
      if (now.getTime() - t > STALE_AFTER_MS) stale = true
      else fading = true
    } else {
      if (t - now.getTime() <= FADING_WITHIN_MS) fading = true
      if (!nextDueAt || t < nextDueAt.getTime()) nextDueAt = new Date(d)
    }
  }
  const health: RetentionHealth = stale ? 'stale' : fading ? 'fading' : 'fresh'
  return { health, dueCount, nextDueAt }
}

/** Human label for a checkpoint's due date — "overdue 2d" / "due now" / "in 3d" / "in 2mo". */
export function dueLabel(dueAt: Date, now: Date = new Date()): string {
  const diffMs = new Date(dueAt).getTime() - now.getTime()
  const days = diffMs / 86_400_000
  if (days < -1) return `overdue ${Math.abs(Math.round(days))}d`
  if (diffMs <= 0) return 'due now'
  if (days < 1) return `in ${Math.max(1, Math.round(days * 24))}h`
  if (days < 30) return `in ${Math.round(days)}d`
  if (days < 365) return `in ${Math.round(days / 30)}mo`
  return 'in 1y'
}

/** First-due instant for a freshly generated checkpoint set: tomorrow. */
export function firstDue(now: Date = new Date()): Date {
  return new Date(now.getTime() + 86_400_000)
}
