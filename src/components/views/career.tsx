'use client'

import { FaBookmark, FaBriefcase, FaClock, FaEnvelope, FaFileLines, FaGraduationCap, FaGripVertical, FaInbox, FaLandmark, FaLocationDot, FaMagnifyingGlass, FaPlus, FaRegBookmark, FaRotate, FaSpinner, FaTowerBroadcast, FaTrashCan, FaTriangleExclamation, FaUpRightFromSquare, FaWandMagicSparkles, FaXmark } from 'react-icons/fa6'
import { useEffect, useMemo, useState } from 'react'
import { api, fmtDate, daysUntil, useApi } from '@/lib/client'
import { safeExternalUrl } from '@/lib/safe-url'
import type { Opportunity, JobListing, ListingIndex, ListingFetchResult, Scholarship, ScholarshipIndex, ScholarshipFetchResult } from '@/lib/types'
import { timeAgo } from '@/lib/timeago'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { cn, deadlineLabel } from '@/lib/utils'
import { SkeletonCard, EmptyState, FilterBar, GhostSelect, PageHeader, Segmented, ToggleChip } from '@/components/shared'
import { useUI } from '@/lib/nav-config'
import { useAutoSync } from '@/hooks/use-auto-sync'
import { markViewVisited, useFresh } from '@/lib/fresh'

const STAGES = [
  { key: 'saved', label: 'Saved', color: 'bg-zinc-400' },
  { key: 'applied', label: 'Applied', color: 'bg-primary' },
  { key: 'interview', label: 'Interview', color: 'bg-warning' },
  { key: 'offer', label: 'Offer', color: 'bg-success' },
  { key: 'rejected', label: 'Rejected', color: 'bg-danger' },
]

const CLASSIFICATION_STYLE: Record<string, string> = {
  opportunity: 'bg-primary/10 text-primary',
  rejection: 'bg-danger/10 text-danger',
  interview: 'bg-warning/10 text-warning',
  offer: 'bg-success/10 text-success',
  deadline: 'bg-danger/10 text-danger',
}

const TYPE_STYLE: Record<string, string> = {
  job: 'bg-primary/10 text-primary',
  internship: 'bg-warning/10 text-warning',
  research: 'bg-success/10 text-success',
}

// Discover role-group filter labels (server classifies titles into families).
const FAMILY_LABELS: Record<string, string> = {
  research: 'Research',
  engineering: 'Engineering',
  data: 'Data & AI',
  product: 'Product',
  design: 'Design',
  gtm: 'Sales & Marketing',
  ops: 'Operations',
  other: 'Other roles',
}

function companyAvatar(company: string) {
  let hash = 0
  for (let i = 0; i < company.length; i++) hash = (hash * 31 + company.charCodeAt(i)) >>> 0
  const hue = hash % 360
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
      style={{ background: `linear-gradient(135deg, hsl(${hue} 70% 55%), hsl(${(hue + 40) % 360} 70% 45%))` }}
      aria-hidden
    >
      {company.charAt(0).toUpperCase()}
    </span>
  )
}

// ATS boards host many companies under one domain — the company slug sits in
// the path. LinkedIn job URLs end in -at-{company-slug}-{id}. Known slugs are
// pinned to the real domain so the favicon is the right company's logo.
const KNOWN_BOARD_DOMAINS: Record<string, string> = {
  anthropic: 'anthropic.com',
  togetherai: 'together.ai',
  scaleai: 'scale.com',
  databricks: 'databricks.com',
  figureai: 'figure.ai',
  imbue: 'imbue.com',
  careem: 'careem.com',
  motive: 'motive.com',
  raft: 'raft.do',
  educative: 'educative.io',
  mistral: 'mistral.ai',
  // Workable account slug (URLs keep the account so the logo derives)
  'devsinc-17': 'devsinc.com',
  // LinkedIn company slugs whose real domain differs from the naive guess
  systemslimited: 'systemsltd.com',
  'systems-limited': 'systemsltd.com',
  'netsol-technologies': 'netsoltech.com',
  'netsol-technologies-inc': 'netsoltech.com',
  'inbox-business-technologies': 'inboxbiz.com',
  'codeninja-inc': 'codeninja.pk',
  daraz: 'daraz.pk',
  // ── Pakistani companies where the naive slug→.com guess picks the
  //    wrong or parked domain — explicit wins over the guess ──
  cubix: 'cubix.co',
  vyro: 'vyro.pk',
  bazaar: 'bazaar.com.pk',
  'bazaar-technologies': 'bazaar.com.pk',
  airlift: 'airlift.com.pk',
  'airlift-technologies': 'airlift.com.pk',
  sastaticket: 'sastaticket.pk',
  priceoye: 'priceoye.pk',
  patari: 'patari.com.pk',
  addoai: 'addo.ai',
  'addo-ai': 'addo.ai',
  tezeract: 'tezeract.ai',
  nextbridge: 'nextbridge.org',
  venturedivelogic: 'venturedive.com',
  'venture-dive': 'venturedive.com',
  '10pearls': '10pearls.com',
  arbisoft: 'arbisoft.com',
  trg: 'trg.com',
  confiz: 'confiz.com',
  tkxel: 'tkxel.com',
  techlogix: 'techlogix.com',
  avanzasolutions: 'avanzasolutions.com',
  avanza: 'avanzasolutions.com',
  afiniti: 'afiniti.com',
  folio3: 'folio3.com',
  curemd: 'curemd.com',
  i2c: 'i2cinc.com',
  i2cinc: 'i2cinc.com',
  wateen: 'wateen.com',
  nisum: 'nisum.com',
  calibermind: 'calibermind.com',
  spglobal: 'spglobal.com',
  's-p-global': 'spglobal.com',
  vroozi: 'vroozi.com',
  contoursoftware: 'contoursoftware.com',
}

function listingDomain(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, '')
    // NETSOL runs a dedicated careers subdomain
    if (/(^|\.)netsoltech\.com$/i.test(host)) return 'netsoltech.com'
    const ats = /^(boards\.greenhouse\.io|job-boards\.greenhouse\.io|jobs\.lever\.co|jobs\.ashbyhq\.com|apply\.workable\.com|jobs\.recruitee\.com)$/i
    // boards whose company slug is the subdomain (JazzHR, Zoho Recruit)
    const subdomainBoard = /^([a-z0-9-]+)\.(applytojob|zohorecruit)\.com$/i
    const sub = host.match(subdomainBoard)
    if (sub) {
      const known = KNOWN_BOARD_DOMAINS[sub[1].toLowerCase()]
      if (known) return known
      if (/^[a-z0-9][a-z0-9-]{1,40}$/i.test(sub[1])) return `${sub[1].replace(/-/g, '')}.com`
      return null
    }
    if (ats.test(host)) {
      const slug = u.pathname.split('/').filter(Boolean)[0] ?? ''
      const known = KNOWN_BOARD_DOMAINS[slug.toLowerCase()]
      if (known) return known
      if (/^[a-z0-9][a-z0-9-]{1,40}$/i.test(slug)) return `${slug.replace(/-/g, '')}.com`
      return null
    }
    if (/(^|\.)linkedin\.com$/i.test(host)) {
      const m = u.pathname.match(/-at-([a-z0-9-]+)-\d+$/i)
      return m ? `${m[1].replace(/-/g, '')}.com` : null
    }
    // park board hosts many companies — no single domain to favicon
    if (/(^|\.)nstp\.pk$/i.test(host)) return null
    return host
  } catch {
    return null
  }
}

// Real company logo for Discover cards — mirrors the favicon look of the
// news/papers tabs: stored logo first (LinkedIn and NSTP supply one with the
// listing), else a favicon for the company domain derived from the posting
// URL, else the letter avatar. Broken/expired logo URLs fall back too.
function CompanyLogo({ company, url, logoUrl }: { company: string; url: string; logoUrl?: string | null }) {
  const [failed, setFailed] = useState(false)
  const domain = useMemo(() => listingDomain(url), [url])
  // feed-supplied logos are attacker-influenced — https-only, else fall back
  // to the favicon/avatar path (a javascript:/data: src is inert in modern
  // browsers but a hostile http: URL would still beacon or mixed-content)
  const safeLogo = logoUrl && /^https:\/\//.test(logoUrl) ? logoUrl : null
  const src = safeLogo || (domain ? `https://www.google.com/s2/favicons?domain=${domain}&sz=64` : null)
  if (!src || failed) return companyAvatar(company)
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-9 w-9 shrink-0 rounded-xl border bg-background object-contain p-1"
    />
  )
}

export function CareerView() {
  // Sub-page comes from the shared UI store — selected ONLY from the sidebar
  // (or the mobile More sheet); there is deliberately no in-page switcher.
  const tab = useUI((s) => s.careerTab)
  const setCareerTab = useUI((s) => s.setCareerTab)
  // Opening the view stamps the visit — the sidebar badge clears itself.
  useEffect(() => {
    markViewVisited('career')
  }, [])
  const fresh = useFresh()

  // ── The "why you should look" strip: one match worth reacting to plus
  // ── one ten-minute action. The pipeline fetch shares the module cache
  // ── with PipelineTab, so this costs nothing extra once that tab rendered.
  const { data: oppData } = useApi<{ opportunities: Opportunity[] }>('/api/opportunities')
  const opportunities = oppData?.opportunities ?? []
  const best = fresh?.career.bestMatch ?? null

  // One small step — deterministic priority: nudge the quietest application,
  // then closest deadline, then best match conversion, then onboarding.
  const step = useMemo(() => {
    const now = Date.now()
    const quiet = opportunities
      .filter((o) => o.status === 'applied')
      .sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime())[0]
    if (quiet && now - new Date(quiet.updatedAt).getTime() > 6 * 86_400_000) {
      const days = Math.floor((now - new Date(quiet.updatedAt).getTime()) / 86_400_000)
      return {
        text: `“${quiet.role}” at ${quiet.company} has been quiet for ${days} days — a two-line follow-up takes ten minutes and moves the file.`,
        cta: 'pipeline' as const,
        ctaLabel: 'Open pipeline',
      }
    }
    const due = opportunities
      .filter((o) => o.status === 'saved' && o.deadline)
      .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime())[0]
    if (due) {
      const left = daysUntil(due.deadline)
      if (left !== null && left <= 5) {
        return {
          text:
            left < 0
              ? `${due.company}'s deadline has passed — decide today whether to submit late or let it go.`
              : `${due.company} closes in ${left === 0 ? 'hours' : `${left} day${left === 1 ? '' : 's'}`} — start the application while it's fresh.`,
          cta: 'pipeline' as const,
          ctaLabel: 'Open pipeline',
        }
      }
    }
    if (best && (best.matchScore ?? 0) >= 70) {
      return {
        text: `${best.company} scores ${best.matchScore}% against your CV — turn it into an application while the interest is warm.`,
        cta: 'discover' as const,
        ctaLabel: 'Review match',
      }
    }
    if (opportunities.length === 0) {
      return {
        text: 'An empty pipeline wins nothing — save one listing from Discover and let the Apply Agent draft the first application.',
        cta: 'discover' as const,
        ctaLabel: 'Find listings',
      }
    }
    const saved = opportunities.find((o) => o.status === 'saved')
    if (saved) {
      return {
        text: `Give “${saved.role}” at ${saved.company} a push today — move it to Applied once it's out the door.`,
        cta: 'pipeline' as const,
        ctaLabel: 'Open pipeline',
      }
    }
    return null
  }, [opportunities, best])

  const bestUrl = best ? safeExternalUrl(best.url) : null

  return (
    <div className="anim-fade-up space-y-5 pb-8">
      <PageHeader title="Career" description="Track applications, browse live listings and save scholarships." />

      {/* ONE hero, two zones: the match is loud (glow), the step is a quiet
          strip underneath — the eye reads top-down, never side-by-side equals */}
      {(best || step) && (
        <section aria-label="Your focus today" className="hero-glow overflow-hidden rounded-xl border bg-card shadow-soft">
          {best && (
            <div className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
                  <FaTowerBroadcast className="h-3 w-3" aria-hidden />
                  {best.isNew ? 'New match since your last visit' : 'Top match on your board'}
                </span>
                {best.matchScore != null && (
                  <span className="font-mono text-sm font-semibold tabular-nums text-primary">{best.matchScore}% match</span>
                )}
              </div>
              <p className="mt-2.5 max-w-3xl text-xl font-semibold leading-snug tracking-[-0.015em]">
                {best.role} · {best.company}
              </p>
              {best.matchWhy && <p className="mt-2 max-w-3xl line-clamp-2 text-sm leading-relaxed text-muted-foreground">{best.matchWhy}</p>}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setCareerTab('discover')}>
                  <FaTowerBroadcast className="h-3.5 w-3.5" /> Open in Discover
                </Button>
                {bestUrl && (
                  <a
                    href={bestUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    Listing <FaUpRightFromSquare className="h-3 w-3" aria-hidden />
                  </a>
                )}
                <span className="ml-auto truncate text-xs text-muted-foreground">{best.location ?? best.type}</span>
              </div>
            </div>
          )}
          {step && (
            <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-6 py-3.5', best && 'border-t bg-muted/30')}>
              <span className="flex shrink-0 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                <FaClock className="h-3 w-3" aria-hidden /> One small step
              </span>
              <p className="min-w-0 flex-1 basis-full text-xs leading-relaxed text-foreground/80 sm:basis-0">{step.text}</p>
              <Button variant="outline" size="sm" className="h-7 shrink-0 text-xs" onClick={() => setCareerTab(step.cta)}>
                {step.ctaLabel} <FaBriefcase className="ml-1.5 h-3 w-3" aria-hidden />
              </Button>
            </div>
          )}
        </section>
      )}

      {tab === 'pipeline' ? <PipelineTab /> : tab === 'discover' ? <DiscoverTab /> : <ScholarshipsTab />}
    </div>
  )
}

function PipelineTab() {
  const { toast } = useToast()
  const setView = useUI((s) => s.setView)
  const { data, loading, reload } = useApi<{ opportunities: Opportunity[] }>('/api/opportunities')
  // Apply Agent draft chips — one fetch, mapped by opportunityId
  const { data: draftData } = useApi<{ drafts: Array<{ id: string; opportunityId: string | null; status: string }> }>('/api/agent/drafts')
  const [addOpen, setAddOpen] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<Opportunity | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const draftByOpportunity = new Map<string, string>()
  for (const d of draftData?.drafts ?? []) {
    if (d.opportunityId && ['collecting', 'ready', 'approved'].includes(d.status)) {
      draftByOpportunity.set(d.opportunityId, d.status)
    }
  }

  async function deleteApplication(o: Opportunity) {
    setDeleteBusy(true)
    try {
      await api.del(`/api/opportunities/${o.id}`)
      setConfirmDelete(null)
      reload()
      toast({ title: 'Application removed', description: `${o.company} — ${o.role} is off the board.` })
    } catch {
      toast({ title: 'Could not remove the application', variant: 'destructive' })
    } finally {
      setDeleteBusy(false)
    }
  }

  async function scanGmail() {
    setScanning(true)
    try {
      const r = await api.post<{ scanned: number; imported: number; skipped: number; message?: string }>('/api/gmail/import')
      toast({
        title: r.imported > 0 ? `${r.imported} new applications from Gmail` : 'Nothing new in your inbox',
        description: r.message ?? `Scanned ${r.scanned} emails · ${r.skipped} already imported or irrelevant.`,
      })
      reload()
    } catch (e) {
      toast({
        title: 'Gmail scan failed',
        description: e instanceof Error && e.message.includes('not connected') ? 'Connect your Google account in Settings first.' : e instanceof Error ? e.message : 'Try again.',
        variant: 'destructive',
      })
      if (e instanceof Error && e.message.includes('not connected')) setView('settings')
    } finally {
      setScanning(false)
    }
  }

  async function moveStage(id: string, status: string) {
    try {
      await api.patch(`/api/opportunities/${id}`, { status })
      reload()
    } catch {
      toast({ title: 'Could not move card', variant: 'destructive' })
    }
  }

  const opportunities = data?.opportunities ?? []
  const nextDeadline = opportunities
    .filter((o) => o.deadline && o.status !== 'rejected' && o.status !== 'archived')
    .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime())[0]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {nextDeadline?.deadline && (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium',
              (() => {
                const d = daysUntil(nextDeadline.deadline) ?? 0
                if (d < 0) return 'border-danger/30 bg-danger/5 text-danger'
                if (d <= 7) return 'border-warning/30 bg-warning/5 text-warning'
                return 'text-muted-foreground'
              })()
            )}
          >
            <FaClock className="h-3 w-3" aria-hidden />
            {(() => {
              const d = daysUntil(nextDeadline.deadline) ?? 0
              const co = nextDeadline.company
              return d < 0 ? `${co} — ${-d}d overdue` : d === 0 ? `${co} due today` : `${co} in ${d}d`
            })()}
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground" onClick={scanGmail} disabled={scanning} title="Classify recent inbox emails onto this board">
            {scanning ? <FaSpinner className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <FaInbox className="mr-1.5 h-3.5 w-3.5" />}
            {scanning ? 'Scanning…' : 'Scan Gmail'}
          </Button>
          <Button size="sm" className="h-8 text-xs" onClick={() => setAddOpen(true)}>
            <FaPlus className="mr-1.5 h-3.5 w-3.5" /> Add application
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[1, 2, 3, 4].map((i) => <SkeletonCard key={i} className="h-48" />)}
        </div>
      ) : opportunities.length === 0 ? (
        <EmptyState
          icon={<FaBriefcase className="h-5 w-5" />}
          title="Your pipeline is empty"
          description="Add applications manually or paste a job email — AI fills in company, role, deadline and stage for you."
          action={{ label: 'Add first application', onClick: () => setAddOpen(true) }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {STAGES.map((stage) => {
            const cards = opportunities.filter((o) => o.status === stage.key)
            return (
              <div
                key={stage.key}
                className="rounded-xl border bg-muted/30 p-2"
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragId) moveStage(dragId, stage.key)
                  setDragId(null)
                }}
              >
                <p className="flex items-center gap-2 px-1.5 pb-2 pt-1 text-xs font-semibold text-muted-foreground">
                  <span className={cn('h-2 w-2 rounded-full', stage.color)} />
                  {stage.label}
                  <span className="ml-auto text-[10px] font-normal">{cards.length}</span>
                </p>
                <div className="space-y-2">
                  {cards.map((o) => {
                    const dl = daysUntil(o.deadline)
                    return (
                      <Card
                        key={o.id}
                        draggable
                        onDragStart={() => setDragId(o.id)}
                        onDragEnd={() => setDragId(null)}
                        className={cn('group cursor-grab border transition-shadow hover:shadow-soft active:cursor-grabbing', dragId === o.id && 'opacity-50')}
                      >
                        <CardContent className="p-3">
                          <div className="flex items-start gap-2.5">
                            {companyAvatar(o.company)}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold">{o.company}</p>
                              <p className="truncate text-xs text-muted-foreground">{o.role}</p>
                            </div>
                            <FaGripVertical className="h-4 w-4 shrink-0 text-muted-foreground/40" />
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px] capitalize">{o.type}</Badge>
                            {o.classification && o.classification !== 'opportunity' && (
                              <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-medium capitalize', CLASSIFICATION_STYLE[o.classification])}>
                                {o.classification}
                              </span>
                            )}
                            {draftByOpportunity.get(o.id) && (
                              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                                Agent draft · {draftByOpportunity.get(o.id) === 'approved' ? 'awaiting submission' : 'awaiting your approval'}
                              </span>
                            )}
                          </div>
                          {/* touch fallback: HTML5 drag doesn't fire on phones —
                              a tap-friendly stage picker moves cards instead */}
                          <Select
                            value={o.status}
                            onValueChange={(v) => {
                              if (v !== o.status) moveStage(o.id, v)
                            }}
                          >
                            <SelectTrigger
                              className="mt-2 h-7 w-full text-[11px] lg:hidden"
                              aria-label={`Stage for ${o.company} — ${o.role}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {STAGES.map((s) => (
                                <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {o.deadline && (
                            <p className={cn('mt-2 flex items-center gap-1 text-[10px] font-medium', dl !== null && dl < 0 ? 'text-danger' : dl !== null && dl <= 7 ? 'text-warning' : 'text-muted-foreground')}>
                              <FaClock className="h-3 w-3" />
                              {dl !== null && deadlineLabel(dl)}
                              {fmtDate(o.deadline, { month: 'short', day: 'numeric' }) ? ` · ${fmtDate(o.deadline, { month: 'short', day: 'numeric' })}` : ''}
                            </p>
                          )}
                          {o.resume && (
                            <p className="mt-1 flex items-center gap-1 truncate text-[10px] text-muted-foreground">
                              <FaFileLines className="h-3 w-3" /> {o.resume}
                            </p>
                          )}
                          {o.nextAction && <p className="mt-1 line-clamp-1 text-[10px] italic text-muted-foreground">→ {o.nextAction}</p>}
                          <button
                            onClick={() => setConfirmDelete(o)}
                            className="mt-1.5 flex h-7 w-7 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                            aria-label={`Delete application ${o.company} — ${o.role}`}
                          >
                            <FaTrashCan className="h-3 w-3" />
                          </button>
                        </CardContent>
                      </Card>
                    )
                  })}
                  {cards.length === 0 && <p className="py-5 text-center text-[10px] text-muted-foreground">Drag cards here — or use a card's stage picker</p>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <AddApplicationDialog open={addOpen} onOpenChange={setAddOpen} onCreated={() => { reload(); setView('career') }} />

      <AlertDialog open={!!confirmDelete} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{confirmDelete?.company} — {confirmDelete?.role}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes the application card and its notes from your pipeline. This can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              disabled={deleteBusy}
              onClick={() => confirmDelete && deleteApplication(confirmDelete)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function AddApplicationDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated: () => void }) {
  const [mode, setMode] = useState<'email' | 'manual'>('email')
  const [emailText, setEmailText] = useState('')
  const [parseBusy, setParseBusy] = useState(false)
  const [parsedNote, setParsedNote] = useState<string | null>(null)
  const [company, setCompany] = useState('')
  const [role, setRole] = useState('')
  const [type, setType] = useState('internship')
  const [status, setStatus] = useState('saved')
  const [deadline, setDeadline] = useState('')
  const [resume, setResume] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<{ company?: string; role?: string }>({})
  const { toast } = useToast()

  async function parseEmail() {
    if (!emailText.trim()) return
    setParseBusy(true)
    setParsedNote(null)
    try {
      const { result } = await api.post<{
        result: { company: string; role: string; type: string; classification: string; deadline: string | null; nextAction: string | null; summary: string }
      }>('/api/opportunities/parse', { text: emailText })
      setCompany(result.company || '')
      setRole(result.role || '')
      setType(result.type || 'internship')
      setStatus(result.classification === 'rejection' ? 'rejected' : result.classification === 'offer' ? 'offer' : result.classification === 'interview' ? 'interview' : 'saved')
      setDeadline(result.deadline ?? '')
      setNotes([result.summary, result.nextAction ? `Next: ${result.nextAction}` : null].filter(Boolean).join('\n'))
      setParsedNote(result.summary)
      toast({ title: 'AI extracted the details', description: 'Review and save.' })
    } catch (e) {
      toast({ title: 'AI parse failed', description: e instanceof Error ? e.message : 'Fill the form manually.', variant: 'destructive' })
    } finally {
      setParseBusy(false)
    }
  }

  async function save() {
    // inline validation — flag the fields themselves instead of a toast that
    // vanishes; clears as soon as the user edits either field
    const errs: { company?: string; role?: string } = {}
    if (!company.trim()) errs.company = 'Required'
    if (!role.trim()) errs.role = 'Required'
    setFieldErrors(errs)
    if (errs.company || errs.role) return
    setBusy(true)
    try {
      await api.post('/api/opportunities', {
        company, role, type, status, resume, notes,
        deadline: deadline || undefined,
        source: mode === 'email' ? 'Gmail (pasted)' : 'manual',
      })
      setCompany(''); setRole(''); setDeadline(''); setResume(''); setNotes(''); setEmailText(''); setParsedNote(null)
      onOpenChange(false)
      onCreated()
    } catch {
      toast({ title: 'Failed to save', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto scroll-thin sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add application</DialogTitle>
          <DialogDescription>Paste a job/internship email and let AI fill the form — or enter it manually.</DialogDescription>
        </DialogHeader>

        <Segmented
          ariaLabel="Entry mode"
          className="w-full justify-center"
          value={mode}
          onChange={(v) => setMode(v as 'email' | 'manual')}
          options={[
            { value: 'email', label: 'Parse an email' },
            { value: 'manual', label: 'Manual entry' },
          ]}
        />

        {mode === 'email' && (
          <div className="space-y-2">
            <Textarea
              value={emailText}
              onChange={(e) => setEmailText(e.target.value)}
              placeholder={'From: careers@company.com\nSubject: Summer 2027 Internship — applications close Oct 1\n\nHi, we invite you to apply…'}
              className="min-h-[130px] font-mono text-xs"
              aria-label="Email text"
            />
            <Button variant="secondary" size="sm" onClick={parseEmail} disabled={parseBusy || !emailText.trim()} className="w-full">
              {parseBusy ? <FaSpinner className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <FaEnvelope className="mr-1.5 h-3.5 w-3.5" />}
              Parse with AI
            </Button>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Hands-free option: connect your Google account in Settings → Google account, then “Scan Gmail” classifies your latest emails onto the board automatically. Pasting here works without a connection.
            </p>
            {parsedNote && <p className="rounded-lg bg-success/10 px-3 py-2 text-xs text-success">{parsedNote}</p>}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="co">Company</Label>
            <Input
              id="co"
              value={company}
              onChange={(e) => {
                setCompany(e.target.value)
                if (fieldErrors.company) setFieldErrors((p) => ({ ...p, company: undefined }))
              }}
              aria-invalid={!!fieldErrors.company}
              className={cn('mt-1', fieldErrors.company && 'border-danger focus-visible:ring-danger/40')}
            />
            {fieldErrors.company && <p className="mt-1 text-[11px] text-danger">Company is required</p>}
          </div>
          <div>
            <Label htmlFor="ro">Role</Label>
            <Input
              id="ro"
              value={role}
              onChange={(e) => {
                setRole(e.target.value)
                if (fieldErrors.role) setFieldErrors((p) => ({ ...p, role: undefined }))
              }}
              aria-invalid={!!fieldErrors.role}
              className={cn('mt-1', fieldErrors.role && 'border-danger focus-visible:ring-danger/40')}
            />
            {fieldErrors.role && <p className="mt-1 text-[11px] text-danger">Role is required</p>}
          </div>
          <div>
            <Label>Type</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="mt-1" aria-label="Type"><SelectValue /></SelectTrigger>
              <SelectContent>
                {['internship', 'job', 'research', 'scholarship', 'event', 'referral'].map((t) => (
                  <SelectItem key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Stage</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="mt-1" aria-label="Stage"><SelectValue /></SelectTrigger>
              <SelectContent>
                {STAGES.map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="dl">Deadline</Label>
            <Input id="dl" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="re">Resume version</Label>
            <Input id="re" value={resume} onChange={(e) => setResume(e.target.value)} placeholder="e.g. resume-swe-v3.pdf" className="mt-1" />
          </div>
        </div>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (AI fills from email)" className="min-h-[60px]" aria-label="Notes" />

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={busy}>
            {busy && <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" />} Add application
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const TYPE_LABELS: Array<{ key: string; label: string }> = [
  { key: '', label: 'All' },
  { key: 'job', label: 'Jobs' },
  { key: 'internship', label: 'Internships' },
  { key: 'research', label: 'Research' },
]

function DiscoverTab() {
  const { toast } = useToast()
  const setCopilotOpen = useUI((s) => s.setCopilotOpen)
  const [type, setType] = useState('')
  const [family, setFamily] = useState('')
  const [source, setSource] = useState('')
  const [region, setRegion] = useState('')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [savedOnly, setSavedOnly] = useState(false)
  const [shortlistedOnly, setShortlistedOnly] = useState(false)
  const [whyOpenId, setWhyOpenId] = useState<string | null>(null)
  const [fetching, setFetching] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  // debounce the search box so we don't hit the API on every keystroke
  useEffect(() => {
    const t = setTimeout(() => setQ(search), 300)
    return () => clearTimeout(t)
  }, [search])

  const url = useMemo(() => {
    const p = new URLSearchParams()
    if (type) p.set('type', type)
    if (family) p.set('family', family)
    if (source) p.set('source', source)
    if (region) p.set('region', region)
    if (q.trim()) p.set('q', q.trim())
    if (savedOnly) p.set('saved', '1')
    const s = p.toString()
    return `/api/opportunities/listings${s ? `?${s}` : ''}`
  }, [type, family, source, region, q, savedOnly])

  const { data, loading, reload } = useApi<ListingIndex>(url)

  // Hybrid auto-sync: first visit (empty board) or data older than 3h quietly
  // refreshes in the background; the manual button always force-runs.
  const { autoFetching, lastFetchedAt, manualSync } = useAutoSync({
    key: 'jobs',
    statusEndpoint: '/api/opportunities/status',
    fetchEndpoint: '/api/opportunities/fetch',
    onAutoFetched: (r) => {
      const added = typeof r.added === 'number' ? r.added : 0
      if (added > 0) {
        reload()
        toast({ title: 'Listings refreshed', description: `${added} new opportunities arrived from official boards.` })
      }
    },
  })

  async function fetchListings() {
    setFetching(true)
    try {
      const r = await manualSync()
      if (!r) {
        toast({ title: 'Fetch failed', description: 'Try again in a moment.', variant: 'destructive' })
      } else {
        const added = typeof r.added === 'number' ? r.added : 0
        const sources = (r.sources as Array<{ name: string; ok: boolean; count: number }> | undefined) ?? []
        const ok = sources.filter((s) => s.ok).length
        toast({
          title: added > 0 ? `${added} new listings fetched` : 'Already up to date',
          description: `${(typeof r.total === 'number' ? r.total : 0)} listings on the board · ${ok}/${sources.length} sources responded.`,
        })
      }
      reload()
    } finally {
      setFetching(false)
    }
  }

  async function toggleSave(l: JobListing) {
    setBusyId(l.id)
    try {
      await api.patch(`/api/opportunities/listings/${l.id}`, { saved: !l.saved })
      if (!l.saved) {
        toast({ title: 'Saved to pipeline', description: `${l.role} at ${l.company} now sits on your pipeline board.` })
      } else {
        // symmetric feedback — the pipeline card created on save deliberately stays
        toast({ title: 'Removed from shortlist', description: 'The pipeline entry it created is kept — remove it from the board if you like.' })
      }
      reload()
    } catch {
      toast({ title: 'Could not update listing', variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  // Persisted dismissal — matchScore −1 keeps the listing out of every future
  // shortlist run and the card disappears from the board.
  async function notInterested(l: JobListing) {
    setBusyId(l.id)
    try {
      await api.patch(`/api/opportunities/listings/${l.id}`, { notInterested: true })
      toast({ title: 'Not interested', description: `${l.role} at ${l.company} will not be shortlisted again.` })
      reload()
    } catch {
      toast({ title: 'Could not update listing', variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const [confirmNotInterested, setConfirmNotInterested] = useState<JobListing | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)

  // Start an application draft — the checklist lands in the agent chat
  async function prepareApplication(l: JobListing) {
    setBusyId(l.id)
    try {
      await api.post('/api/agent/drafts', { listingId: l.id })
      toast({ title: 'Draft started', description: `The agent is preparing ${l.role} at ${l.company} — open the Apply Agent chat.` })
      setCopilotOpen(true)
    } catch (e) {
      toast({ title: 'Could not start the draft', description: (e as Error).message, variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const listings = (data?.listings ?? [])
    .filter((l) => (shortlistedOnly ? typeof l.matchScore === 'number' : true))
    .sort((a, b) =>
      shortlistedOnly && a.matchScore != null && b.matchScore != null
        ? b.matchScore - a.matchScore
        : 0
    )
  const counts = data?.counts ?? {}
  const total = data?.total ?? 0
  const roleFamilies = data?.roleFamilies ?? []

  return (
    <div className="space-y-4">
      {/* One quiet control line on a phone — type lens stays visible,
          everything else collapses behind the Filters toggle. */}
      <div className="sm:hidden">
        <Segmented
          value={type}
          onChange={setType}
          options={TYPE_LABELS.map((t) => ({ value: t.key, label: t.label, count: t.key ? counts[t.key] : undefined }))}
          ariaLabel="Listing type"
          className="max-w-full"
        />
      </div>
      <FilterBar
        search={{ value: search, onChange: setSearch, placeholder: 'Search listings…', ariaLabel: 'Search listings' }}
        activeCount={(region === 'pakistan' ? 1 : 0) + (savedOnly ? 1 : 0) + (shortlistedOnly ? 1 : 0) + (family ? 1 : 0) + (source ? 1 : 0)}
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        onReset={() => { setRegion(''); setSavedOnly(false); setShortlistedOnly(false); setFamily(''); setSource('') }}
        mobileTrailing={
          total > 0 ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground"
              onClick={fetchListings}
              disabled={fetching || autoFetching}
              title={lastFetchedAt && !fetching && !autoFetching ? `Pull fresh listings now · updated ${timeAgo(lastFetchedAt)}` : 'Pull fresh listings now'}
            >
              {(fetching || autoFetching) ? <FaSpinner className="animate-spin" /> : <FaRotate />}
            </Button>
          ) : undefined
        }
        desktop={
          <div className="flex flex-wrap items-center gap-1.5">
            <Segmented
              value={type}
              onChange={setType}
              options={TYPE_LABELS.map((t) => ({ value: t.key, label: t.label, count: t.key ? counts[t.key] : undefined }))}
              ariaLabel="Listing type"
            />
            <ToggleChip
              active={region === 'pakistan'}
              onClick={() => setRegion(region === 'pakistan' ? '' : 'pakistan')}
              ariaLabel="Pakistan listings only"
            >
              <FaLocationDot /> Pakistan
            </ToggleChip>
            <ToggleChip active={savedOnly} onClick={() => setSavedOnly(!savedOnly)} ariaLabel="Saved listings only">
              <FaBookmark /> Saved
            </ToggleChip>
            <ToggleChip active={shortlistedOnly} onClick={() => setShortlistedOnly(!shortlistedOnly)} ariaLabel="CV-shortlisted listings only">
              <FaWandMagicSparkles /> Shortlisted
            </ToggleChip>

            <div className="ml-auto flex w-full min-w-0 flex-wrap items-center gap-1 sm:w-auto">
              {roleFamilies.length > 0 && (
                <GhostSelect
                  value={family}
                  onChange={setFamily}
                  ariaLabel="Filter by role family"
                  options={[
                    { value: '', label: 'All roles' },
                    ...roleFamilies.map((f) => ({ value: f.family, label: `${FAMILY_LABELS[f.family] ?? f.family} (${f.count})` })),
                  ]}
                />
              )}
              {data?.sources && data.sources.length > 0 && (
                <GhostSelect
                  value={source}
                  onChange={setSource}
                  ariaLabel="Filter by source"
                  options={[
                    { value: '', label: 'All sources' },
                    ...data.sources.map((s) => ({ value: s.name, label: `${s.name} (${s.count})` })),
                  ]}
                />
              )}
              <div className="relative min-w-0 flex-1 sm:w-44 sm:flex-none">
                <FaMagnifyingGlass className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search listings…"
                  className="h-8 w-full rounded-[10px] bg-muted/50 pl-8 text-xs"
                  aria-label="Search listings"
                />
              </div>
              <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
              {total > 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground"
                  onClick={fetchListings}
                  disabled={fetching || autoFetching}
                  title={lastFetchedAt && !fetching && !autoFetching ? `Pull fresh listings now · updated ${timeAgo(lastFetchedAt)}` : 'Pull fresh listings now'}
                >
                  {(fetching || autoFetching) ? <FaSpinner className="animate-spin" /> : <FaRotate />}
                </Button>
              )}
            </div>
          </div>
        }
      >
        <ToggleChip
          active={region === 'pakistan'}
          onClick={() => setRegion(region === 'pakistan' ? '' : 'pakistan')}
          ariaLabel="Pakistan listings only"
        >
          <FaLocationDot /> Pakistan
        </ToggleChip>
        <ToggleChip active={savedOnly} onClick={() => setSavedOnly(!savedOnly)} ariaLabel="Saved listings only">
          <FaBookmark /> Saved
        </ToggleChip>
        <ToggleChip active={shortlistedOnly} onClick={() => setShortlistedOnly(!shortlistedOnly)} ariaLabel="CV-shortlisted listings only">
          <FaWandMagicSparkles /> Shortlisted
        </ToggleChip>
        {roleFamilies.length > 0 && (
          <GhostSelect
            value={family}
            onChange={setFamily}
            ariaLabel="Filter by role family"
            options={[
              { value: '', label: 'All roles' },
              ...roleFamilies.map((f) => ({ value: f.family, label: `${FAMILY_LABELS[f.family] ?? f.family} (${f.count})` })),
            ]}
          />
        )}
        {data?.sources && data.sources.length > 0 && (
          <GhostSelect
            value={source}
            onChange={setSource}
            ariaLabel="Filter by source"
            options={[
              { value: '', label: 'All sources' },
              ...data.sources.map((s) => ({ value: s.name, label: `${s.name} (${s.count})` })),
            ]}
          />
        )}
      </FilterBar>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => <SkeletonCard key={i} className="h-32" />)}
        </div>
      ) : total === 0 ? (
        <EmptyState
          icon={autoFetching ? <FaSpinner className="h-5 w-5 animate-spin" /> : <FaTowerBroadcast className="h-5 w-5" />}
          title={autoFetching ? 'Fetching opportunities…' : 'No listings yet'}
          description={
            autoFetching
              ? 'Fetching live jobs, internships and research positions — automatic from here on.'
              : 'The board fills itself automatically — or pull live listings now.'
          }
          action={autoFetching ? undefined : { label: fetching ? 'Fetching…' : 'Fetch opportunities', onClick: fetchListings }}
        />
      ) : listings.length === 0 ? (
        <EmptyState
          icon={<FaMagnifyingGlass className="h-5 w-5" />}
          title="Nothing matches these filters"
          description="Try a different role, type, source, or clear the search."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {listings.map((l) => (
            <Card key={l.id} className="group border transition-shadow hover:shadow-soft">
              <CardContent className="p-4">
                <div className="flex items-start gap-2.5">
                  <CompanyLogo company={l.company} url={l.url} logoUrl={l.logoUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-semibold leading-snug">{l.role}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{l.company}</p>
                  </div>
                  <button
                    onClick={() => toggleSave(l)}
                    disabled={busyId === l.id}
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors',
                      l.saved ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
                    )}
                    aria-label={l.saved ? 'Saved to pipeline' : 'Save to pipeline'}
                    title={l.saved ? 'Saved to pipeline' : 'Save to pipeline'}
                  >
                    {l.saved ? <FaBookmark className="h-3.5 w-3.5" /> : <FaRegBookmark className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    onClick={() => setConfirmNotInterested(l)}
                    disabled={busyId === l.id}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                    aria-label="Not interested"
                    title="Not interested — the agent will not shortlist this again"
                  >
                    <FaXmark className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-medium capitalize', TYPE_STYLE[l.type] ?? 'bg-muted text-muted-foreground')}>
                    {l.type}
                  </span>
                  {typeof l.matchScore === 'number' && l.matchScore >= 60 && (
                    <button
                      onClick={() => setWhyOpenId(whyOpenId === l.id ? null : l.id)}
                      className={cn(
                        'ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold',
                        l.matchScore >= 80 ? 'bg-success/15 text-success' : l.matchScore >= 70 ? 'bg-primary/10 text-primary' : 'bg-warning/10 text-warning',
                      )}
                      title="Why this match?"
                    >
                      {l.matchScore}% match
                    </button>
                  )}
                </div>
                {whyOpenId === l.id && l.matchWhy && (
                  <div className="mt-2 rounded-lg bg-muted/60 p-2 text-[11px] leading-relaxed text-muted-foreground">
                    <p>{l.matchWhy}</p>
                    {(() => {
                      try {
                        const gaps = l.matchGaps ? (JSON.parse(l.matchGaps) as string[]) : []
                        if (gaps.length > 0) return <p className="mt-1 text-warning">Missing: {gaps.join(' · ')}</p>
                      } catch {}
                      return null
                    })()}
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                  <span className="flex min-w-0 items-center gap-1">
                    {l.location && <><FaLocationDot className="h-3 w-3 shrink-0" /><span className="truncate">{l.location}</span></>}
                    {l.publishedAt && <span className="shrink-0">· {timeAgo(l.publishedAt)}</span>}
                    <span className="hidden shrink-0 truncate lg:inline"> · {l.source}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <a
                      href={safeExternalUrl(l.url) ?? undefined}
                      target={safeExternalUrl(l.url) ? '_blank' : undefined}
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      Apply <FaUpRightFromSquare className="h-3 w-3" />
                    </a>
                    <button
                      onClick={() => prepareApplication(l)}
                      disabled={busyId === l.id}
                      className="flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                      title="Let the agent prepare this application"
                    >
                      {busyId === l.id ? <FaSpinner className="h-3 w-3 animate-spin" /> : <FaWandMagicSparkles className="h-3 w-3" />}
                      Prepare
                    </button>
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <AlertDialog open={confirmNotInterested !== null} onOpenChange={(v) => !v && setConfirmNotInterested(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Not interested in “{confirmNotInterested?.role} at {confirmNotInterested?.company}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The card leaves your board and the agent will never shortlist this listing again. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              disabled={confirmNotInterested ? busyId === confirmNotInterested.id : false}
              onClick={() => {
                if (confirmNotInterested) void notInterested(confirmNotInterested)
                setConfirmNotInterested(null)
              }}
            >
              Not interested
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ═══════════════════════ SCHOLARSHIPS TAB ═══════════════════════

const LEVEL_META: Record<string, { label: string; style: string }> = {
  masters: { label: 'Masters', style: 'bg-primary/10 text-primary' },
  phd: { label: 'PhD', style: 'bg-success/10 text-success' },
  other: { label: 'Opportunity', style: 'bg-muted text-muted-foreground' },
}

const EXCHANGE_META = { label: 'Exchange', style: 'bg-accent text-accent-foreground' }

function ScholarshipsTab() {
  const { toast } = useToast()
  const [level, setLevel] = useState('')
  const [kind, setKind] = useState('')
  const [savedOnly, setSavedOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [fetching, setFetching] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setQ(search), 300)
    return () => clearTimeout(t)
  }, [search])

  const url = useMemo(() => {
    const p = new URLSearchParams()
    if (level) p.set('level', level)
    if (kind) p.set('kind', kind)
    if (savedOnly) p.set('saved', '1')
    if (q.trim()) p.set('q', q.trim())
    const s = p.toString()
    return `/api/scholarships${s ? `?${s}` : ''}`
  }, [level, kind, savedOnly, q])

  const { data, loading, reload } = useApi<ScholarshipIndex>(url)

  // Hybrid auto-sync (same contract as news/papers/jobs): first visit fetches
  // immediately, data older than 3h refreshes in the background.
  const { autoFetching, lastFetchedAt, manualSync } = useAutoSync({
    key: 'scholarships',
    statusEndpoint: '/api/scholarships/status',
    fetchEndpoint: '/api/scholarships/fetch',
    onAutoFetched: (r) => {
      const added = typeof r.added === 'number' ? r.added : 0
      if (added > 0) {
        reload()
        toast({ title: 'Scholarships refreshed', description: `${added} new funded programs and fellowships arrived.` })
      }
    },
  })

  async function fetchScholarships() {
    setFetching(true)
    try {
      const r = await manualSync()
      if (!r) {
        toast({ title: 'Fetch failed', description: 'Try again in a moment.', variant: 'destructive' })
      } else {
        const added = typeof r.added === 'number' ? r.added : 0
        const per = (r.perSource as Array<{ name: string; ok: boolean; count: number }> | undefined) ?? []
        const ok = per.filter((s) => s.ok).length
        toast({
          title: added > 0 ? `${added} new scholarships fetched` : 'Already up to date',
          description: `${typeof r.total === 'number' ? r.total : 0} opportunities on file · ${ok}/${per.length} sources responded.`,
        })
      }
      reload()
    } finally {
      setFetching(false)
    }
  }

  async function toggleSave(s: Scholarship) {
    setBusyId(s.id)
    try {
      await api.patch(`/api/scholarships/${s.id}`, { saved: !s.saved })
      if (!s.saved) toast({ title: 'Saved', description: 'Kept on your scholarships shortlist.' })
      reload()
    } catch {
      toast({ title: 'Could not update', variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const items = data?.items ?? []
  const counts = data?.counts ?? {}
  const kindCounts = data?.kindCounts ?? {}
  const total = data?.total ?? 0
  const KINDS = [
    { key: '', label: 'All' },
    { key: 'scholarship', label: 'Scholarships' },
    { key: 'exchange', label: 'Exchanges' },
  ]
  const LEVELS = [
    { key: '', label: 'All levels' },
    { key: 'masters', label: 'Masters' },
    { key: 'phd', label: 'PhD' },
  ]

  return (
    <div className="space-y-4">
      {/* Same mobile contract as Discover */}
      <div className="sm:hidden">
        <Segmented
          value={kind}
          onChange={setKind}
          options={KINDS.map((k) => ({ value: k.key, label: k.label, count: k.key ? kindCounts[k.key] : undefined }))}
          ariaLabel="Program kind"
          className="max-w-full"
        />
      </div>
      <FilterBar
        search={{ value: search, onChange: setSearch, placeholder: 'Search scholarships…', ariaLabel: 'Search scholarships' }}
        activeCount={(savedOnly ? 1 : 0) + (level ? 1 : 0)}
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        onReset={() => { setSavedOnly(false); setLevel('') }}
        mobileTrailing={
          total > 0 ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground"
              onClick={fetchScholarships}
              disabled={fetching || autoFetching}
              title={lastFetchedAt && !fetching && !autoFetching ? `Pull fresh programs now · updated ${timeAgo(lastFetchedAt)}` : 'Pull fresh programs now'}
            >
              {(fetching || autoFetching) ? <FaSpinner className="animate-spin" /> : <FaRotate />}
            </Button>
          ) : undefined
        }
        desktop={
          <div className="flex flex-wrap items-center gap-1.5">
            <Segmented
              value={kind}
              onChange={setKind}
              options={KINDS.map((k) => ({ value: k.key, label: k.label, count: k.key ? kindCounts[k.key] : undefined }))}
              ariaLabel="Program kind"
            />
            <ToggleChip active={savedOnly} onClick={() => setSavedOnly(!savedOnly)} ariaLabel="Saved programs only">
              <FaBookmark /> Saved
            </ToggleChip>

            <div className="ml-auto flex w-full min-w-0 flex-wrap items-center gap-1 sm:w-auto">
              <GhostSelect
                value={level}
                onChange={setLevel}
                ariaLabel="Filter by level"
                options={LEVELS.map((l) => ({
                  value: l.key,
                  label: l.key && counts[l.key] ? `${l.label} (${counts[l.key]})` : l.label,
                }))}
              />
              <div className="relative min-w-0 flex-1 sm:w-44 sm:flex-none">
                <FaMagnifyingGlass className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search scholarships…"
                  className="h-8 w-full rounded-[10px] bg-muted/50 pl-8 text-xs"
                  aria-label="Search scholarships"
                />
              </div>
              <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
              {total > 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground"
                  onClick={fetchScholarships}
                  disabled={fetching || autoFetching}
                  title={lastFetchedAt && !fetching && !autoFetching ? `Pull fresh programs now · updated ${timeAgo(lastFetchedAt)}` : 'Pull fresh programs now'}
                >
                  {(fetching || autoFetching) ? <FaSpinner className="animate-spin" /> : <FaRotate />}
                </Button>
              )}
            </div>
          </div>
        }
      >
        <ToggleChip active={savedOnly} onClick={() => setSavedOnly(!savedOnly)} ariaLabel="Saved programs only">
          <FaBookmark /> Saved
        </ToggleChip>
        <GhostSelect
          value={level}
          onChange={setLevel}
          ariaLabel="Filter by level"
          options={LEVELS.map((l) => ({
            value: l.key,
            label: l.key && counts[l.key] ? `${l.label} (${counts[l.key]})` : l.label,
          }))}
        />
      </FilterBar>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => <SkeletonCard key={i} className="h-36" />)}
        </div>
      ) : total === 0 ? (
        <EmptyState
          icon={autoFetching ? <FaSpinner className="h-5 w-5 animate-spin" /> : <FaGraduationCap className="h-5 w-5" />}
          title={autoFetching ? 'Fetching scholarships…' : 'No scholarships yet'}
          description={
            autoFetching
              ? 'Fetching funded programs from curated feeds — automatic from here on.'
              : 'The list fills itself automatically — or pull funded programs now.'
          }
          action={autoFetching ? undefined : { label: fetching ? 'Fetching…' : 'Fetch scholarships', onClick: fetchScholarships }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<FaMagnifyingGlass className="h-5 w-5" />}
          title="Nothing matches these filters"
          description="Try a different level or clear the search."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {items.map((s) => {
            const meta = s.kind === 'exchange' ? EXCHANGE_META : LEVEL_META[s.level] ?? LEVEL_META.other
            return (
              <Card key={s.id} className="group border transition-shadow hover:shadow-soft">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide', meta.style)}>
                      {meta.label}
                    </span>
                    <button
                      onClick={() => toggleSave(s)}
                      disabled={busyId === s.id}
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors',
                        s.saved ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
                      )}
                      aria-label={s.saved ? 'Saved' : 'Save scholarship'}
                      title={s.saved ? 'Saved' : 'Save to shortlist'}
                    >
                      {s.saved ? <FaBookmark className="h-3.5 w-3.5" /> : <FaRegBookmark className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 block line-clamp-2 text-sm font-semibold leading-snug hover:text-primary"
                  >
                    {s.title}
                  </a>
                  {s.summary && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{s.summary}</p>}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {s.funding && (
                      <span className="flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-[10px] font-medium text-warning">
                        <FaLandmark className="h-3 w-3" /> {s.funding}
                      </span>
                    )}
                    {s.country && (
                      <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                        <FaLocationDot className="h-3 w-3" /> {s.country}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                    <span className="min-w-0 truncate">{s.provider} · {timeAgo(s.createdAt)}</span>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex shrink-0 items-center gap-1 font-medium text-primary hover:underline"
                    >
                      Apply <FaUpRightFromSquare className="h-3 w-3" />
                    </a>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
