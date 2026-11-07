'use client'

// ─── Fresh counts: "new since your last visit" plumbing ────────────────────
//
// One tiny endpoint (/api/views/fresh) answers three habit questions:
//   1. What arrived since I last opened News & Papers / Career?  → sidebar badge
//   2. What's the best match I haven't reacted to?               → career hero
//   3. How much have I actually read this week?                  → reading ring
//
// Views stamp their visit on mount (markViewVisited) — the badge clears
// itself the moment you show up. The shared useApi cache means the sidebar,
// the view heroes and the ring all read the SAME fetch; a window event
// ('cortex:fresh') makes every mounted listener revalidate after a stamp.

import { useEffect } from 'react'
import { api, useApi, clearApiCache } from '@/lib/client'

export interface FreshBestMatch {
  id: string
  company: string
  role: string
  url: string
  location: string | null
  type: string
  matchScore: number | null
  matchWhy: string | null
  matchRunAt: string | null
  isNew: boolean
}

export interface FreshCounts {
  news: { lastViewAt: string | null; newCount: number }
  career: { lastViewAt: string | null; newCount: number; bestMatch: FreshBestMatch | null }
  week: { opens: number; target: number }
}

export const FRESH_URL = '/api/views/fresh'
const FRESH_EVENT = 'cortex:fresh'

function emitFresh() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(FRESH_EVENT))
}

/** Shared subscription: fetches once (module cache), revalidates when any
 *  view stamps a visit or logs an open, and on window focus. */
export function useFresh() {
  const { data, reload } = useApi<FreshCounts>(FRESH_URL)

  useEffect(() => {
    const onUpdate = () => reload()
    window.addEventListener(FRESH_EVENT, onUpdate)
    window.addEventListener('focus', onUpdate)
    return () => {
      window.removeEventListener(FRESH_EVENT, onUpdate)
      window.removeEventListener('focus', onUpdate)
    }
  }, [reload])

  return data ?? null
}

/** Stamp "the user is looking at this view right now" — the badge clears. */
export async function markViewVisited(view: 'news' | 'career') {
  try {
    await api.post(FRESH_URL, { view })
  } catch { /* badge staleness is never worth an error surface */ }
  clearApiCache(FRESH_URL)
  emitFresh()
}

/** Log one engagement (opened a story / paper / listing) for the weekly ring. */
export async function logContentOpen(kind: 'news' | 'paper' | 'scholarship' | 'listing', refId?: string) {
  try {
    await api.post(FRESH_URL, { kind, refId })
  } catch { /* same — ring undercount beats error toasts */ }
  clearApiCache(FRESH_URL)
  emitFresh()
}
