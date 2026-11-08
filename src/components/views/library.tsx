'use client'

import { FaBookOpen, FaBorderAll, FaCheck, FaChevronLeft, FaChevronRight, FaEllipsis, FaFileArrowUp, FaFileLines, FaLayerGroup, FaLink, FaList, FaMagnifyingGlass, FaNoteSticky, FaPaste, FaPenToSquare, FaPlus, FaRegBookmark, FaSpinner, FaTrashCan, FaTriangleExclamation, FaXmark } from 'react-icons/fa6'
import { useMemo, useState, useEffect, useCallback, useRef } from 'react'
import { api, fmtDate } from '@/lib/client'
import type { DocumentItem, Note, ShelfItem } from '@/lib/types'
import { useApi } from '@/lib/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { useUI } from '@/lib/nav-config'
import { EmptyState, PageHeader, Segmented, SkeletonCard } from '@/components/shared'
import { cn } from '@/lib/utils'

const TYPE_META: Record<string, { label: string; icon: React.ReactNode }> = {
  article: { label: 'Article', icon: <FaFileLines className="h-4 w-4" /> },
  paper: { label: 'Paper', icon: <FaFileLines className="h-4 w-4" /> },
  book: { label: 'Book', icon: <FaBookOpen className="h-4 w-4" /> },
  url: { label: 'Web', icon: <FaLink className="h-4 w-4" /> },
  text: { label: 'Text', icon: <FaFileLines className="h-4 w-4" /> },
  newsletter: { label: 'Newsletter', icon: <FaFileLines className="h-4 w-4" /> },
  other: { label: 'Doc', icon: <FaFileLines className="h-4 w-4" /> },
}

const STATUS_STYLES: Record<string, string> = {
  queued: 'border-zinc-400/40 text-zinc-500',
  reading: 'border-primary/40 text-primary',
  finished: 'border-success/50 text-success',
  paused: 'border-warning/50 text-warning',
}

// Quiet status text for the card header line — one colored word instead of
// a floating badge, so each card carries one less piece of chrome.
const STATUS_TEXT: Record<string, string> = {
  queued: 'text-muted-foreground',
  reading: 'text-primary',
  finished: 'text-success',
  paused: 'text-warning',
}

// Shelves show their books the way the best reading apps (Apple Books
// collections, Goodreads stacks) do: a small fan of covers with the name
// underneath. The library has no real cover art, so each mini-cover is
// procedural — the book's initial on a soft tint picked deterministically
// from the title (stable across renders, varied across books).
const COVER_TINTS = [
  'bg-primary/10 text-primary',
  'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  'bg-amber-500/20 text-amber-800 dark:text-amber-300',
  'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  'bg-violet-500/15 text-violet-700 dark:text-violet-300',
]

function coverTint(title: string) {
  let h = 0
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) >>> 0
  return COVER_TINTS[h % COVER_TINTS.length]
}

// Most-recently-opened first — a shelf's stack shows the books you touch.
const byRecency = (a: DocumentItem, b: DocumentItem) =>
  (b.lastReadAt ?? b.updatedAt).localeCompare(a.lastReadAt ?? a.updatedAt)

// A fanned stack of up to three mini book covers; an empty shelf shows one
// dashed ghost cover so the slot still reads as "books live here".
function CoverStack({ docs }: { docs: DocumentItem[] }) {
  const shown = docs.slice(0, 3)
  const poses = shown.length === 3
    ? ['-rotate-6 -translate-x-4', 'z-10', 'rotate-6 translate-x-4']
    : shown.length === 2
      ? ['-rotate-3 -translate-x-2.5', 'rotate-3 translate-x-2.5']
      : ['']
  return (
    <span className="relative flex h-16 items-center justify-center" aria-hidden>
      {shown.map((d, i) => (
        <span
          key={d.id}
          title={d.title}
          className={cn(
            'absolute flex h-12 w-9 items-center justify-center rounded-[5px] border border-black/[0.07] shadow-sm dark:border-white/10',
            coverTint(d.title),
            poses[i]
          )}
        >
          <span className="font-display text-base font-semibold leading-none opacity-80">
            {(d.title.trim().charAt(0) || '·').toUpperCase()}
          </span>
        </span>
      ))}
      {shown.length === 0 && (
        <span className="absolute flex h-12 w-9 items-center justify-center rounded-[5px] border border-dashed border-border/80 text-muted-foreground/50">
          <FaBookOpen className="h-3.5 w-3.5" />
        </span>
      )}
    </span>
  )
}

export function LibraryView() {
  const openReader = useUI((s) => s.openReader)
  // the Reading/Notes tab lives in the shared UI store (persisted + URL-synced)
  // so ⌘K note results and shareable ?view=library&tab=notes links land here
  const libTab = useUI((s) => s.libTab)
  const setLibTab = useUI((s) => s.setLibTab)
  const { toast } = useToast()
  const [status, setStatus] = useState('all')
  const [qInput, setQInput] = useState('')
  const [q, setQ] = useState('')
  const [layout, setLayout] = useState<'grid' | 'list'>('grid')
  const [importOpen, setImportOpen] = useState(false)
  const [notes, setNotes] = useState<Note[] | null>(null)
  const [viewNote, setViewNote] = useState<Note | null>(null)
  // Inline note editing — the viewer dialog doubles as the editor.
  const [editingNote, setEditingNote] = useState(false)
  const [noteEditTitle, setNoteEditTitle] = useState('')
  const [noteEditBody, setNoteEditBody] = useState('')
  const [noteSaving, setNoteSaving] = useState(false)
  const [noteDiscardArmed, setNoteDiscardArmed] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<DocumentItem | null>(null)
  const [confirmDeleteNote, setConfirmDeleteNote] = useState<Note | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  // Shelves — named groups on the bookcase; a book sits on at most one.
  const [shelves, setShelves] = useState<ShelfItem[]>([])
  const [activeShelf, setActiveShelf] = useState<string | null>(null) // null = all books
  const [dragOverShelf, setDragOverShelf] = useState<string | null>(null)
  const [shelfDialog, setShelfDialog] = useState<{ mode: 'create' | 'rename'; shelf?: ShelfItem; assignDoc?: DocumentItem } | null>(null)
  const [shelfNameDraft, setShelfNameDraft] = useState('')
  const [confirmShelfDelete, setConfirmShelfDelete] = useState<ShelfItem | null>(null)

  // debounce the search: the URL embeds q, so per-keystroke state fires one
  // GET per character against /api/documents
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 300)
    return () => clearTimeout(t)
  }, [qInput])

  const { data, loading, error, reload } = useApi<{ documents: DocumentItem[] }>(
    `/api/documents?status=${status}${q ? `&q=${encodeURIComponent(q)}` : ''}${activeShelf ? `&shelf=${activeShelf}` : ''}`
  )
  const [allDocs, setAllDocs] = useState<DocumentItem[] | null>(null)

  const refreshAllDocs = useCallback(() => {
    api.get<{ documents: DocumentItem[] }>('/api/documents').then((d) => setAllDocs(d.documents)).catch(() => {})
  }, [])

  const loadShelves = useCallback(() => {
    api.get<{ shelves: ShelfItem[] }>('/api/shelves').then((d) => setShelves(d.shelves)).catch(() => {})
  }, [])

  useEffect(() => {
    refreshAllDocs()
    loadShelves()
  }, [refreshAllDocs, loadShelves])

  const shelfOf = (doc: DocumentItem) => shelves.find((s) => s.id === doc.shelfId) ?? null

  const reading = useMemo(
    () => (allDocs ?? []).filter((d) => d.status === 'reading' && d.progress > 0).sort((a, b) => (b.lastReadAt ?? b.updatedAt).localeCompare(a.lastReadAt ?? a.updatedAt)).slice(0, 4),
    [allDocs]
  )

  // Cover-stack source for the "All books" card — the whole library, most
  // recently opened first.
  const recentForStack = useMemo(() => [...(allDocs ?? [])].sort(byRecency), [allDocs])

  // Shelf row carousel: the scrollbar is hidden, so when the cards overflow
  // a pair of arrow buttons appears next to the heading instead. Both edges
  // are tracked so the arrows disable at the ends.
  const shelfRowRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const updateShelfArrows = useCallback(() => {
    const el = shelfRowRef.current
    if (!el) return
    setCanScrollLeft(el.scrollLeft > 4)
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }, [])
  const scrollShelves = (dir: 1 | -1) => shelfRowRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' })
  useEffect(() => {
    updateShelfArrows()
    const el = shelfRowRef.current
    if (!el) return
    const ro = new ResizeObserver(updateShelfArrows)
    ro.observe(el)
    return () => ro.disconnect()
  }, [updateShelfArrows, shelves, allDocs])

  // Hero = the most recently opened in-progress book; the rest collapse into
  // a quiet "also in progress" line. One loud element per page, like every
  // other tab — the resume action is the first thing on the page, not the
  // third section below the shelves.
  const showHero = reading.length > 0 && status === 'all' && !q && !activeShelf
  const heroDoc = reading[0]
  const alsoReading = reading.slice(1)

  async function loadNotes() {
    try {
      const d = await api.get<{ notes: Note[] }>('/api/notes')
      setNotes(d.notes)
    } catch {
      toast({ title: 'Failed to load notes', variant: 'destructive' })
    }
  }

  // Persist an edited note (title optional — empty clears it back to the
  // "Note"/"Voice memo" fallback) and keep every open copy in sync.
  async function saveNoteEdit() {
    if (!viewNote) return
    setNoteSaving(true)
    try {
      const { note } = await api.patch<{ note: Note }>(`/api/notes/${viewNote.id}`, {
        title: noteEditTitle.trim() || null,
        content: noteEditBody,
      })
      setNotes((prev) => (prev ? prev.map((x) => (x.id === note.id ? note : x)) : prev))
      setViewNote(note)
      setEditingNote(false)
      toast({ title: 'Note saved' })
    } catch {
      toast({ title: 'Could not save note', variant: 'destructive' })
    } finally {
      setNoteSaving(false)
    }
  }

  async function deleteDoc(doc: DocumentItem) {
    setDeleteBusy(true)
    try {
      await api.del(`/api/documents/${doc.id}`)
      setConfirmDelete(null)
      refreshAllDocs()
      loadShelves()
      reload()
      toast({ title: 'Document deleted', description: `“${doc.title}” was removed from your library.` })
    } catch {
      toast({ title: 'Delete failed', variant: 'destructive' })
    } finally {
      setDeleteBusy(false)
    }
  }

  async function deleteNote(note: Note) {
    setDeleteBusy(true)
    try {
      await api.del(`/api/notes/${note.id}`)
      setNotes((prev) => (prev ? prev.filter((x) => x.id !== note.id) : prev))
      if (viewNote?.id === note.id) setViewNote(null)
      setConfirmDeleteNote(null)
      toast({ title: 'Note deleted' })
    } catch {
      toast({ title: 'Delete failed', variant: 'destructive' })
    } finally {
      setDeleteBusy(false)
    }
  }

  // Put a book on a shelf (or take it off). Optimistic for the spine strip,
  // then the filtered list and counts are refreshed from the server.
  async function moveDoc(doc: DocumentItem, shelfId: string | null, name?: string) {
    setAllDocs((prev) => (prev ? prev.map((d) => (d.id === doc.id ? { ...d, shelfId } : d)) : prev))
    try {
      await api.patch(`/api/documents/${doc.id}`, { shelfId })
      reload()
      loadShelves()
      toast({
        title: shelfId ? 'Moved to shelf' : 'Removed from shelf',
        description: shelfId ? `“${doc.title}” now sits on “${name}”.` : `“${doc.title}” is no longer on a shelf.`,
      })
    } catch {
      refreshAllDocs()
      toast({ title: 'Move failed', variant: 'destructive' })
    }
  }

  async function submitShelfDialog() {
    if (!shelfDialog) return
    const name = shelfNameDraft.trim()
    if (!name) return
    try {
      if (shelfDialog.mode === 'create') {
        const d = await api.post<{ shelf: ShelfItem }>('/api/shelves', { name })
        setShelves((prev) => [...prev, d.shelf])
        if (shelfDialog.assignDoc) await moveDoc(shelfDialog.assignDoc, d.shelf.id, d.shelf.name)
        else toast({ title: 'Shelf added', description: `Drop books on “${name}” to fill it.` })
      } else if (shelfDialog.shelf) {
        const d = await api.patch<{ shelf: ShelfItem }>(`/api/shelves/${shelfDialog.shelf.id}`, { name })
        setShelves((prev) => prev.map((s) => (s.id === d.shelf.id ? d.shelf : s)))
        toast({ title: 'Shelf renamed', description: `It's now “${d.shelf.name}”.` })
      }
      setShelfDialog(null)
    } catch (e) {
      toast({ title: 'Something went wrong', description: e instanceof Error ? e.message : 'Try again', variant: 'destructive' })
    }
  }

  // Deleting a shelf never deletes books — Document.shelfId is SetNull, so
  // everything on it simply becomes unshelved.
  async function deleteShelf(shelf: ShelfItem) {
    try {
      await api.del(`/api/shelves/${shelf.id}`)
      setConfirmShelfDelete(null)
      setShelves((prev) => prev.filter((s) => s.id !== shelf.id))
      if (activeShelf === shelf.id) setActiveShelf(null)
      refreshAllDocs()
      reload()
      toast({ title: 'Shelf removed', description: 'Its books are still in your library — just unshelved.' })
    } catch {
      toast({ title: 'Delete failed', variant: 'destructive' })
    }
  }

  return (
    <div className="anim-fade-up space-y-4 pb-8">
      <PageHeader
        title="Library"
        description="Everything you're reading — one calm shelf for papers, books and links."
        actions={
          <>
            {/* Reading/Notes lives up here with the title — it switches the
                whole page, so it belongs to the page frame, not the content
                stream below. */}
            <Segmented
              value={libTab}
              onChange={(v) => {
                setLibTab(v as 'documents' | 'notes')
                if (v === 'notes' && !notes) loadNotes()
              }}
              ariaLabel="Library section"
              options={[
                { value: 'documents', label: 'Reading' },
                { value: 'notes', label: 'Notes' },
              ]}
            />
            {libTab === 'documents' && (
              <Segmented
                ariaLabel="Layout"
                value={layout}
                onChange={(v) => setLayout(v as 'grid' | 'list')}
                options={[
                  { value: 'grid', label: <><span className="sr-only">Grid view</span><FaBorderAll aria-hidden /></> },
                  { value: 'list', label: <><span className="sr-only">List view</span><FaList aria-hidden /></> },
                ]}
              />
            )}
            <Button onClick={() => setImportOpen(true)}>
              <FaPlus className="mr-1.5 h-4 w-4" /> Import
            </Button>
          </>
        }
      />

      {libTab === 'documents' ? (
        <div className="space-y-4">
          {/* Continue reading — the ONE loud element, first on the page: pick
              up exactly where you left off, no hunting. */}
          {showHero && heroDoc && (
            <section
              aria-label="Continue reading"
              className="hero-glow card-lift overflow-hidden rounded-xl border bg-card p-6 shadow-soft"
            >
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
                <FaBookOpen className="h-3 w-3" aria-hidden /> Continue reading
              </div>
              <button
                onClick={() => openReader(heroDoc.id)}
                className="mt-2.5 block max-w-3xl text-left text-xl font-semibold leading-snug tracking-[-0.015em] transition-colors hover:text-primary"
              >
                {heroDoc.title}
              </button>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {heroDoc.author ?? (heroDoc.filePath ? 'PDF' : TYPE_META[heroDoc.type]?.label ?? 'Doc')}
                {' · '}
                last opened {fmtDate(heroDoc.lastReadAt ?? heroDoc.updatedAt, { month: 'short', day: 'numeric' })}
              </p>
              <div className="mt-3 flex max-w-md items-center gap-3">
                <Progress value={heroDoc.progress} className="h-1.5" />
                <span className="shrink-0 font-mono text-xs font-semibold tabular-nums">{heroDoc.progress}%</span>
              </div>
              <div className="mt-4">
                <Button size="sm" className="h-8 text-xs" onClick={() => openReader(heroDoc.id)}>
                  Resume reading
                </Button>
              </div>
            </section>
          )}
          {showHero && alsoReading.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="font-medium">Also in progress:</span>
              {alsoReading.map((d) => (
                <button
                  key={d.id}
                  onClick={() => openReader(d.id)}
                  className="max-w-[240px] truncate rounded-md px-1.5 py-0.5 font-medium text-foreground/80 transition-colors hover:bg-muted hover:text-foreground"
                >
                  {d.title} <span className="tabular-nums opacity-60">{d.progress}%</span>
                </button>
              ))}
            </div>
          )}

          {/* Mobile: the status lens scrolls on one line, search gets its own
              quiet line below (no Filters toggle — the lens is already fully
              visible, there is nothing left to disclose). ≥sm keeps the
              single inline row. */}
          <div className="sm:hidden space-y-1.5">
            <Segmented
              value={status}
              onChange={setStatus}
              ariaLabel="Filter by reading status"
              options={[
                { value: 'all', label: 'All' },
                { value: 'queued', label: 'Read later' },
                { value: 'reading', label: 'Reading' },
                { value: 'finished', label: 'Finished' },
                { value: 'paused', label: 'Paused' },
              ]}
              className="max-w-full"
            />
            <div className="relative">
              <FaMagnifyingGlass className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search library…" className="h-8 w-full rounded-[10px] bg-muted/50 pl-8 text-xs" aria-label="Search documents" />
            </div>
          </div>
          <div className="hidden sm:flex flex-wrap items-center gap-1.5">
            <Segmented
              value={status}
              onChange={setStatus}
              ariaLabel="Filter by reading status"
              options={[
                { value: 'all', label: 'All' },
                { value: 'queued', label: 'Read later' },
                { value: 'reading', label: 'Reading' },
                { value: 'finished', label: 'Finished' },
                { value: 'paused', label: 'Paused' },
              ]}
            />
            <div className="relative ml-auto w-full sm:w-44">
              <FaMagnifyingGlass className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search library…" className="h-8 rounded-[10px] bg-muted/50 pl-8 text-xs" aria-label="Search documents" />
            </div>
          </div>

          {/* Shelves — collection cards with a fan of the books they hold
              (Apple Books style). Click to browse a shelf, drop a book on it
              to file it. The heading sits on its own line so the cards keep
              the same left edge as the grid below. */}
          {(shelves.length > 0 || (allDocs && allDocs.length > 0)) && (
            <section aria-label="Shelves" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Shelves</h2>
                {(canScrollLeft || canScrollRight) && (
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => scrollShelves(-1)}
                      disabled={!canScrollLeft}
                      aria-label="Scroll shelves left"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                    >
                      <FaChevronLeft className="h-3 w-3" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollShelves(1)}
                      disabled={!canScrollRight}
                      aria-label="Scroll shelves right"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                    >
                      <FaChevronRight className="h-3 w-3" aria-hidden />
                    </button>
                  </div>
                )}
              </div>
              <div ref={shelfRowRef} onScroll={updateShelfArrows} className="-mx-1 flex items-stretch gap-2.5 overflow-x-auto px-1 pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {/* All books — also the drop target to take a book off its shelf */}
                <button
                  type="button"
                  onClick={() => setActiveShelf(null)}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDragOverShelf('all') }}
                  onDragLeave={() => setDragOverShelf((v) => (v === 'all' ? null : v))}
                  onDrop={(e) => {
                    e.preventDefault()
                    setDragOverShelf(null)
                    const doc = (allDocs ?? []).find((d) => d.id === e.dataTransfer.getData('text/plain'))
                    if (doc && doc.shelfId) moveDoc(doc, null)
                  }}
                  title="Drop a book here to take it off its shelf"
                  className={cn(
                    'flex w-[148px] shrink-0 flex-col rounded-xl border pb-2.5 pt-2 text-left transition-colors',
                    activeShelf === null ? 'border-primary/50 bg-primary/5 ring-1 ring-primary/20' : 'border-transparent bg-muted/30 hover:bg-muted/50',
                    dragOverShelf === 'all' && 'border-primary bg-primary/10 ring-1 ring-primary/40'
                  )}
                >
                  <CoverStack docs={recentForStack} />
                  <span className="mt-1.5 flex items-baseline justify-between gap-1 px-3">
                    <span className="truncate text-[13px] font-semibold">All books</span>
                    <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{allDocs?.length ?? 0}</span>
                  </span>
                </button>
                {shelves.map((s) => {
                  const stackDocs = (allDocs ?? []).filter((d) => d.shelfId === s.id).sort(byRecency)
                  return (
                    <div
                      key={s.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveShelf(activeShelf === s.id ? null : s.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setActiveShelf(activeShelf === s.id ? null : s.id)
                        }
                      }}
                      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDragOverShelf(s.id) }}
                      onDragLeave={() => setDragOverShelf((v) => (v === s.id ? null : v))}
                      onDrop={(e) => {
                        e.preventDefault()
                        setDragOverShelf(null)
                        const doc = (allDocs ?? []).find((d) => d.id === e.dataTransfer.getData('text/plain'))
                        if (doc && doc.shelfId !== s.id) moveDoc(doc, s.id, s.name)
                      }}
                      className={cn(
                        'group relative flex w-[148px] shrink-0 cursor-pointer flex-col rounded-xl border pb-2.5 pt-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                        activeShelf === s.id ? 'border-primary/50 bg-primary/5 ring-1 ring-primary/20' : 'border-transparent bg-muted/30 hover:bg-muted/50',
                        dragOverShelf === s.id && 'border-primary bg-primary/10 ring-1 ring-primary/40'
                      )}
                    >
                      <CoverStack docs={stackDocs} />
                      <span className="mt-1.5 flex items-baseline justify-between gap-1 px-3">
                        <span className="truncate text-[13px] font-medium">{s.name}</span>
                        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{s._count?.documents ?? stackDocs.length}</span>
                      </span>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="absolute right-1 top-1 h-6 w-6 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                            aria-label={`Shelf options for ${s.name}`}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <FaEllipsis className="h-3.5 w-3.5" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          className="w-44"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <DropdownMenuItem onClick={() => { setShelfNameDraft(s.name); setShelfDialog({ mode: 'rename', shelf: s }) }}>
                            Rename shelf
                          </DropdownMenuItem>
                          <DropdownMenuItem className="text-danger focus:text-danger" onClick={() => setConfirmShelfDelete(s)}>
                            Delete shelf
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  )
                })}
                {/* New shelf — the quiet card at the end of the row */}
                <button
                  type="button"
                  onClick={() => { setShelfNameDraft(''); setShelfDialog({ mode: 'create' }) }}
                  className="flex w-[148px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed py-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  <FaPlus className="h-4 w-4" aria-hidden /> New shelf
                </button>
              </div>
            </section>
          )}

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => <SkeletonCard key={i} />)}
            </div>
          ) : error && !data ? (
            <EmptyState
              icon={<FaTriangleExclamation className="h-5 w-5 text-danger" />}
              title="Couldn't load your library"
              description="A network error got in the way — your books and notes are safe. Try again."
              action={{ label: 'Retry', onClick: () => reload() }}
            />
          ) : !data || data.documents.length === 0 ? (
            <EmptyState
              icon={<FaBookOpen className="h-5 w-5" />}
              title={q ? `No matches for “${q}”` : activeShelf ? 'This shelf is empty' : 'Your library is empty'}
              description={
                q
                  ? 'Try a different search — titles, authors, tags and summaries are all searched.'
                  : activeShelf
                    ? 'Use the shelf button (layers icon) on any book card to file it here — drag & drop works on desktop too.'
                    : "Paste a URL, paste raw text, or add a book — then ask AI questions about it."
              }
              action={activeShelf && !q ? undefined : { label: 'Import', onClick: () => setImportOpen(true) }}
            />
          ) : layout === 'grid' ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.documents.map((doc) => (
                <div
                  key={doc.id}
                  role="button"
                  tabIndex={0}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', doc.id)
                    e.dataTransfer.effectAllowed = 'move'
                  }}
                  onClick={() => openReader(doc.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      openReader(doc.id)
                    }
                  }}
                  className="group rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <Card className="h-full overflow-hidden pt-0 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:shadow-soft">
                    <div className="relative flex h-20 items-center justify-center bg-secondary">
                      <span className="font-display text-[2rem] leading-none text-foreground/25" aria-hidden>
                        {(doc.title.trim().charAt(0) || '·').toUpperCase()}
                      </span>
                      <span className="absolute bottom-2 left-3 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                        {doc.filePath ? 'PDF' : TYPE_META[doc.type]?.label ?? 'Doc'}
                        {/* status rides along as one quiet colored word — one
                            less floating badge per card */}
                        <span className={cn('ml-1.5 normal-case', STATUS_TEXT[doc.status])}>
                          {doc.status === 'queued' ? 'read later' : doc.status}
                        </span>
                      </span>
                      {/* Move to shelf — also the touch fallback for drag & drop */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="absolute right-[30px] top-1.5 h-7 w-7 bg-background/80 text-muted-foreground opacity-0 backdrop-blur transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                            aria-label={`Move ${doc.title} to a shelf`}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <FaLayerGroup className="h-3.5 w-3.5" />
                          </Button>
                        </DropdownMenuTrigger>
                        {/* stopPropagation: portal events bubble through the React tree — a menu
                            click would otherwise re-trigger the wrapping card's onClick/onKeyDown */}
                        <DropdownMenuContent
                          align="end"
                          className="w-56"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <DropdownMenuLabel className="text-xs text-muted-foreground">Move to shelf</DropdownMenuLabel>
                          {doc.shelfId && (
                            <DropdownMenuItem onClick={() => moveDoc(doc, null)}>
                              <FaXmark className="mr-2 h-3.5 w-3.5" /> No shelf
                            </DropdownMenuItem>
                          )}
                          {shelves.map((s) => (
                            <DropdownMenuItem key={s.id} className="justify-between gap-2" onClick={() => doc.shelfId !== s.id && moveDoc(doc, s.id, s.name)}>
                              <span className="truncate">{s.name}</span>
                              {doc.shelfId === s.id && <FaCheck className="h-3 w-3 shrink-0 text-primary" />}
                            </DropdownMenuItem>
                          ))}
                          {shelves.length > 0 && <DropdownMenuSeparator />}
                          <DropdownMenuItem onClick={() => { setShelfNameDraft(''); setShelfDialog({ mode: 'create', assignDoc: doc }) }}>
                            <FaPlus className="mr-2 h-3.5 w-3.5" /> New shelf…
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="absolute right-1.5 top-1.5 h-7 w-7 bg-background/80 text-muted-foreground opacity-0 backdrop-blur transition-opacity hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                        aria-label={`Delete ${doc.title}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          setConfirmDelete(doc)
                        }}
                      >
                        <FaTrashCan className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <CardContent className="space-y-2 p-4">
                      <p className="line-clamp-2 text-sm font-semibold leading-snug">{doc.title}</p>
                      {(doc.author || doc.summary) && <p className="line-clamp-1 text-xs text-muted-foreground">{doc.author ?? doc.summary}</p>}
                      <div className="flex items-center gap-2 pt-1">
                        <Progress value={doc.progress} className="h-1.5" />
                        <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{doc.progress}%</span>
                      </div>
                      {doc.tags && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {doc.tags.split(',').slice(0, 2).map((t) => (
                            <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">{t.trim()}</span>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border bg-card">
              {data.documents.map((doc, i) => (
                <div
                  key={doc.id}
                  role="button"
                  tabIndex={0}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', doc.id)
                    e.dataTransfer.effectAllowed = 'move'
                  }}
                  onClick={() => openReader(doc.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      openReader(doc.id)
                    }
                  }}
                  className={cn('group flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', i !== 0 && 'border-t')}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent text-primary">
                    {TYPE_META[doc.type]?.icon ?? TYPE_META.other.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{doc.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {doc.author ?? TYPE_META[doc.type]?.label ?? 'Doc'}
                      {shelfOf(doc) && <> · on “{shelfOf(doc)!.name}”</>} · updated {fmtDate(doc.updatedAt)}
                    </p>
                  </div>
                  <div className="hidden w-32 items-center gap-2 sm:flex">
                    <Progress value={doc.progress} className="h-1.5" />
                    <span className="shrink-0 text-[10px] text-muted-foreground">{doc.progress}%</span>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                        aria-label={`Move ${doc.title} to a shelf`}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        <FaLayerGroup className="h-3.5 w-3.5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="w-56"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <DropdownMenuLabel className="text-xs text-muted-foreground">Move to shelf</DropdownMenuLabel>
                      {doc.shelfId && (
                        <DropdownMenuItem onClick={() => moveDoc(doc, null)}>
                          <FaXmark className="mr-2 h-3.5 w-3.5" /> No shelf
                        </DropdownMenuItem>
                      )}
                      {shelves.map((s) => (
                        <DropdownMenuItem key={s.id} className="justify-between gap-2" onClick={() => doc.shelfId !== s.id && moveDoc(doc, s.id, s.name)}>
                          <span className="truncate">{s.name}</span>
                          {doc.shelfId === s.id && <FaCheck className="h-3 w-3 shrink-0 text-primary" />}
                        </DropdownMenuItem>
                      ))}
                      {shelves.length > 0 && <DropdownMenuSeparator />}
                      <DropdownMenuItem onClick={() => { setShelfNameDraft(''); setShelfDialog({ mode: 'create', assignDoc: doc }) }}>
                        <FaPlus className="mr-2 h-3.5 w-3.5" /> New shelf…
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                    aria-label={`Delete ${doc.title}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      setConfirmDelete(doc)
                    }}
                  >
                    <FaTrashCan className="h-3.5 w-3.5" />
                  </Button>
                  <Badge variant="outline" className={cn('shrink-0 text-[10px]', STATUS_STYLES[doc.status])}>
                    {doc.status === 'queued' ? 'read later' : doc.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div>
          {!notes ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[1, 2].map((i) => <SkeletonCard key={i} />)}
            </div>
          ) : notes.length === 0 ? (
            <EmptyState
              icon={<FaNoteSticky className="h-5 w-5" />}
              title="No quick-capture notes yet"
              description="Use the + button (or ⌘K) from anywhere to capture a note, voice memo or link. They land here."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {notes.map((n) => (
                <Card
                  key={n.id}
                  className="group relative cursor-pointer transition-shadow hover:shadow-soft"
                  onClick={() => setViewNote(n)}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium">{n.title ?? (n.source === 'voice' ? 'Voice memo' : 'Note')}</p>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground opacity-0 transition-opacity hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                        aria-label={`Delete note ${n.title ?? ''}`.trim() || 'Delete note'}
                        onClick={(e) => {
                          e.stopPropagation()
                          setConfirmDeleteNote(n)
                        }}
                      >
                        <FaTrashCan className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <p className="mt-1.5 line-clamp-5 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{n.content}</p>
                    <div className="mt-2 flex items-center gap-2 text-[10px] text-muted-foreground">
                      {n.source === 'voice' && <span className="rounded-full bg-muted px-1.5 py-0.5">voice</span>}
                      {fmtDate(n.createdAt, { month: 'short', day: 'numeric' })}
                      <span className="ml-auto opacity-0 transition-opacity group-hover:opacity-100">open</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        shelves={shelves}
        onShelfCreated={(s) => setShelves((prev) => [...prev, s])}
        onImported={(shelfName) => {
          reload()
          refreshAllDocs()
          loadShelves()
          toast({ title: 'Added to library', description: shelfName ? `Put on the “${shelfName}” shelf.` : undefined })
        }}
      />

      {/* Note viewer — notes used to be unopenable (cards had no click target,
          content truncated at five lines). Click a card to read the full note;
          Edit swaps the dialog into an editor and PATCHes the change. */}
      <Dialog open={!!viewNote} onOpenChange={(v) => { if (!v) { setViewNote(null); setEditingNote(false) } }}>
        <DialogContent className="sm:max-w-lg">
          {editingNote ? (
            <>
              <DialogHeader>
                <DialogTitle>Edit note</DialogTitle>
                <DialogDescription>Change the title or the text — saving replaces what's stored.</DialogDescription>
              </DialogHeader>
              <Input
                value={noteEditTitle}
                onChange={(e) => setNoteEditTitle(e.target.value)}
                placeholder="Title (optional)"
                aria-label="Note title"
                maxLength={200}
              />
              <Textarea
                value={noteEditBody}
                onChange={(e) => setNoteEditBody(e.target.value)}
                className="min-h-[220px]"
                aria-label="Note text"
              />
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  onClick={() => {
                    // guard unsaved work: first click warns, second discards
                    const dirty = viewNote && (noteEditBody !== viewNote.content || noteEditTitle !== (viewNote.title ?? ''))
                    if (dirty && !noteDiscardArmed) {
                      setNoteDiscardArmed(true)
                      return
                    }
                    setNoteDiscardArmed(false)
                    setEditingNote(false)
                  }}
                  disabled={noteSaving}
                >
                  {noteDiscardArmed ? 'Discard changes?' : 'Cancel'}
                </Button>
                <Button onClick={saveNoteEdit} disabled={noteSaving || !noteEditBody.trim()}>
                  {noteSaving ? <FaSpinner className="h-4 w-4 animate-spin" /> : <FaCheck className="h-4 w-4" />} Save note
                </Button>
              </div>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="pr-6">{viewNote?.title ?? (viewNote?.source === 'voice' ? 'Voice memo' : 'Note')}</DialogTitle>
                <DialogDescription>
                  {viewNote?.source === 'voice' ? 'Captured by voice' : 'Quick capture'}
                  {viewNote ? ` · ${fmtDate(viewNote.createdAt, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-[55vh] overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed">{viewNote?.content}</div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  onClick={() => {
                    if (viewNote) {
                      navigator.clipboard?.writeText(viewNote.content).then(
                        () => toast({ title: 'Copied' }),
                        () => toast({ title: 'Copy failed', variant: 'destructive' })
                      )
                    }
                  }}
                >
                  Copy text
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (!viewNote) return
                    setNoteEditTitle(viewNote.title ?? '')
                    setNoteEditBody(viewNote.content)
                    setEditingNote(true)
                  }}
                >
                  <FaPenToSquare className="h-4 w-4" /> Edit
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    if (!viewNote) return
                    // route through the confirm dialog instead of deleting instantly
                    setConfirmDeleteNote(viewNote)
                  }}
                >
                  Delete
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete confirmation (grid + list) */}
      <AlertDialog open={!!confirmDelete} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{confirmDelete?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the document{confirmDelete?.filePath ? ' and its stored PDF file' : ''}, including highlights, notes and chat history. This can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              disabled={deleteBusy}
              onClick={() => confirmDelete && deleteDoc(confirmDelete)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete confirmation for notes (card trash icon + viewer Delete) */}
      <AlertDialog open={!!confirmDeleteNote} onOpenChange={(v) => !v && setConfirmDeleteNote(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{confirmDeleteNote?.title ?? (confirmDeleteNote?.source === 'voice' ? 'Voice memo' : 'Note')}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the note and its text. This can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              disabled={deleteBusy}
              onClick={() => confirmDeleteNote && deleteNote(confirmDeleteNote)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Create / rename a shelf */}
      <Dialog open={!!shelfDialog} onOpenChange={(v) => !v && setShelfDialog(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{shelfDialog?.mode === 'rename' ? 'Rename shelf' : 'New shelf'}</DialogTitle>
            <DialogDescription>
              {shelfDialog?.mode === 'rename'
                ? 'The books stay right where they are — only the name changes.'
                : shelfDialog?.assignDoc
                  ? `Create a shelf and put “${shelfDialog.assignDoc.title}” on it.`
                  : 'Shelves group related books — a thesis, a course, a research thread.'}
            </DialogDescription>
          </DialogHeader>
          <Input
            value={shelfNameDraft}
            onChange={(e) => setShelfNameDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submitShelfDialog() }}
            placeholder="Shelf name — e.g. Thesis reading"
            aria-label="Shelf name"
            autoFocus
            maxLength={60}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShelfDialog(null)}>Cancel</Button>
            <Button onClick={submitShelfDialog} disabled={!shelfNameDraft.trim()}>
              {shelfDialog?.mode === 'rename' ? 'Rename' : 'Create shelf'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete shelf — books always survive (they become unshelved) */}
      <AlertDialog open={!!confirmShelfDelete} onOpenChange={(v) => !v && setConfirmShelfDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete shelf “{confirmShelfDelete?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The {confirmShelfDelete?._count?.documents ?? 0} book{confirmShelfDelete?._count?.documents === 1 ? '' : 's'} on this shelf stay in your library — they just become unshelved. This can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              onClick={() => confirmShelfDelete && deleteShelf(confirmShelfDelete)}
            >
              Delete shelf
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function ImportDialog({ open, onOpenChange, onImported, shelves, onShelfCreated }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onImported: (shelfName?: string) => void
  shelves: ShelfItem[]
  onShelfCreated: (s: ShelfItem) => void
}) {
  const [mode, setMode] = useState<'pdf' | 'url' | 'paste'>('pdf')
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [type, setType] = useState('article')
  const [tags, setTags] = useState('')
  const [content, setContent] = useState('')
  const [busy, setBusy] = useState(false)
  const [uploadPct, setUploadPct] = useState<number | null>(null)
  const [importErrors, setImportErrors] = useState<{ url?: string; title?: string; content?: string }>({})
  const [file, setFile] = useState<File | null>(null)
  const [dragOver, setDragOver] = useState(false)
  // Where does this book go? 'none' = the common space every book shares.
  const [shelfChoice, setShelfChoice] = useState('none')
  const [creatingShelf, setCreatingShelf] = useState(false)
  const [newShelfName, setNewShelfName] = useState('')
  const { toast } = useToast()

  // Fresh start every time the dialog opens — no shelf choice leaks between imports.
  useEffect(() => {
    if (open) {
      setShelfChoice('none')
      setCreatingShelf(false)
      setNewShelfName('')
    }
  }, [open])

  // Upload path map (the mode probe keeps local/VPS disk streaming working):
  // r2       → one presigned PUT straight to Cloudflare R2: any file size in
  //            a single request, real progress, and neither the vercel.com
  //            upload gateway nor the 4.5 MB serverless request cap involved.
  // ≤ 4.2 MB → direct-to-Blob via the @vercel/blob client (bytes bypass the
  //            serverless function and its 4.5 MB request cap), with our own
  //            /api/documents/blob/relay as the fallback.
  // > 4.2 MB → staged chunks (/api/documents/blob/staged/*): the file is cut
  //            into ≤4 MB pieces that each pass through a function — the only
  //            route that always reaches Blob, since some networks/WAFs block
  //            the vercel.com/api/blob gateway the @vercel/blob client PUTs
  //            to — and the pieces are assembled server-side with a multipart
  //            upload, which has no size limit. Large books go here FIRST:
  //            a failed multi-MB gateway PUT is a slow way to discover that
  //            the network blocks it.
  // Resolves with the created document (id) so the book can be filed onto the
  // chosen shelf right after the upload; the success toast is composed in submit().
  async function uploadPdf(): Promise<{ document: { id: string } | null; pages: number; chars: number; warning?: string }> {
    if (!file) throw new Error('Choose a PDF first')
    setUploadPct(0)

    const DIRECT_MAX_BYTES = 4.2 * 1024 * 1024

    let uploadMode: 'r2' | 'blob' | 'server' = 'server'
    try {
      const probe = await fetch('/api/documents/upload-url')
      if (probe.ok) {
        const mode = (await probe.json()).mode
        if (mode === 'r2' || mode === 'blob') uploadMode = mode
      }
    } catch {
      uploadMode = 'server'
    }

    if (uploadMode === 'r2' && file) {
      const uploadedRef = await r2Upload(file)
      setUploadPct(100)
      return finishImport(uploadedRef)
    }

    if (uploadMode === 'blob' && file) {
      let uploadedUrl: string
      if (file.size <= DIRECT_MAX_BYTES) {
        try {
          const { upload } = await import('@vercel/blob/client')
          const blob = await upload(file.name, file, {
            access: 'public',
            handleUploadUrl: '/api/documents/upload-url',
            onUploadProgress: (p) => setUploadPct(Math.min(99, Math.round(p.percentage))),
          })
          uploadedUrl = blob.url
        } catch (directErr) {
          console.warn('Direct-to-Blob upload failed — trying the server relay fallback', directErr)
          uploadedUrl = await relayUpload(file)
        }
      } else {
        uploadedUrl = await stagedUpload(file)
      }
      setUploadPct(100)
      return finishImport(uploadedUrl)
    }

    return new Promise((resolve, reject) => {
      const params = new URLSearchParams({ name: file.name })
      if (author.trim()) params.set('author', author.trim())
      if (tags.trim()) params.set('tags', tags.trim())
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `/api/documents/pdf/stream?${params.toString()}`)
      xhr.setRequestHeader('Content-Type', 'application/pdf')
      xhr.responseType = 'json'
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) setUploadPct(Math.min(99, Math.round((e.loaded / e.total) * 100)))
      }
      xhr.upload.onload = () => setUploadPct(100)
      xhr.onload = () => {
        const data = (xhr.response ?? {}) as { document?: { id: string }; pages?: number; chars?: number; warning?: string; error?: string }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve({ document: data.document ?? null, pages: data.pages ?? 0, chars: data.chars ?? 0, warning: data.warning })
        } else {
          reject(new Error(data.error || `Upload failed (${xhr.status})`))
        }
      }
      xhr.onerror = () => reject(new Error('Upload failed — check your connection and try again'))
      xhr.onabort = () => reject(new Error('Upload cancelled'))
      xhr.send(file)
    })
  }

  // Shared tail of the cloud upload paths: register the stored file as a
  // document (the server re-validates ownership, size and the PDF magic).
  async function finishImport(storageRef: string): Promise<{ document: { id: string } | null; pages: number; chars: number; warning?: string }> {
    const res = await fetch('/api/documents/pdf/from-blob', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storageRef,
        name: file!.name,
        ...(author.trim() ? { author: author.trim() } : {}),
        ...(tags.trim() ? { tags: tags.trim() } : {}),
      }),
    })
    const data = (await res.json().catch(() => ({}))) as { document?: { id: string }; pages?: number; chars?: number; warning?: string; extractPending?: boolean; error?: string }
    if (!res.ok) throw new Error(data.error || `Import failed (${res.status})`)
    // Large books are recorded instantly; their text extraction runs in a
    // separate request so it can never fail (or time out) the upload itself.
    if (data.extractPending && data.document?.id) {
      const docId = data.document.id
      fetch(`/api/documents/${docId}/extract`, { method: 'POST' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { warning?: string } | null) => {
          if (j?.warning) toast({ title: 'Text extraction note', description: j.warning })
        })
        .catch(() => {})
    }
    return { document: data.document ?? null, pages: data.pages ?? 0, chars: data.chars ?? 0, warning: data.warning }
  }

  // Cloudflare R2 path: ask for a presigned PUT, then send the WHOLE file in
  // one request from the browser to R2 — real progress events, no size cap
  // beyond the 200 MB limit, and no Vercel infrastructure in the data path.
  async function r2Upload(f: File): Promise<string> {
    const beginRes = await fetch('/api/documents/upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: f.name, size: f.size, contentType: 'application/pdf' }),
    })
    const beginData = (await beginRes.json().catch(() => ({}))) as { uploadUrl?: string; storageRef?: string; error?: string }
    if (!beginRes.ok || !beginData.uploadUrl || !beginData.storageRef) {
      throw new Error(beginData.error || `Upload could not start (${beginRes.status})`)
    }

    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('PUT', beginData.uploadUrl!)
      xhr.setRequestHeader('Content-Type', 'application/pdf')
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) setUploadPct(Math.min(99, Math.round((e.loaded / e.total) * 100)))
      }
      xhr.upload.onload = () => setUploadPct(100)
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve()
        else reject(new Error(`Upload failed (${xhr.status}) — please try again`))
      }
      xhr.onerror = () => reject(new Error('Upload failed — check your connection and try again'))
      xhr.onabort = () => reject(new Error('Upload cancelled'))
      xhr.send(f)
    })
    return beginData.storageRef!
  }

  // Small-file fallback: the whole file as one raw body through our own
  // function — possible only because ≤4.2 MB fits under Vercel's 4.5 MB
  // request cap. XHR instead of fetch for real upload progress events.
  function relayUpload(f: File): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `/api/documents/blob/relay?name=${encodeURIComponent(f.name)}`)
      xhr.responseType = 'json'
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) setUploadPct(Math.min(99, Math.round((e.loaded / e.total) * 100)))
      }
      xhr.upload.onload = () => setUploadPct(100)
      xhr.onload = () => {
        const data = (xhr.response ?? {}) as { url?: string; error?: string }
        if (xhr.status >= 200 && xhr.status < 300 && data.url) resolve(data.url)
        else reject(new Error(data.error || `Backup upload failed (${xhr.status})`))
      }
      xhr.onerror = () => reject(new Error('Backup upload failed — check your connection and try again'))
      xhr.onabort = () => reject(new Error('Upload cancelled'))
      xhr.send(f)
    })
  }

  // Large-file path: begin → ≤4 MB chunks (2 in flight, 3 attempts each) →
  // server-side multipart assembly → final blob URL. Progress is reported
  // per completed chunk; ordering is restored server-side from the index.
  async function stagedUpload(f: File): Promise<string> {
    const CHUNK_BYTES = 4 * 1024 * 1024
    const firstBytes = await f.slice(0, 8192).arrayBuffer()

    const beginRes = await fetch('/api/documents/blob/staged/begin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: f.name, size: f.size, firstBytes: bytesToBase64(firstBytes) }),
    })
    const beginData = (await beginRes.json().catch(() => ({}))) as { uploadId?: string; error?: string }
    if (!beginRes.ok || !beginData.uploadId) {
      throw new Error(beginData.error || `Upload could not start (${beginRes.status})`)
    }
    const uploadId = beginData.uploadId

    const totalChunks = Math.ceil(f.size / CHUNK_BYTES)
    let doneBytes = 0
    let nextChunk = 0

    async function chunkWorker() {
      while (nextChunk < totalChunks) {
        const index = nextChunk++
        const slice = f.slice(index * CHUNK_BYTES, Math.min((index + 1) * CHUNK_BYTES, f.size))
        let lastError: unknown = null
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const res = await fetch(
              `/api/documents/blob/staged/chunk?uploadId=${encodeURIComponent(uploadId)}&index=${index}&total=${totalChunks}`,
              { method: 'POST', body: slice }
            )
            const data = (await res.json().catch(() => ({}))) as { error?: string }
            if (!res.ok) throw new Error(data.error || `Chunk ${index + 1}/${totalChunks} failed (${res.status})`)
            doneBytes += slice.size
            setUploadPct(Math.min(99, Math.round((doneBytes / f.size) * 100)))
            lastError = null
            break
          } catch (err) {
            lastError = err
            await new Promise((r) => setTimeout(r, 600 * (attempt + 1)))
          }
        }
        if (lastError) {
          throw lastError instanceof Error ? lastError : new Error(`Chunk ${index + 1}/${totalChunks} failed`)
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(2, totalChunks) }, () => chunkWorker()))

    const doneRes = await fetch('/api/documents/blob/staged/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uploadId, name: f.name }),
    })
    const doneData = (await doneRes.json().catch(() => ({}))) as { url?: string; error?: string }
    if (!doneRes.ok || !doneData.url) {
      throw new Error(doneData.error || `Finishing the upload failed (${doneRes.status})`)
    }
    return doneData.url
  }

  function bytesToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer)
    let binary = ''
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
    return btoa(binary)
  }

  // Create a shelf right from inside the import flow; it ends up pre-selected.
  async function createShelfInline() {
    const name = newShelfName.trim()
    if (!name) return
    try {
      const d = await api.post<{ shelf: ShelfItem }>('/api/shelves', { name })
      onShelfCreated(d.shelf)
      setShelfChoice(d.shelf.id)
      setCreatingShelf(false)
      setNewShelfName('')
      toast({ title: 'Shelf added', description: `“${d.shelf.name}” will take this book.` })
    } catch (e) {
      toast({ title: 'Could not create shelf', description: e instanceof Error ? e.message : 'Try again', variant: 'destructive' })
    }
  }

  // File the freshly created book onto the chosen shelf. The PATCH route
  // validates ownership, and a failed move never undoes a successful import —
  // the book just stays in the common space.
  async function assignToShelf(docId: string): Promise<string | null> {
    if (shelfChoice === 'none') return null
    const shelf = shelves.find((s) => s.id === shelfChoice)
    if (!shelf) return null
    try {
      await api.patch(`/api/documents/${docId}`, { shelfId: shelf.id })
      return shelf.name
    } catch {
      toast({ title: 'Shelf move failed', description: `The book was imported but couldn't be put on “${shelf.name}” — move it from its card.`, variant: 'destructive' })
      return null
    }
  }

  async function submit() {
    // inline validation — flag the field itself instead of a vanishing toast
    const errs: { url?: string; title?: string; content?: string } = {}
    if (mode === 'url' && !url.trim()) errs.url = 'Paste a link first'
    if (mode === 'paste') {
      if (!title.trim()) errs.title = 'Give it a title'
      if (!content.trim()) errs.content = 'Paste some content'
    }
    setImportErrors(errs)
    if (errs.url || errs.title || errs.content) return
    setBusy(true)
    try {
      let shelfName: string | null = null
      if (mode === 'pdf') {
        const r = await uploadPdf()
        shelfName = r.document ? await assignToShelf(r.document.id) : null
        const detail = r.warning
          ? r.warning
          : `${r.pages} pages — opens with its original layout in the viewer${r.chars ? ` · ${Math.round(r.chars / 1000)}k characters extracted for highlights & AI` : ''}.`
        toast({ title: 'PDF imported', description: shelfName ? `${detail} Put on the “${shelfName}” shelf.` : detail })
      } else if (mode === 'url') {
        const d = await api.post<{ document: { id: string }; extractPending?: boolean }>('/api/documents', { title: url, source: url.trim(), autoExtract: true, status: 'queued', type: 'url' })
        // Large PDFs from URLs are stored unparsed — kick the background
        // extractor exactly like the file-upload path does.
        if (d.extractPending && d.document?.id) {
          const docId = d.document.id
          fetch(`/api/documents/${docId}/extract`, { method: 'POST' })
            .then((r) => (r.ok ? r.json() : null))
            .then((j: { warning?: string } | null) => {
              if (j?.warning) toast({ title: 'Text extraction note', description: j.warning })
            })
            .catch(() => {})
        }
        shelfName = await assignToShelf(d.document.id)
      } else if (mode === 'paste') {
        const d = await api.post<{ document: { id: string } }>('/api/documents', { title, author, type, tags, content, status: 'reading' })
        shelfName = await assignToShelf(d.document.id)
      }
      setUrl(''); setTitle(''); setAuthor(''); setTags(''); setContent(''); setFile(null)
      setShelfChoice('none'); setCreatingShelf(false); setNewShelfName('')
      onOpenChange(false)
      onImported(shelfName ?? undefined)
    } catch (e) {
      toast({ title: 'Import failed', description: e instanceof Error ? e.message : 'Try again', variant: 'destructive' })
    } finally {
      setBusy(false)
      setUploadPct(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import to library</DialogTitle>
          <DialogDescription>Bring in anything — PDFs, articles, raw text or books.</DialogDescription>
        </DialogHeader>
        <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="pdf" className="gap-1.5"><FaFileArrowUp className="h-3.5 w-3.5" /> PDF</TabsTrigger>
            <TabsTrigger value="url" className="gap-1.5"><FaLink className="h-3.5 w-3.5" /> URL</TabsTrigger>
            <TabsTrigger value="paste" className="gap-1.5"><FaPaste className="h-3.5 w-3.5" /> Text</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="space-y-3">
          {mode === 'pdf' ? (
            <>
              <label
                onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragOver(false)
                  const f = e.dataTransfer.files?.[0]
                  if (f && f.name.toLowerCase().endsWith('.pdf')) setFile(f)
                }}
                className={cn(
                  'flex min-h-[120px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-colors',
                  dragOver ? 'border-primary bg-primary/5' : 'hover:border-primary/50 hover:bg-muted/40'
                )}
              >
                <FaFileArrowUp className="h-6 w-6 text-primary" />
                {file ? (
                  <>
                    <span className="text-sm font-medium">{file.name}</span>
                    <span className="text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(1)} MB — click to change</span>
                  </>
                ) : (
                  <>
                    <span className="text-sm font-medium">Drop a PDF here or click to browse</span>
                    <span className="text-xs text-muted-foreground">Up to 200 MB — scanned PDFs without text still open in the viewer</span>
                  </>
                )}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  aria-label="Choose PDF file"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <Input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Author (optional)" aria-label="Author" />
                <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Tags, comma separated" aria-label="Tags" />
              </div>
            </>
          ) : mode === 'url' ? (
            <>
              <Input
                value={url}
                onChange={(e) => { setUrl(e.target.value); if (importErrors.url) setImportErrors((p) => ({ ...p, url: undefined })) }}
                placeholder="https://arxiv.org/pdf/1706.03762 or any article URL"
                aria-label="Article URL"
                aria-invalid={!!importErrors.url}
                className={importErrors.url ? 'border-danger focus-visible:ring-danger/40' : undefined}
                autoFocus
              />
              {importErrors.url && <p className="text-[11px] text-danger">{importErrors.url}</p>}
              <p className="text-xs text-muted-foreground">
                Direct PDF links keep their original layout in the embedded viewer; other links become clean reading text.
              </p>
            </>
          ) : (
            <>
              <Input
                value={title}
                onChange={(e) => { setTitle(e.target.value); if (importErrors.title) setImportErrors((p) => ({ ...p, title: undefined })) }}
                placeholder="Title"
                aria-label="Title"
                aria-invalid={!!importErrors.title}
                className={importErrors.title ? 'border-danger focus-visible:ring-danger/40' : undefined}
              />
              {importErrors.title && <p className="text-[11px] text-danger">{importErrors.title}</p>}
              <Textarea
                value={content}
                onChange={(e) => { setContent(e.target.value); if (importErrors.content) setImportErrors((p) => ({ ...p, content: undefined })) }}
                placeholder="Paste the full text here — the AI will use it to answer questions."
                className="min-h-[140px]"
                aria-label="Content"
                aria-invalid={!!importErrors.content}
              />
              {importErrors.content && <p className="text-[11px] text-danger">{importErrors.content}</p>}
            </>
          )}
          {mode === 'url' && (
            <div className="grid grid-cols-2 gap-3">
              <Input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Author (optional)" aria-label="Author" />
              <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Tags, comma separated" aria-label="Tags" />
            </div>
          )}
        </div>
        {/* Which shelf does this book live on? 'none' = the common space every
            book shares; a named shelf files it under the bookcase above. */}
        <div className="space-y-1.5">
          <Label htmlFor="import-shelf">Add to shelf</Label>
          {creatingShelf ? (
            <div className="flex items-center gap-2">
              <Input
                value={newShelfName}
                onChange={(e) => setNewShelfName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); createShelfInline() } }}
                placeholder="New shelf name — e.g. Thesis reading"
                aria-label="New shelf name"
                autoFocus
                maxLength={60}
                className="flex-1"
              />
              <Button variant="outline" onClick={createShelfInline} disabled={!newShelfName.trim()}>
                Create
              </Button>
              <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={() => { setCreatingShelf(false); setNewShelfName('') }} aria-label="Cancel new shelf">
                <FaXmark className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <Select
              value={shelfChoice}
              onValueChange={(v) => {
                if (v === '__new') {
                  setNewShelfName('')
                  setCreatingShelf(true)
                } else {
                  setShelfChoice(v)
                }
              }}
            >
              <SelectTrigger id="import-shelf" className="w-full" aria-label="Shelf to add this book to">
                <SelectValue placeholder="Common space (all books)" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Common space (all books)</SelectItem>
                {shelves.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
                <SelectItem value="__new" className="text-primary">
                  <span className="flex items-center gap-1.5"><FaPlus className="h-3 w-3" /> New shelf…</span>
                </SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>
        {mode === 'pdf' && busy && uploadPct !== null && (
          <div className="space-y-1.5">
            <Progress value={uploadPct} aria-label="Upload progress" />
            <p className="text-xs text-muted-foreground">
              {uploadPct < 100
                ? <>Uploading… {uploadPct}% <span className="opacity-60">(large files stream straight to disk)</span></>
                : 'Upload complete — extracting text for highlights & AI…'}
            </p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy && uploadPct !== null && uploadPct < 100}>Cancel</Button>
          <Button onClick={submit} disabled={busy || (mode === 'pdf' && !file)}>
            {busy && <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" />}
            <FaRegBookmark className="mr-1.5 h-4 w-4" />
            {mode === 'pdf'
              ? (busy
                ? (uploadPct !== null && uploadPct < 100 ? 'Uploading…' : 'Extracting text…')
                : 'Upload & extract')
              : 'Add to library'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
