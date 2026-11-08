'use client'

import { useEffect, useRef } from 'react'
import { AppShell } from '@/components/app-shell'
import { CommandBar } from '@/components/command-bar'
import { CopilotDock } from '@/components/copilot-dock'
import { QuickCapture } from '@/components/quick-capture'
import { FocusTimer } from '@/components/focus-timer'
import { ReaderView } from '@/components/views/reader'
import { DashboardView } from '@/components/views/dashboard'
import { LibraryView } from '@/components/views/library'
import { PlansView } from '@/components/views/plans'
import { GoalsView } from '@/components/views/goals'
import { NewsView } from '@/components/views/news'
import { CareerView } from '@/components/views/career'
import { MindmapView } from '@/components/views/mindmap'
import { FlashcardsView } from '@/components/views/flashcards'
import { AnalyticsView } from '@/components/views/analytics'
import { SettingsView } from '@/components/views/settings'
import { useUI, NAV_ITEMS, type ViewKey } from '@/lib/nav-config'
import type { UIState } from '@/lib/store'
import { useViewScroll } from '@/hooks/use-view-scroll'
import { useToast } from '@/hooks/use-toast'
import { clearApiCache } from '@/lib/client'

export default function Home() {
  const view = useUI((s) => s.view)
  const careerTab = useUI((s) => s.careerTab)
  const newsTab = useUI((s) => s.newsTab)
  const libTab = useUI((s) => s.libTab)
  const readerDocId = useUI((s) => s.readerDocId)
  const hydrated = useUI((s) => s.hydrated)
  const { toast } = useToast()

  // Reload / revisit → reopen the same section (and the same book if one was
  // open). Manual rehydration keeps the SSR markup identical to the first
  // client render, so it runs in an effect after hydration.
  useEffect(() => {
    // zustand's rehydrate() returns a thenable without .catch/.finally —
    // route it through a real promise first
    Promise.resolve()
      .then(() => useUI.persist.rehydrate())
      .catch(() => {})
      .finally(() => {
        // Shareable deep links: /app?view=career&tab=discover (or
        // ?view=library&tab=notes, ?view=news&tab=papers) land the user
        // straight on the referenced section — and STAY in the URL now, so
        // Back/Forward work and the link can be re-sent.
        const p = new URLSearchParams(window.location.search)
        const deepView = p.get('view')
        if (deepView && NAV_ITEMS.some((n) => n.key === deepView)) {
          const tab = p.get('tab')
          const patch: Partial<UIState> = { view: deepView as ViewKey }
          if (deepView === 'career' && (tab === 'pipeline' || tab === 'discover' || tab === 'scholarships')) patch.careerTab = tab
          if (deepView === 'news' && (tab === 'news' || tab === 'papers')) patch.newsTab = tab
          if (deepView === 'library' && (tab === 'documents' || tab === 'notes')) patch.libTab = tab
          useUI.setState(patch)
        }
        const v = useUI.getState().view
        // guard against a stale/unknown view key from an older build
        if (!NAV_ITEMS.some((n) => n.key === v)) useUI.setState({ view: 'dashboard' })
        useUI.setState({ hydrated: true })
      })
  }, [])

  // ── URL ⇄ store bridge ──
  // Every view/tab/book change is pushed as a real ?view=&tab=&doc= entry, so
  // the browser Back button moves BETWEEN SECTIONS instead of leaving the app
  // (the SPA's biggest navigation lie). popstate restores the state; the first
  // sync after (re)hydration REPLACES the current entry instead of adding one.
  const firstUrlSync = useRef(true)
  useEffect(() => {
    if (!hydrated) return
    const params = new URLSearchParams()
    if (view !== 'dashboard') params.set('view', view)
    if (view === 'career' && careerTab !== 'pipeline') params.set('tab', careerTab)
    if (view === 'news' && newsTab !== 'news') params.set('tab', newsTab)
    if (view === 'library' && libTab !== 'documents') params.set('tab', libTab)
    if (readerDocId) params.set('doc', readerDocId)
    const qs = params.toString()
    const target = `${window.location.pathname}${qs ? `?${qs}` : ''}`
    const wasFirst = firstUrlSync.current
    firstUrlSync.current = false
    // nothing to do (e.g. a deep link already in the URL) — but the flag still
    // consumed, so the NEXT real change pushes instead of replacing
    if (`${window.location.pathname}${window.location.search}` === target) return
    if (wasFirst) window.history.replaceState({}, '', target)
    else window.history.pushState({}, '', target)
  }, [hydrated, view, careerTab, newsTab, libTab, readerDocId])

  useEffect(() => {
    const onPop = () => {
      const p = new URLSearchParams(window.location.search)
      const v = p.get('view')
      const tab = p.get('tab')
      const doc = p.get('doc')
      const patch: Partial<UIState> = {
        view: NAV_ITEMS.some((n) => n.key === v) ? (v as ViewKey) : 'dashboard',
        readerDocId: doc ?? null,
        readerChatOpen: false,
        readerMindmapOpen: false,
      }
      if (v === 'career' && (tab === 'pipeline' || tab === 'discover' || tab === 'scholarships')) patch.careerTab = tab
      if (v === 'news' && (tab === 'news' || tab === 'papers')) patch.newsTab = tab
      if (v === 'library' && (tab === 'documents' || tab === 'notes')) patch.libTab = tab
      useUI.setState(patch)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Landing back from a payment provider's hosted checkout (success_url is
  // set at checkout time). Without this the query param was simply ignored —
  // the buyer landed on their last-viewed section with no confirmation at
  // all, and a cached plan status kept saying "Free" until a full reload.
  useEffect(() => {
    const billing = new URLSearchParams(window.location.search).get('billing')
    if (!billing) return
    // the param has served its purpose — keep the URL clean on refresh
    window.history.replaceState({}, '', window.location.pathname)
    if (billing === 'success') {
      // the webhook flips the plan server-side; drop the cached "Free" so
      // Settings → Plan reflects the purchase on the very next look
      clearApiCache('/api/billing/status')
      toast({
        title: 'Payment received — welcome to Pro',
        description: 'Your plan is being activated right now. Open Settings → Plan in a moment to confirm.',
      })
    } else if (billing === 'test') {
      toast({
        title: 'Test checkout complete — no payment was taken',
        description: 'BILLING_TEST_MODE is still enabled on this deployment. Remove it in Vercel and redeploy to take real payments.',
      })
    } else if (billing === 'canceled') {
      toast({ title: 'Checkout canceled', description: 'You were not charged — no plan changes were made.' })
    }
  }, [toast])

  // Keep + restore each view's scroll position across reloads and tab switches
  useViewScroll(readerDocId ? `reader:${readerDocId}` : `view:${view}`)

  return (
    <>
      <AppShell>
        {/* Reader is a section of the app (not a full-window overlay):
            the sidebar and site chrome stay visible around it. */}
        {readerDocId ? (
          <ReaderView />
        ) : !hydrated ? (
          // one quiet frame while the persisted view restores — avoids
          // flashing the dashboard when the user was somewhere else
          <div className="flex min-h-[50vh] items-center justify-center">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-foreground" aria-label="Loading" />
          </div>
        ) : (
          <>
            {view === 'dashboard' && <DashboardView />}
            {view === 'library' && <LibraryView />}
            {view === 'plans' && <PlansView />}
            {view === 'goals' && <GoalsView />}
            {view === 'news' && <NewsView />}
            {view === 'career' && <CareerView />}
            {view === 'mindmap' && <MindmapView />}
            {view === 'flashcards' && <FlashcardsView />}
            {view === 'analytics' && <AnalyticsView />}
            {view === 'settings' && <SettingsView />}
          </>
        )}
      </AppShell>

      {/* Overlays */}
      <CopilotDock />
      <QuickCapture />
      <FocusTimer />
      <CommandBar />
    </>
  )
}
