'use client'

import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type { ViewKey } from './nav-config'

export type CareerTab = 'pipeline' | 'discover' | 'scholarships'
export type NewsTab = 'news' | 'papers'

export interface UIState {
  view: ViewKey
  /** which sub-page of the Career view is open (sidebar dropdown jumps straight here) */
  careerTab: CareerTab
  /** which sub-page of the News & Papers view is open */
  newsTab: NewsTab
  /** Library's inner tab (Reading grid vs quick-capture Notes) */
  libTab: 'documents' | 'notes'
  readerDocId: string | null
  copilotOpen: boolean
  captureOpen: boolean
  captureType: 'note' | 'voice' | 'url' | 'task'
  commandOpen: boolean
  sidebarCollapsed: boolean
  mobileMoreOpen: boolean
  focusTask: { id: string; title: string; goalId?: string | null } | null
  /** one-shot page jump for the reader (Copilot citation → open the book at that page) */
  readerJumpPage: number | null
  /** minimal in-reader AI popup (book open → the Copilot icon opens this
      instead of the right dock; only ever shown via an icon click) */
  readerChatOpen: boolean
  /** one-shot trigger: the floating vertical-stack mindmap icon (app shell)
      asks the mounted reader to open its "Add to mindmap" dialog */
  readerMindmapOpen: boolean
  /** one-shot: the dashboard's memory chip asks the reader to open directly
      on the Memory tab of the freshly-opened document */
  readerMemoryHint: boolean
  /** true once the persisted slice (view / readerDocId) has been restored on this tab */
  hydrated: boolean
  setView: (v: ViewKey) => void
  setCareerTab: (t: CareerTab) => void
  setNewsTab: (t: NewsTab) => void
  setLibTab: (t: 'documents' | 'notes') => void
  openReader: (docId: string) => void
  closeReader: () => void
  setCopilotOpen: (open: boolean) => void
  setCaptureOpen: (open: boolean, type?: 'note' | 'voice' | 'url' | 'task') => void
  setCommandOpen: (open: boolean) => void
  toggleSidebar: () => void
  setMobileMoreOpen: (open: boolean) => void
  setFocusTask: (t: { id: string; title: string; goalId?: string | null } | null) => void
  setReaderJumpPage: (p: number | null) => void
  setReaderChatOpen: (open: boolean) => void
  setReaderMindmapOpen: (open: boolean) => void
  setReaderMemoryHint: (v: boolean) => void
}

// `view` + the sub-tabs + `readerDocId` + sidebarCollapsed survive a reload so
// the workspace reopens exactly where the user left it (same section, same
// sub-page, same open book). Transient overlays (copilot, capture, command
// bar, mobile sheet…) stay session-only. Rehydration is manual
// (skipHydration) so SSR markup always matches the first client render —
// page.tsx triggers it in an effect.
export const useUI = create<UIState>()(
  persist(
    (set) => ({
      view: 'dashboard',
      careerTab: 'pipeline',
      newsTab: 'news',
      libTab: 'documents',
      readerDocId: null,
      copilotOpen: false,
      captureOpen: false,
      captureType: 'note',
      commandOpen: false,
      sidebarCollapsed: false,
      mobileMoreOpen: false,
      focusTask: null,
      readerJumpPage: null,
      readerChatOpen: false,
      readerMindmapOpen: false,
      readerMemoryHint: false,
      hydrated: false,
      setView: (v) => set({ view: v, mobileMoreOpen: false, readerDocId: null, readerChatOpen: false, readerMindmapOpen: false, readerMemoryHint: false }),
      setCareerTab: (t) => set({ careerTab: t }),
      setNewsTab: (t) => set({ newsTab: t }),
      setLibTab: (t) => set({ libTab: t }),
      openReader: (docId) => set({ readerDocId: docId }),
      closeReader: () => set({ readerDocId: null, readerChatOpen: false, readerMindmapOpen: false, readerMemoryHint: false }),
      setCopilotOpen: (open) => set({ copilotOpen: open }),
      setCaptureOpen: (open, type) => set({ captureOpen: open, captureType: type ?? 'note' }),
      setCommandOpen: (open) => set({ commandOpen: open }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setMobileMoreOpen: (open) => set({ mobileMoreOpen: open }),
      setFocusTask: (t) => set({ focusTask: t }),
      setReaderJumpPage: (p) => set({ readerJumpPage: p }),
      setReaderChatOpen: (open) => set({ readerChatOpen: open }),
      setReaderMindmapOpen: (open) => set({ readerMindmapOpen: open }),
      setReaderMemoryHint: (v) => set({ readerMemoryHint: v }),
    }),
    {
      name: 'cortex-ui',
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (s) => ({
        view: s.view,
        careerTab: s.careerTab,
        newsTab: s.newsTab,
        libTab: s.libTab,
        readerDocId: s.readerDocId,
        sidebarCollapsed: s.sidebarCollapsed,
      }),
    }
  )
)
