'use client'

import { FaArrowTrendUp, FaBook, FaBookmark, FaBullseye, FaChevronDown, FaChevronUp, FaCircleCheck, FaEnvelopeOpen, FaFlask, FaLightbulb, FaMagnifyingGlass, FaNewspaper, FaPlus, FaRegBookmark, FaRotate, FaSliders, FaSpinner, FaTrashCan, FaUpRightFromSquare, FaWandMagicSparkles, FaWrench } from 'react-icons/fa6'
import { useEffect, useMemo, useState } from 'react'
import { api, fmtDate, useApi } from '@/lib/client'
import type { NewsArticle, Paper } from '@/lib/types'
import { useUI } from '@/lib/nav-config'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { useAutoSync } from '@/hooks/use-auto-sync'
import { cleanAiDashes, cn } from '@/lib/utils'
import { EmptyState, FilterBar, GhostSelect, PageHeader, ProgressRing, Segmented, ToggleChip } from '@/components/shared'
import { timeAgo } from '@/lib/timeago'
import { logContentOpen, markViewVisited, useFresh } from '@/lib/fresh'

const CATEGORIES = [
  { key: 'all', label: 'All' },
  { key: 'company', label: 'Companies' },
  { key: 'lab', label: 'Labs' },
  { key: 'newsletter', label: 'Newsletters' },
  { key: 'blog', label: 'Blogs' },
]

const RANGES = [
  { key: 'all', label: 'Any time' },
  { key: 'day', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'year', label: 'This year' },
]

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return 'web'
  }
}

function SourceFavicon({ url, source }: { url: string; source: string | null }) {
  const [failed, setFailed] = useState(false)
  const host = hostOf(url)
  const letter = (source ?? host).charAt(0).toUpperCase()
  if (failed) {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold" aria-hidden>
        {letter}
      </span>
    )
  }
  return (
    <img
      src={`https://www.google.com/s2/favicons?domain=${host}&sz=64`}
      alt=""
      width={32}
      height={32}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-8 w-8 shrink-0 rounded-lg border bg-white object-contain p-1"
    />
  )
}

// ═══════════════════════════════ NEWS TAB ═══════════════════════════════

function NewsTab() {
  const { toast } = useToast()
  const [category, setCategory] = useState('all')
  const [savedOnly, setSavedOnly] = useState(false)
  const [range, setRange] = useState('all')
  const [source, setSource] = useState('all')
  const [qInput, setQInput] = useState('')
  const [q, setQ] = useState('')
  const [fetching, setFetching] = useState(false)
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const [markingRead, setMarkingRead] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)

  // debounce the search box: the useApi URL embeds q, so per-keystroke state
  // would fire one GET per character (and evict entries from the shared cache)
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 300)
    return () => clearTimeout(t)
  }, [qInput])

  const { data, loading, reload, setData } = useApi<{ articles: NewsArticle[]; sources: { name: string; count: number }[] }>(
    `/api/news?category=${category}&range=${range}&source=${encodeURIComponent(source)}${savedOnly ? '&saved=1' : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`
  )

  const articles = data?.articles ?? []

  // Auto-refresh: empty feed or data older than 3h triggers a silent background
  // fetch (first visit included), the manual button below stays for instant pulls.
  const { autoFetching, lastFetchedAt, manualSync } = useAutoSync({
    key: 'news',
    statusEndpoint: '/api/news/status',
    fetchEndpoint: '/api/news/fetch',
    onAutoFetched: () => {
      reload()
      toast({ title: 'News refreshed', description: 'New stories were pulled in the background.' })
    },
  })

  async function fetchNews() {
    setFetching(true)
    try {
      const r = await manualSync()
      if (!r) {
        toast({ title: 'News fetch failed', description: 'Try again in a moment.', variant: 'destructive' })
      } else {
        const okSources = r.perSource?.filter((s) => s.ok).length ?? 0
        toast({
          title: `Fetched ${r.totalNew} new stories from real feeds`,
          description: `${okSources}/${r.perSource?.length ?? 0} sources responded.`,
        })
      }
      reload()
    } finally {
      setFetching(false)
    }
  }

  async function toggleSave(a: NewsArticle) {
    const saved = !a.saved
    setData({ ...(data ?? { articles: [], sources: [] }), articles: articles.map((x) => (x.id === a.id ? { ...x, saved } : x)) })
    try {
      await api.patch(`/api/news/${a.id}`, { saved })
    } catch {
      // roll the optimistic flip back AND say so, a silently re-flipping
      // bookmark reads like the app ignored the tap
      reload()
      toast({ title: 'Could not save that story', description: 'Check your connection and try again.', variant: 'destructive' })
    }
  }

  async function markRead(a: NewsArticle) {
    if (a.read) return
    try {
      await api.patch(`/api/news/${a.id}`, { read: true })
      logContentOpen('news', a.id)
      setData({ ...(data ?? { articles: [], sources: [] }), articles: articles.map((x) => (x.id === a.id ? { ...x, read: true } : x)) })
    } catch {
      toast({ title: 'Could not mark that story as read', description: 'Check your connection and try again.', variant: 'destructive' })
    }
  }

  const unreadCount = articles.filter((a) => !a.read).length

  // ── Today's pick, the curiosity anchor ────────────────────────────
  // One unread story, deterministic per calendar day: the freshest unread
  // items (top 8) rotate by day number, so every visit has a chance of a
  // different headline above the fold, the tab never looks identical.
  const showHero = !q && !savedOnly && source === 'all' && category === 'all'
  const hero = useMemo(() => {
    const pool = articles
      .filter((a) => !a.read)
      .sort((a, b) => new Date(b.publishedAt ?? b.createdAt).getTime() - new Date(a.publishedAt ?? a.createdAt).getTime())
      .slice(0, 8)
    if (pool.length === 0) return null
    return pool[Math.floor(Date.now() / 86_400_000) % pool.length]
  }, [articles])

  async function markAllRead() {
    setMarkingRead(true)
    try {
      await api.patch('/api/news', { markAllRead: true })
      setData({ ...(data ?? { articles: [], sources: [] }), articles: articles.map((x) => ({ ...x, read: true })) })
      toast({ title: `Marked ${unreadCount} stories as read` })
    } catch {
      toast({ title: 'Could not mark stories as read', variant: 'destructive' })
    } finally {
      setMarkingRead(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Today's pick, the ONE loud element; the glow marks it as special */}
      {showHero && hero && (
        <section
          aria-label="Today's pick"
          className="hero-glow card-lift overflow-hidden rounded-xl border bg-card p-6 shadow-soft"
        >
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
            <FaWandMagicSparkles className="h-3 w-3" aria-hidden /> Today&apos;s pick
          </div>
          <a
            href={hero.url}
            target="_blank"
            rel="noreferrer"
            onClick={() => markRead(hero)}
            className="mt-2.5 block max-w-3xl text-xl font-semibold leading-snug tracking-[-0.015em] transition-colors hover:text-primary"
          >
            {hero.title}
          </a>
          {hero.summary && <p className="mt-2 max-w-3xl line-clamp-2 text-sm leading-relaxed text-muted-foreground">{cleanAiDashes(hero.summary)}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <a
              href={hero.url}
              target="_blank"
              rel="noreferrer"
              onClick={() => markRead(hero)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Read story <FaUpRightFromSquare className="h-3 w-3" aria-hidden />
            </a>
            <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground" onClick={() => toggleSave(hero)}>
              {hero.saved ? <FaBookmark className="mr-1.5 h-3.5 w-3.5 text-primary" /> : <FaRegBookmark className="mr-1.5 h-3.5 w-3.5" />}
              {hero.saved ? 'Saved' : 'Save for later'}
            </Button>
            <span className="ml-auto text-xs text-muted-foreground">
              {hero.source ?? hostOf(hero.url)} · {hero.publishedAt ? timeAgo(hero.publishedAt) : fmtDate(hero.createdAt, { month: 'short', day: 'numeric' })}
            </span>
          </div>
        </section>
      )}

      {/* One quiet control line on a phone, the category lens stays visible,
          everything else collapses behind the Filters toggle. ≥sm keeps the
          full inline row. */}
      <div className="sm:hidden">
        <Segmented
          value={category}
          onChange={setCategory}
          options={CATEGORIES.map((c) => ({ value: c.key, label: c.label }))}
          ariaLabel="Story category"
          className="max-w-full"
        />
      </div>
      <FilterBar
        search={{ value: qInput, onChange: setQInput, placeholder: 'Search stories…', ariaLabel: 'Search news' }}
        activeCount={(savedOnly ? 1 : 0) + (source !== 'all' ? 1 : 0) + (range !== 'all' ? 1 : 0)}
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        onReset={() => { setSavedOnly(false); setSource('all'); setRange('all') }}
        mobileTrailing={
          articles.length > 0 ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground"
              onClick={fetchNews}
              disabled={fetching || autoFetching}
              title={lastFetchedAt && !fetching && !autoFetching ? `Pull fresh stories now · updated ${timeAgo(lastFetchedAt)}` : 'Pull fresh stories now'}
            >
              {(fetching || autoFetching) ? <FaSpinner className="animate-spin" /> : <FaRotate />}
            </Button>
          ) : undefined
        }
        desktop={
          <div className="flex flex-wrap items-center gap-1.5">
            <Segmented
              value={category}
              onChange={setCategory}
              options={CATEGORIES.map((c) => ({ value: c.key, label: c.label }))}
              ariaLabel="Story category"
            />
            <ToggleChip active={savedOnly} onClick={() => setSavedOnly((v) => !v)} ariaLabel="Saved stories only">
              <FaBookmark /> Saved
            </ToggleChip>

            <div className="ml-auto flex flex-wrap items-center gap-1">
              {data && data.sources.length > 1 && (
                <GhostSelect
                  value={source}
                  onChange={setSource}
                  ariaLabel="Filter by source"
                  options={[
                    { value: 'all', label: 'All sources' },
                    ...data.sources.map((s) => ({ value: s.name, label: `${s.name} (${s.count})` })),
                  ]}
                />
              )}
              <GhostSelect
                value={range}
                onChange={setRange}
                ariaLabel="Time range"
                options={RANGES.map((r) => ({ value: r.key, label: r.label }))}
              />
              <div className="relative w-full sm:w-44">
                <FaMagnifyingGlass className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search stories…" className="h-8 rounded-[10px] bg-muted/50 pl-8 text-xs" aria-label="Search news" />
              </div>
              <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
              {articles.length > 0 && unreadCount > 0 && (
                <Button variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground" onClick={markAllRead} disabled={markingRead} title="Mark every story as read">
                  {markingRead ? <FaSpinner className="mr-1 h-3.5 w-3.5 animate-spin" /> : <FaEnvelopeOpen className="mr-1 h-3.5 w-3.5" />}
                  Mark read · {unreadCount}
                </Button>
              )}
              {articles.length > 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground"
                  onClick={fetchNews}
                  disabled={fetching || autoFetching}
                  title={lastFetchedAt && !fetching && !autoFetching ? `Pull fresh stories now · updated ${timeAgo(lastFetchedAt)}` : 'Pull fresh stories now'}
                >
                  {(fetching || autoFetching) ? <FaSpinner className="animate-spin" /> : <FaRotate />}
                </Button>
              )}
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={() => setSourcesOpen(true)} title="Manage sources">
                <FaSliders />
              </Button>
            </div>
          </div>
        }
      >
        <ToggleChip active={savedOnly} onClick={() => setSavedOnly((v) => !v)} ariaLabel="Saved stories only">
          <FaBookmark /> Saved
        </ToggleChip>
        {data && data.sources.length > 1 && (
          <GhostSelect
            value={source}
            onChange={setSource}
            ariaLabel="Filter by source"
            options={[
              { value: 'all', label: 'All sources' },
              ...data.sources.map((s) => ({ value: s.name, label: `${s.name} (${s.count})` })),
            ]}
          />
        )}
        <GhostSelect
          value={range}
          onChange={setRange}
          ariaLabel="Time range"
          options={RANGES.map((r) => ({ value: r.key, label: r.label }))}
        />
        {articles.length > 0 && unreadCount > 0 && (
          <Button variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground" onClick={markAllRead} disabled={markingRead} title="Mark every story as read">
            {markingRead ? <FaSpinner className="mr-1 h-3.5 w-3.5 animate-spin" /> : <FaEnvelopeOpen className="mr-1 h-3.5 w-3.5" />}
            Mark read · {unreadCount}
          </Button>
        )}
        <Button variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground" onClick={() => setSourcesOpen(true)} title="Manage sources">
          <FaSliders className="mr-1 h-3.5 w-3.5" /> Sources
        </Button>
      </FilterBar>

      {/* The feed, one calm hairline list: titles aligned, read stories fade,
          actions revealed on hover. Scanning one column beats zig-zagging
          between card grids. */}
      {loading ? (
        <div className="divide-y overflow-hidden rounded-[10px] border bg-card shadow-soft">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-4">
              <Skeleton className="h-8 w-8 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      ) : articles.length === 0 ? (
        <EmptyState
          icon={autoFetching ? <FaSpinner className="h-5 w-5 animate-spin" /> : <FaNewspaper className="h-5 w-5" />}
          title={
            q || savedOnly || source !== 'all'
              ? 'Nothing matches these filters'
              : autoFetching
                ? 'Fetching your first stories…'
                : 'No stories available yet'
          }
          description={
            q || savedOnly || source !== 'all'
              ? 'Try widening the time range or clearing filters.'
              : autoFetching
                ? 'Fetching fresh stories, from here on it happens automatically.'
                : 'The feed fills itself automatically, or pull fresh stories now.'
          }
          action={q || savedOnly || source !== 'all' || autoFetching ? undefined : { label: 'Fetch latest now', onClick: fetchNews }}
        />
      ) : (
        <>
          <div className="flex items-baseline gap-2 pt-1">
            <h2 className="text-[13px] font-semibold tracking-[-0.01em]">
              {savedOnly ? 'Saved stories' : q ? 'Search results' : 'Latest stories'}
            </h2>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">{articles.length}</span>
          </div>
          <div className="divide-y overflow-hidden rounded-[10px] border bg-card shadow-soft">
            {articles.map((a) => (
              <article key={a.id} className={cn('feed-row group flex items-start gap-3 px-4 py-3.5', a.read && 'opacity-55')}>
                <SourceFavicon url={a.url} source={a.source} />
                <div className="min-w-0 flex-1">
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => markRead(a)}
                    className="block line-clamp-2 text-sm font-medium leading-snug transition-colors hover:text-primary sm:line-clamp-1"
                  >
                    {a.title}
                  </a>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    {!a.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                    <span className="shrink-0 font-medium text-foreground/70">{a.source ?? hostOf(a.url)}</span>
                    <span className="shrink-0">{a.publishedAt ? timeAgo(a.publishedAt) : fmtDate(a.createdAt, { month: 'short', day: 'numeric' })}</span>
                    {a.saved && <FaBookmark className="h-3 w-3 shrink-0 text-primary" aria-label="Saved" />}
                    {a.summary && <span className="hidden min-w-0 truncate md:inline">· {cleanAiDashes(a.summary)}</span>}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                  aria-label={a.saved ? 'Remove from saved' : 'Save for later'}
                  onClick={() => toggleSave(a)}
                >
                  {a.saved ? <FaBookmark className="h-4 w-4 text-primary" /> : <FaRegBookmark className="h-4 w-4" />}
                </Button>
              </article>
            ))}
          </div>
        </>
      )}

      <SourcesDialog open={sourcesOpen} onOpenChange={setSourcesOpen} />
    </div>
  )
}

// ═══════════════════════════════ PAPERS TAB ══════════════════════════════

function PaperAnalysis({ paper }: { paper: Paper }) {
  const results = useMemo<string[]>(() => {
    if (!paper.results) return []
    try { return JSON.parse(paper.results) } catch { return [] }
  }, [paper.results])

  const sections = [
    { icon: <FaWrench className="h-3.5 w-3.5" />, label: 'Problem it solves', body: paper.problem },
    { icon: <FaLightbulb className="h-3.5 w-3.5" />, label: "What's new (innovation)", body: paper.innovation },
    { icon: <FaCircleCheck className="h-3.5 w-3.5" />, label: 'Key results', body: null, list: results },
    { icon: <FaBullseye className="h-3.5 w-3.5" />, label: 'Why it matters', body: paper.whyMatters },
  ].filter((s) => s.body || (s.list && s.list.length > 0))

  if (sections.length === 0) return null

  return (
    <div className="mt-3 space-y-3 rounded-xl border bg-muted/30 p-3.5">
      {sections.map((s) => (
        <div key={s.label}>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
            {s.icon} {s.label}
          </p>
          {s.body && <p className="mt-1 text-xs leading-relaxed text-foreground/90">{s.body}</p>}
          {s.list && s.list.length > 0 && (
            <ul className="mt-1 space-y-1">
              {s.list.map((r, i) => (
                <li key={i} className="flex gap-1.5 text-xs leading-relaxed text-foreground/90">
                  <span className="text-primary">▸</span> {r}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  )
}

function PaperCard({ paper, onUpdated }: { paper: Paper; onUpdated: (p: Paper) => void }) {
  const { toast } = useToast()
  const openReader = useUI((s) => s.openReader)
  const [expanded, setExpanded] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [savingLib, setSavingLib] = useState(false)
  const analyzed = Boolean(paper.analyzedAt)

  async function analyze() {
    setAnalyzing(true)
    try {
      const { paper: updated } = await api.post<{ paper: Paper }>(`/api/papers/${paper.id}/analyze`)
      onUpdated(updated)
      setExpanded(true)
      toast({ title: 'Analysis ready', description: 'Problem, innovation and key results extracted.' })
    } catch (e) {
      // the 402 path carries the friendly free-plan limit message, show it,
      // don't flatten every failure into "try again in a moment"
      toast({
        title: 'Analysis failed',
        description: e instanceof Error && e.message ? e.message : 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setAnalyzing(false)
    }
  }

  async function saveToLibrary() {
    setSavingLib(true)
    try {
      const { document } = await api.post<{ document: { id: string } }>(`/api/papers/${paper.id}`)
      logContentOpen('paper', paper.id)
      toast({ title: 'Saved to Library', description: 'Opening in Reader, highlight and ask AI about it.' })
      openReader(document.id)
    } catch {
      toast({ title: 'Could not save to Library', variant: 'destructive' })
    } finally {
      setSavingLib(false)
    }
  }

  async function toggleSaved() {
    const saved = !paper.saved
    onUpdated({ ...paper, saved })
    try {
      await api.patch(`/api/papers/${paper.id}`, { saved })
    } catch {
      onUpdated(paper)
      toast({ title: 'Could not save that paper', description: 'Check your connection and try again.', variant: 'destructive' })
    }
  }

  return (
    <article className="feed-row group px-4 py-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <a
            href={paper.url ?? `https://arxiv.org/abs/${paper.arxivId}`}
            target="_blank"
            rel="noreferrer"
            onClick={() => logContentOpen('paper', paper.id)}
            className="block line-clamp-2 text-sm font-medium leading-snug transition-colors hover:text-primary sm:line-clamp-1"
          >
            {paper.title}
          </a>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
            <span className="flex shrink-0 items-center gap-1 font-mono tabular-nums">
              <FaArrowTrendUp className="h-3 w-3" aria-hidden /> {paper.upvotes}
            </span>
            <span className="shrink-0 font-medium text-foreground/70">{paper.source === 'huggingface' ? 'HF Daily' : 'arXiv'}</span>
            <span className="shrink-0">{paper.publishedAt ? timeAgo(paper.publishedAt) : fmtDate(paper.createdAt, { month: 'short', day: 'numeric' })}</span>
            {paper.authors && <span className="hidden min-w-0 truncate lg:inline">· {paper.authors.split(', ').slice(0, 3).join(', ')}{paper.authors.split(', ').length > 3 ? ' et al.' : ''}</span>}
          </p>

          {analyzed && paper.tldr && (
            <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
              <FaWandMagicSparkles className="mt-0.5 h-3 w-3 shrink-0 text-primary" aria-hidden />
              <span className="line-clamp-2">{paper.tldr}</span>
            </p>
          )}

          {!analyzed && (
            <Button variant="outline" size="sm" className="mt-2 h-7 text-xs" onClick={analyze} disabled={analyzing}>
              {analyzing ? <FaSpinner className="mr-1.5 h-3 w-3 animate-spin" /> : <FaWandMagicSparkles className="mr-1.5 h-3 w-3" />}
              {analyzing ? 'Reading the abstract…' : 'Analyze paper'}
            </Button>
          )}

          {analyzed && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="mt-1.5 flex items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary/80"
              aria-expanded={expanded}
            >
              {expanded ? <FaChevronUp className="h-3 w-3" /> : <FaChevronDown className="h-3 w-3" />}
              {expanded ? 'Hide breakdown' : 'Problem · Innovation · Results'}
            </button>
          )}
        </div>

        {/* row actions, quiet until hover, always reachable on touch */}
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={saveToLibrary}
            disabled={savingLib}
            aria-label={paper.documentId ? 'Open in Reader' : 'Save to Library'}
            title={paper.documentId ? 'Open in Reader' : 'Save to Library, highlight & ask AI inside'}
          >
            {savingLib ? <FaSpinner className="h-4 w-4 animate-spin" /> : <FaBook className="h-4 w-4" />}
          </Button>
          <a
            href={paper.pdfUrl ?? paper.url ?? '#'}
            target="_blank"
            rel="noreferrer"
            onClick={() => logContentOpen('paper', paper.id)}
            aria-label="Open PDF"
            title="Open PDF"
          >
            <Button variant="ghost" size="icon" className="h-7 w-7">
              <FaUpRightFromSquare className="h-4 w-4" />
            </Button>
          </a>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={toggleSaved}
            aria-label={paper.saved ? 'Unbookmark' : 'Bookmark'}
          >
            {paper.saved ? <FaBookmark className="h-4 w-4 text-primary" /> : <FaRegBookmark className="h-4 w-4" />}
          </Button>
        </div>
      </div>
      {expanded && <PaperAnalysis paper={paper} />}
    </article>
  )
}

function PapersTab() {
  const { toast } = useToast()
  const openReader = useUI((s) => s.openReader)
  const [range, setRange] = useState('week')
  const [sort, setSort] = useState('date')
  const [savedOnly, setSavedOnly] = useState(false)
  const [qInput, setQInput] = useState('')
  const [q, setQ] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)

  // same debounce as the news search, the URL embeds q
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 300)
    return () => clearTimeout(t)
  }, [qInput])

  const { data, loading, reload, setData } = useApi<{ papers: Paper[] }>(
    `/api/papers?range=${range}&sort=${sort}${savedOnly ? '&saved=1' : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`
  )

  const papers = data?.papers ?? []

  // Hybrid auto-sync: first visit (empty library) or data older than 3h quietly
  // syncs in the background; the manual button always force-runs.
  const { autoFetching: autoSyncing, lastFetchedAt: papersLastFetchedAt, manualSync } = useAutoSync({
    key: 'papers',
    statusEndpoint: '/api/papers/status',
    fetchEndpoint: '/api/papers/fetch',
    onAutoFetched: (r) => {
      const totalNew = typeof r.totalNew === 'number' ? r.totalNew : 0
      if (totalNew > 0) {
        reload()
        toast({ title: 'Papers refreshed', description: `${totalNew} new papers arrived from Hugging Face & arXiv.` })
      }
    },
  })

  async function syncPapers() {
    setSyncing(true)
    try {
      const r = await manualSync()
      if (!r) {
        toast({ title: 'Paper sync failed', description: 'Try again in a moment.', variant: 'destructive' })
      } else {
        const totalNew = typeof r.totalNew === 'number' ? r.totalNew : 0
        const analyzed = typeof r.analyzed === 'number' ? r.analyzed : 0
        toast({
          title: `${totalNew} new papers from Hugging Face & arXiv`,
          description: analyzed > 0 ? `Top ${analyzed} community favorites were auto-analyzed (problem, innovation, results).` : undefined,
        })
      }
      reload()
    } finally {
      setSyncing(false)
    }
  }

  function updateOne(updated: Paper) {
    setData({ papers: papers.map((p) => (p.id === updated.id ? updated : p)) })
  }

  // ── Paper of the day, the highest-upvoted research you haven't pulled
  // ── into the Library, rotating daily so the tab surprises on return.
  const showHero = !q && !savedOnly
  const heroPaper = useMemo(() => {
    const pool = papers.filter((p) => !p.documentId).sort((a, b) => b.upvotes - a.upvotes).slice(0, 8)
    if (pool.length === 0) return null
    return pool[Math.floor(Date.now() / 86_400_000) % pool.length]
  }, [papers])

  async function saveHeroToLibrary(p: Paper) {
    try {
      const { document } = await api.post<{ document: { id: string } }>(`/api/papers/${p.id}`)
      logContentOpen('paper', p.id)
      toast({ title: 'Saved to Library', description: 'Opening in Reader, highlight and ask AI about it.' })
      openReader(document.id)
      updateOne({ ...p, documentId: document.id, saved: true })
    } catch {
      toast({ title: 'Could not save to Library', variant: 'destructive' })
    }
  }

  async function toggleHeroSaved(p: Paper) {
    const saved = !p.saved
    updateOne({ ...p, saved })
    try {
      await api.patch(`/api/papers/${p.id}`, { saved })
    } catch {}
  }

  return (
    <div className="space-y-4">
      {/* Paper of the day, the ONE loud element on the tab */}
      {showHero && heroPaper && (
        <section
          aria-label="Paper of the day"
          className="hero-glow card-lift overflow-hidden rounded-xl border bg-card p-6 shadow-soft"
        >
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
            <FaFlask className="h-3 w-3" aria-hidden /> Paper of the day
          </div>
          <a
            href={heroPaper.url ?? `https://arxiv.org/abs/${heroPaper.arxivId}`}
            target="_blank"
            rel="noreferrer"
            onClick={() => logContentOpen('paper', heroPaper.id)}
            className="mt-2.5 block max-w-3xl text-xl font-semibold leading-snug tracking-[-0.015em] transition-colors hover:text-primary"
          >
            {heroPaper.title}
          </a>
          {heroPaper.tldr && (
            <p className="mt-2 flex max-w-3xl items-start gap-1.5 text-sm leading-relaxed text-muted-foreground">
              <FaWandMagicSparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
              <span className="line-clamp-2">{heroPaper.tldr}</span>
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => saveHeroToLibrary(heroPaper)}>
              <FaBook className="h-3.5 w-3.5" /> Save &amp; read in Reader
            </Button>
            <a
              href={heroPaper.pdfUrl ?? heroPaper.url ?? `https://arxiv.org/abs/${heroPaper.arxivId}`}
              target="_blank"
              rel="noreferrer"
              onClick={() => logContentOpen('paper', heroPaper.id)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              PDF <FaUpRightFromSquare className="h-3 w-3" aria-hidden />
            </a>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label={heroPaper.saved ? 'Unbookmark' : 'Bookmark'} onClick={() => toggleHeroSaved(heroPaper)}>
              {heroPaper.saved ? <FaBookmark className="h-4 w-4 text-primary" /> : <FaRegBookmark className="h-4 w-4" />}
            </Button>
            <span className="ml-auto text-xs text-muted-foreground">
              {heroPaper.upvotes} upvotes · {heroPaper.source === 'huggingface' ? 'HF Daily' : 'arXiv'} · {heroPaper.publishedAt ? timeAgo(heroPaper.publishedAt) : fmtDate(heroPaper.createdAt, { month: 'short', day: 'numeric' })}
            </span>
          </div>
        </section>
      )}

      {/* Same mobile contract as the news tab: lens row + one control line. */}
      <div className="sm:hidden">
        <Segmented
          value={range}
          onChange={setRange}
          options={RANGES.map((r) => ({ value: r.key, label: r.label }))}
          ariaLabel="Time range"
          className="max-w-full"
        />
      </div>
      <FilterBar
        search={{ value: qInput, onChange: setQInput, placeholder: 'Search papers…', ariaLabel: 'Search papers' }}
        activeCount={(savedOnly ? 1 : 0) + (sort !== 'date' ? 1 : 0)}
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        onReset={() => { setSavedOnly(false); setSort('date') }}
        mobileTrailing={
          papers.length > 0 ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground"
              onClick={syncPapers}
              disabled={syncing || autoSyncing}
              title={papersLastFetchedAt && !syncing && !autoSyncing ? `Pull fresh papers now · updated ${timeAgo(papersLastFetchedAt)}` : 'Pull fresh papers now'}
            >
              {(syncing || autoSyncing) ? <FaSpinner className="animate-spin" /> : <FaRotate />}
            </Button>
          ) : undefined
        }
        desktop={
          <div className="flex flex-wrap items-center gap-1.5">
            <Segmented
              value={range}
              onChange={setRange}
              options={RANGES.map((r) => ({ value: r.key, label: r.label }))}
              ariaLabel="Time range"
            />
            <ToggleChip active={savedOnly} onClick={() => setSavedOnly((v) => !v)} ariaLabel="Saved papers only">
              <FaBookmark /> Saved
            </ToggleChip>

            <div className="ml-auto flex flex-wrap items-center gap-1">
              <GhostSelect
                value={sort}
                onChange={setSort}
                ariaLabel="Sort papers"
                options={[
                  { value: 'date', label: 'Newest first' },
                  { value: 'upvotes', label: 'Top upvoted' },
                ]}
              />
              <div className="relative w-full sm:w-44">
                <FaMagnifyingGlass className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search papers…" className="h-8 rounded-[10px] bg-muted/50 pl-8 text-xs" aria-label="Search papers" />
              </div>
              {papers.length > 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground"
                  onClick={syncPapers}
                  disabled={syncing || autoSyncing}
                  title={papersLastFetchedAt && !syncing && !autoSyncing ? `Pull fresh papers now · updated ${timeAgo(papersLastFetchedAt)}` : 'Pull fresh papers now'}
                >
                  {(syncing || autoSyncing) ? <FaSpinner className="animate-spin" /> : <FaRotate />}
                </Button>
              )}
            </div>
          </div>
        }
      >
        <ToggleChip active={savedOnly} onClick={() => setSavedOnly((v) => !v)} ariaLabel="Saved papers only">
          <FaBookmark /> Saved
        </ToggleChip>
        <GhostSelect
          value={sort}
          onChange={setSort}
          ariaLabel="Sort papers"
          options={[
            { value: 'date', label: 'Newest first' },
            { value: 'upvotes', label: 'Top upvoted' },
          ]}
        />
      </FilterBar>

      {loading ? (
        <div className="divide-y overflow-hidden rounded-[10px] border bg-card shadow-soft">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="px-4 py-4">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="mt-2 h-3 w-1/3" />
            </div>
          ))}
        </div>
      ) : papers.length === 0 ? (
        <EmptyState
          icon={<FaFlask className="h-5 w-5" />}
          title={q || savedOnly ? 'Nothing matches these filters' : 'No papers tracked yet'}
          description={
            q || savedOnly
              ? 'Try widening the time range or clearing filters.'
              : 'Fetch to pull today\'s research papers from Hugging Face Daily Papers and fresh arXiv submissions. Each can be auto-analyzed: problem, innovation, key results.'
          }
          action={q || savedOnly ? undefined : { label: 'Fetch latest now', onClick: syncPapers }}
        />
      ) : (
        <>
          <div className="flex items-baseline gap-2 pt-1">
            <h2 className="text-[13px] font-semibold tracking-[-0.01em]">
              {savedOnly ? 'Saved papers' : q ? 'Search results' : 'Research feed'}
            </h2>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">{papers.length}</span>
          </div>
          <div className="divide-y overflow-hidden rounded-[10px] border bg-card shadow-soft">
            {papers.map((p) => <PaperCard key={p.id} paper={p} onUpdated={updateOne} />)}
          </div>
        </>
      )}
    </div>
  )
}

// ═══════════════════════════════ SHELL ══════════════════════════════════

export function NewsView() {
  // Sub-page comes from the shared UI store, it is selected ONLY from the
  // sidebar (or the mobile More sheet); there is deliberately no in-page
  // switcher anymore.
  const tab = useUI((s) => s.newsTab)
  // Opening the view stamps the visit, the sidebar badge clears itself.
  useEffect(() => {
    markViewVisited('news')
  }, [])
  const fresh = useFresh()
  const week = fresh?.week
  return (
    <div className="anim-fade-up space-y-5 pb-8">
      <PageHeader
        title="News & Papers"
        description="Real stories from labs & newsletters, plus fresh research from Hugging Face and arXiv."
        actions={
          week ? (
            <ProgressRing
              value={(week.opens / week.target) * 100}
              size={44}
              sizeMobile={34}
              stroke={5}
              color="var(--chart-2)"
              label={<span className="font-mono text-xs font-semibold">{week.opens}</span>}
              sublabel="read this week"
            />
          ) : undefined
        }
      />
      <div className="mt-4">{tab === 'papers' ? <PapersTab /> : <NewsTab />}</div>
    </div>
  )
}

function SourcesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data, reload } = useApi<{ sources: { id: string; name: string; url: string; type: string }[] }>(open ? '/api/sources' : null)
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [type, setType] = useState('blog')
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const { toast } = useToast()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Custom sources</DialogTitle>
          <DialogDescription>Add any blog or newsletter with an RSS feed. The next fetch will include it.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name e.g. Simon Willison" aria-label="Source name" />
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/feed" aria-label="Source URL" />
        </div>
        <div className="flex gap-2">
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="w-[140px]" aria-label="Source type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="blog">Blog</SelectItem>
              <SelectItem value="newsletter">Newsletter</SelectItem>
              <SelectItem value="x">X / Twitter</SelectItem>
              <SelectItem value="company">Company</SelectItem>
              <SelectItem value="lab">Lab</SelectItem>
            </SelectContent>
          </Select>
          <Button
            className="flex-1"
            onClick={async () => {
              if (!name.trim() || !url.trim()) return
              try {
                await api.post('/api/sources', { name: name.trim(), url: url.trim(), type })
                setName(''); setUrl('')
                reload()
                toast({ title: 'Source added' })
              } catch {
                toast({ title: 'Failed to add source', variant: 'destructive' })
              }
            }}
          >
            <FaPlus className="mr-1.5 h-4 w-4" /> Add source
          </Button>
        </div>
        <div className="max-h-[240px] space-y-1.5 overflow-y-auto scroll-thin">
          {data?.sources.map((s) => (
            <div key={s.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                <b>{s.name}</b> <span className="text-xs text-muted-foreground">({s.type})</span>
              </span>
              <button
                onClick={() => setConfirmDel(s.id)}
                className="text-muted-foreground transition-colors hover:text-danger"
                aria-label={`Remove source ${s.name}`}
                title="Remove"
              >
                <FaTrashCan className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <AlertDialog open={confirmDel !== null} onOpenChange={(v) => !v && setConfirmDel(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove “{data?.sources.find((s) => s.id === confirmDel)?.name}”?</AlertDialogTitle>
              <AlertDialogDescription>
                Stories already fetched stay in your feed; the source just stops being polled. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-danger text-white hover:bg-danger/90"
                onClick={async () => {
                  const id = confirmDel
                  setConfirmDel(null)
                  if (!id) return
                  try {
                    await api.del(`/api/sources/${id}`)
                    reload()
                    toast({ title: 'Source removed' })
                  } catch {
                    toast({ title: 'Could not remove the source', variant: 'destructive' })
                  }
                }}
              >
                Remove source
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  )
}
