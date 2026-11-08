'use client'

import { FaArrowTrendUp, FaBullseye, FaCalendarDay, FaCalendarPlus, FaCheck, FaChevronDown, FaChevronRight, FaCircleCheck, FaEllipsis, FaFire, FaPencil, FaPlus, FaRotateLeft, FaSpinner, FaTrashCan } from 'react-icons/fa6'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, fmtDate, daysUntil, todayISO } from '@/lib/client'
import type { Goal, Milestone } from '@/lib/types'
import { useApi } from '@/lib/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { AreaChart, Area, XAxis, YAxis, ResponsiveContainer } from 'recharts'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { colorHex, EmptyState, PageHeader, ProgressRing, SkeletonCard, PriorityDot } from '@/components/shared'
import { fireConfetti } from '@/lib/confetti'

const CATEGORIES = ['career', 'learning', 'health', 'personal', 'project']
const COLORS = ['teal', 'emerald', 'amber', 'rose', 'violet', 'cyan']

// Weekly pace target for the header ring — the same 5/week the News & Papers
// reading ring uses, so both tabs speak one language about a good week.
const STEP_TARGET = 5

// Monday 00:00 UTC of the current week — the same window the reading ring
// counts in, so every ring on the app resets together at the week boundary.
function mondayUtc(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)))
}

export function GoalsView() {
  const { toast } = useToast()
  const { data, loading, reload } = useApi<{ goals: Goal[] }>('/api/goals')
  const [createOpen, setCreateOpen] = useState(false)
  const [editGoal, setEditGoal] = useState<Goal | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [deletingGoal, setDeletingGoal] = useState<Goal | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  // Per-goal milestone scroller elements + last-seen milestone counts: a
  // newly added milestone appends at the BOTTOM of the capped list (below
  // its fold), so on count growth the scroller jumps to show it.
  const scrollerRefs = useRef<Map<string, HTMLDivElement | null>>(new Map())
  const prevCounts = useRef<Map<string, number>>(new Map())
  useEffect(() => {
    if (!data) return
    for (const g of data.goals) {
      const prev = prevCounts.current.get(g.id)
      const now = g.milestones.length
      prevCounts.current.set(g.id, now)
      if (prev !== undefined && now > prev) {
        const el = scrollerRefs.current.get(g.id)
        if (el) el.scrollTop = el.scrollHeight
      }
    }
  })

  // Steps (milestones) checked off since Monday — feeds the header ring.
  // Counted client-side from completedAt, which /api/goals already returns
  // and the milestone PATCH already stamps; no schema or endpoint change.
  const weekSteps = useMemo(() => {
    if (!data) return 0
    const monday = mondayUtc().getTime()
    return data.goals.reduce(
      (n, g) => n + g.milestones.filter((m) => m.done && m.completedAt && new Date(m.completedAt).getTime() >= monday).length,
      0,
    )
  }, [data])

  // Goals → Plans bridge: book the milestone onto today's board as a
  // 10-minute task (tz-safe 09:00 local instant — the same pattern Plans
  // uses), so the step waits inside the day view the user already opens.
  async function planStep(m: Milestone) {
    try {
      await api.post('/api/tasks', {
        title: m.title,
        milestoneId: m.id,
        estimate: 10,
        dueDate: new Date(`${todayISO()}T09:00:00`).toISOString(),
      })
      toast({ title: 'Added to today’s plan', description: 'A 10-minute block is waiting on today’s board.' })
    } catch {
      toast({ title: 'Could not add to the plan', variant: 'destructive' })
    }
  }

  async function toggleMilestone(goal: Goal, m: Milestone) {
    const done = !m.done
    try {
      await api.patch(`/api/milestones/${m.id}`, { done })
      // Reopening a milestone of a completed goal brings the goal back to active
      if (!done && goal.status === 'completed') {
        await api.patch(`/api/goals/${goal.id}`, { status: 'active' })
        toast({ title: 'Goal reopened', description: 'It moved back to your active goals.' })
      }
      reload()
      // If all milestones now done → celebrate
      if (done) {
        const remaining = goal.milestones.filter((x) => x.id !== m.id && !x.done).length
        if (remaining === 0 && goal.milestones.length > 0 && goal.status !== 'completed') {
          fireConfetti(120)
          await api.patch(`/api/goals/${goal.id}`, { status: 'completed' })
          toast({ title: `Goal complete: ${goal.title}`, description: 'You can reopen or edit it anytime from the goal menu.' })
        }
      }
    } catch {
      toast({ title: 'Could not update milestone', variant: 'destructive' })
    }
  }

  async function setStatus(goal: Goal, status: 'active' | 'completed') {
    try {
      await api.patch(`/api/goals/${goal.id}`, { status })
      reload()
      if (status === 'completed') fireConfetti(120)
      toast({ title: status === 'completed' ? `Goal complete: ${goal.title}` : `Goal reopened: ${goal.title}` })
    } catch {
      toast({ title: 'Could not update the goal', variant: 'destructive' })
    }
  }

  async function deleteGoal(goal: Goal) {
    setDeletingGoal(null)
    try {
      await api.del(`/api/goals/${goal.id}`)
      reload()
      toast({ title: 'Goal deleted' })
    } catch {
      toast({ title: 'Could not delete goal', variant: 'destructive' })
    }
  }

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (loading || !data) {
    return (
      <div className="grid gap-4 pb-8 lg:grid-cols-2">
        {[1, 2, 3, 4].map((i) => <SkeletonCard key={i} className="h-56" />)}
      </div>
    )
  }

  const active = data.goals.filter((g) => g.status === 'active')
  const completed = data.goals.filter((g) => g.status === 'completed')

  const goalMenu = (goal: Goal) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label={`Actions for ${goal.title}`}
        >
          <FaEllipsis className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={() => setEditGoal(goal)}>
          <FaPencil className="mr-2 h-3.5 w-3.5" /> Edit goal
        </DropdownMenuItem>
        {goal.status === 'completed' ? (
          <DropdownMenuItem onClick={() => setStatus(goal, 'active')}>
            <FaRotateLeft className="mr-2 h-3.5 w-3.5" /> Reopen goal
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={() => setStatus(goal, 'completed')}>
            <FaCircleCheck className="mr-2 h-3.5 w-3.5" /> Mark complete
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault()
            setDeletingGoal(goal)
          }}
          className="text-danger focus:text-danger"
        >
          <FaTrashCan className="mr-2 h-3.5 w-3.5" /> Delete…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const renderMilestones = (goal: Goal) => (
    <div className="anim-fade-up mt-3 space-y-1.5 border-t pt-3">
      {/* The list scrolls INSIDE the goal card (~4 rows visible) instead of
          stretching the card — and with it the whole page — taller on every
          added milestone. overscroll-contain stops the wheel from chaining
          to the page scroll once the list end is reached; the small pr/nr
          padding keeps the scrollbar from covering row text. The add input
          stays pinned BELOW the scroller so new milestones never require
          scrolling to reach. */}
      {goal.milestones.length > 0 && (
        <div
          ref={(el) => { scrollerRefs.current.set(goal.id, el) }}
          className="-mr-1 max-h-40 space-y-1.5 overflow-y-auto overscroll-contain pr-1"
        >
          {goal.milestones.map((m) => (
            <MilestoneRow key={m.id} m={m} onToggle={() => toggleMilestone(goal, m)} onDeleted={reload} />
          ))}
        </div>
      )}
      <AddMilestoneInline goalId={goal.id} onAdded={reload} />
    </div>
  )

  return (
    <div className="anim-fade-up space-y-4 pb-8">
      <PageHeader
        title="Goals"
        description="This week’s steps, not someday lists — every goal shows its next step."
        actions={
          <>
            {active.length > 0 && (
              <Button onClick={() => setCreateOpen(true)}>
                <FaPlus className="mr-1.5 h-4 w-4" /> New goal
              </Button>
            )}
            {(active.length > 0 || weekSteps > 0) && (
              <ProgressRing
                value={(weekSteps / STEP_TARGET) * 100}
                size={44}
                stroke={5}
                color="var(--chart-2)"
                label={<span className="font-mono text-xs font-semibold">{weekSteps}</span>}
                sublabel="steps this week"
              />
            )}
          </>
        }
      />

      {active.length === 0 ? (
        <EmptyState
          icon={<FaBullseye className="h-5 w-5" />}
          title={completed.length > 0 ? 'No active goals right now' : 'Set your first goal'}
          description={
            completed.length > 0
              ? 'You completed everything — time to aim at something new. Break it into milestones and watch the progress ring build up.'
              : 'Break a big ambition into milestones, check them off, and watch the progress ring and streak build up.'
          }
          action={{ label: 'Create a goal', onClick: () => setCreateOpen(true) }}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {active.map((goal) => {
            const done = goal.milestones.filter((m) => m.done).length
            const pct = goal.milestones.length ? Math.round((done / goal.milestones.length) * 100) : 0
            const dl = daysUntil(goal.deadline)
            // The goal's one visible next action — first unchecked milestone
            // (already ordered by `order` from the API). Surfaced on the card
            // so taking a step never requires expanding anything.
            const next = goal.milestones.find((m) => !m.done)
            const isOpen = expanded.has(goal.id)
            const hex = colorHex(goal.color)
            const velData = (goal.velocity ?? []).map((v, i) => ({ week: `W${i + 1}`, completed: v }))

            return (
              <Card key={goal.id} className="transition-shadow hover:shadow-soft">
                <CardContent className="p-5">
                  <div className="flex items-start gap-3">
                    <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: hex }} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug">{goal.title}</p>
                      {goal.description && <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{goal.description}</p>}
                    </div>
                    {goal.streak > 0 && (
                      <span className="flex shrink-0 items-center gap-1 rounded-full bg-warning/10 px-2 py-1 text-xs font-semibold text-warning">
                        <FaFire className="h-3.5 w-3.5" /> {goal.streak}
                      </span>
                    )}
                    {goalMenu(goal)}
                    <button onClick={() => toggleExpand(goal.id)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted" aria-label={isOpen ? 'Collapse' : 'Expand milestones'}>
                      {isOpen ? <FaChevronDown className="h-4 w-4" /> : <FaChevronRight className="h-4 w-4" />}
                    </button>
                  </div>

                  {/* Next step — one obvious action per card, no expanding
                      needed: check it right here, or book it onto today's plan
                      as a 10-minute block. */}
                  {next ? (
                    <div className="mt-3 flex items-center gap-2.5 rounded-[10px] border bg-muted/30 px-3 py-2">
                      <Checkbox checked={false} onCheckedChange={() => toggleMilestone(goal, next)} aria-label={`Mark “${next.title}” done`} />
                      <p className="min-w-0 flex-1 truncate text-xs font-medium">{next.title}</p>
                      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">next</span>
                      <button
                        onClick={() => planStep(next)}
                        className="flex h-6 shrink-0 items-center gap-1 rounded-lg px-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        aria-label={`Add “${next.title}” to today’s plan`}
                      >
                        <FaCalendarPlus className="h-3 w-3" /> Plan
                      </button>
                    </div>
                  ) : goal.milestones.length > 0 ? (
                    <div className="mt-3 flex items-center gap-2 rounded-[10px] bg-success/5 px-3 py-2 text-xs text-muted-foreground">
                      <FaCircleCheck className="h-3.5 w-3.5 shrink-0 text-success" /> All steps done
                    </div>
                  ) : (
                    <button
                      onClick={() => toggleExpand(goal.id)}
                      className="mt-3 flex w-full items-center gap-2 rounded-[10px] border bg-muted/30 px-3 py-2 text-xs text-muted-foreground transition-colors hover:bg-muted/50"
                    >
                      <FaPlus className="h-3 w-3" /> Break it down — add the first step
                    </button>
                  )}

                  <div className="mt-3 flex items-center gap-3">
                    <Progress value={pct} className="h-2" style={{ ['--progress-bg' as string]: hex }} />
                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums" style={{ color: hex }}>{pct}%</span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="tabular-nums">{done}/{goal.milestones.length} milestones</span>
                    {/* Deadlines stay quiet — a past date is never painted red;
                        the goal simply carried into this week. */}
                    {goal.deadline && (
                      <span className="inline-flex items-center gap-1">
                        {dl !== null && dl < 0 ? (
                          <><FaRotateLeft className="h-3 w-3" /> carried into this week</>
                        ) : (
                          <><FaCalendarDay className="h-3 w-3" /> {dl !== null ? `${dl}d left` : fmtDate(goal.deadline)}</>
                        )}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <FaArrowTrendUp className="h-3 w-3" /> {goal.velocity?.reduce((a, b) => a + b, 0) ?? 0} / 8wk
                    </span>
                  </div>

                  {/* mini velocity sparkline */}
                  <div className="mt-3 h-14">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={velData} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
                        <defs>
                          <linearGradient id={`vel-${goal.id}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={hex} stopOpacity={0.35} />
                            <stop offset="100%" stopColor={hex} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <XAxis dataKey="week" hide />
                        <YAxis hide allowDecimals={false} />
                        <Area type="monotone" dataKey="completed" stroke={hex} strokeWidth={1.5} fill={`url(#vel-${goal.id})`} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  {/* milestone checklist */}
                  {isOpen && renderMilestones(goal)}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {completed.length > 0 && (
        <>
          <h2 className="flex items-center gap-2 pt-3 text-sm font-semibold text-muted-foreground">
            Completed
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {completed.map((goal) => {
              const done = goal.milestones.filter((m) => m.done).length
              const pct = goal.milestones.length ? Math.round((done / goal.milestones.length) * 100) : 100
              const isOpen = expanded.has(goal.id)
              const hex = colorHex(goal.color)

              return (
                <Card key={goal.id} className="border-success/30 bg-success/5 transition-shadow hover:shadow-soft">
                  <CardContent className="p-5">
                    <div className="flex items-start gap-3">
                      <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: hex }} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-snug">{goal.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Completed{goal.completedAt ? ` ${fmtDate(goal.completedAt, { month: 'short', day: 'numeric' })}` : ''} · {goal.milestones.length} milestones
                        </p>
                      </div>
                      <button
                        onClick={() => setStatus(goal, 'active')}
                        className="flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-success/40 bg-background px-2 text-xs font-medium text-success transition-colors hover:bg-success/10"
                        aria-label={`Reopen ${goal.title}`}
                      >
                        <FaRotateLeft className="h-3.5 w-3.5" /> Reopen
                      </button>
                      {goalMenu(goal)}
                      {goal.milestones.length > 0 && (
                        <button onClick={() => toggleExpand(goal.id)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted" aria-label={isOpen ? 'Collapse' : 'Expand milestones'}>
                          {isOpen ? <FaChevronDown className="h-4 w-4" /> : <FaChevronRight className="h-4 w-4" />}
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex items-center gap-3">
                      <Progress value={pct} className="h-2" style={{ ['--progress-bg' as string]: hex }} />
                      <span className="shrink-0 font-mono text-xs font-semibold tabular-nums" style={{ color: hex }}>{pct}%</span>
                    </div>

                    {/* milestones stay fully editable — unchecking one reopens the goal */}
                    {isOpen && goal.milestones.length > 0 && renderMilestones(goal)}
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </>
      )}

      <CreateGoalDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={() => reload()} />
      <EditGoalDialog goal={editGoal} onOpenChange={() => setEditGoal(null)} onSaved={() => reload()} />

      <AlertDialog open={deletingGoal !== null} onOpenChange={(v) => !v && setDeletingGoal(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deletingGoal?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the goal and its {deletingGoal?.milestones.length ?? 0} milestone{deletingGoal?.milestones.length === 1 ? '' : 's'} — completed ones included. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              disabled={deleteBusy}
              onClick={async () => {
                if (!deletingGoal) return
                setDeleteBusy(true)
                await deleteGoal(deletingGoal)
                setDeleteBusy(false)
              }}
            >
              {deleteBusy ? <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" /> : <FaTrashCan className="mr-1.5 h-4 w-4" />}
              Delete goal
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ─── Milestone row with toggle, rename and delete ───────────────────
function MilestoneRow({ m, onToggle, onDeleted }: { m: Milestone; onToggle: () => void; onDeleted: () => void }) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(m.title)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const { toast } = useToast()

  async function save() {
    const t = title.trim()
    if (!t || t === m.title) return setEditing(false)
    setBusy(true)
    try {
      await api.patch(`/api/milestones/${m.id}`, { title: t })
      setEditing(false)
      onDeleted()
    } catch {
      toast({ title: 'Could not rename milestone', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  if (editing) {
    return (
      <div className="flex items-center gap-2 px-2 py-1">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
            if (e.key === 'Escape') {
              setTitle(m.title)
              setEditing(false)
            }
          }}
          className="h-8 text-sm"
          autoFocus
          aria-label="Milestone title"
        />
        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={save} disabled={busy} aria-label="Save title">
          {busy ? <FaSpinner className="h-3.5 w-3.5 animate-spin" /> : <FaCheck className="h-3.5 w-3.5" />}
        </Button>
      </div>
    )
  }

  return (
    <div className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted/50">
      <Checkbox checked={m.done} onCheckedChange={onToggle} aria-label={`Toggle ${m.title}`} />
      <span className={cn('min-w-0 flex-1 truncate text-sm', m.done && 'text-muted-foreground line-through')}>{m.title}</span>
      {m.completedAt && <span className="shrink-0 text-[10px] text-success">{fmtDate(m.completedAt, { month: 'short', day: 'numeric' })}</span>}
      <button
        onClick={() => setEditing(true)}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
        aria-label="Rename milestone"
      >
        <FaPencil className="h-3 w-3" />
      </button>
      <button
        onClick={() => setConfirming(true)}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
        aria-label={`Delete milestone ${m.title}`}
      >
        <FaTrashCan className="h-3 w-3" />
      </button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{m.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The milestone is removed from this goal. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await api.del(`/api/milestones/${m.id}`)
                  onDeleted()
                } catch {
                  toast({ title: 'Could not delete milestone', variant: 'destructive' })
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy ? <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" /> : <FaTrashCan className="mr-1.5 h-4 w-4" />}
              Delete milestone
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function AddMilestoneInline({ goalId, onAdded }: { goalId: string; onAdded: () => void }) {
  const { toast } = useToast()
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)

  const add = async () => {
    if (!value.trim() || busy) return
    setBusy(true)
    try {
      await api.post('/api/milestones', { goalId, title: value.trim() })
      setValue('')
      onAdded()
    } catch (e) {
      toast({ title: 'Could not add milestone', description: e instanceof Error ? e.message : undefined, variant: 'destructive' })
    } finally {
      // finally matters: without it a failed POST left the button disabled forever
      setBusy(false)
    }
  }

  return (
    <div className="flex gap-2">
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') add()
        }}
        placeholder="Add milestone…"
        className="h-8 text-sm"
        aria-label="New milestone"
      />
      <Button size="sm" variant="ghost" className="h-8" disabled={busy || !value.trim()} onClick={add} aria-label="Add milestone">
        <FaPlus className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
}

// ─── Create goal ────────────────────────────────────────────────────
function CreateGoalDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated: () => void }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('learning')
  const [color, setColor] = useState('teal')
  const [deadline, setDeadline] = useState('')
  const [milestoneInput, setMilestoneInput] = useState('')
  const [milestones, setMilestones] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  async function create() {
    if (!title.trim()) return
    setBusy(true)
    try {
      await api.post('/api/goals', {
        title, description, category, color,
        deadline: deadline || undefined,
        milestones: milestones.map((m) => ({ title: m })),
      })
      setTitle(''); setDescription(''); setMilestones([]); setDeadline('')
      onOpenChange(false)
      onCreated()
    } catch {
      toast({ title: 'Failed to create goal', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New goal</DialogTitle>
          <DialogDescription>Describe the outcome, then list the milestones (intermediary steps) that get you there.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Land a 2027 summer internship" aria-label="Goal title" autoFocus />
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Why does this matter? (optional)" className="min-h-[60px]" aria-label="Description" />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted-foreground">Category</label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => <SelectItem key={c} value={c} className="capitalize">{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Deadline</label>
              <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Color</label>
            <div className="mt-1.5 flex gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={cn('h-7 w-7 rounded-full border-2 transition-transform hover:scale-110', color === c ? 'border-foreground' : 'border-transparent')}
                  style={{ background: colorHex(c) }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Milestones</label>
            <div className="mt-1.5 flex gap-2">
              <Input
                value={milestoneInput}
                onChange={(e) => setMilestoneInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && milestoneInput.trim()) {
                    e.preventDefault()
                    setMilestones((m) => [...m, milestoneInput.trim()])
                    setMilestoneInput('')
                  }
                }}
                placeholder="e.g. Finish portfolio site"
              />
              <Button variant="secondary" onClick={() => {
                if (milestoneInput.trim()) {
                  setMilestones((m) => [...m, milestoneInput.trim()])
                  setMilestoneInput('')
                }
              }}>Add</Button>
            </div>
            {milestones.length > 0 && (
              <ul className="mt-2 space-y-1">
                {milestones.map((m, i) => (
                  <li key={i} className="flex items-center gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5 text-sm">
                    <PriorityDot priority="med" /> <span className="flex-1">{m}</span>
                    <button onClick={() => setMilestones((ms) => ms.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-danger" aria-label="Remove">
                      <FaTrashCan className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={create} disabled={busy || !title.trim()}>
            {busy && <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" />} Create goal
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── Edit goal — works for active AND completed goals ───────────────
function EditGoalDialog({ goal, onOpenChange, onSaved }: { goal: Goal | null; onOpenChange: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('learning')
  const [color, setColor] = useState('teal')
  const [deadline, setDeadline] = useState('')
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()
  const [loadedFor, setLoadedFor] = useState<string | null>(null)

  // prefill whenever a different goal is opened
  if (goal && loadedFor !== goal.id) {
    setLoadedFor(goal.id)
    setTitle(goal.title)
    setDescription(goal.description ?? '')
    setCategory(goal.category)
    setColor(goal.color)
    setDeadline(goal.deadline ? goal.deadline.slice(0, 10) : '')
  }

  async function save() {
    if (!goal || !title.trim()) return
    setBusy(true)
    try {
      await api.patch(`/api/goals/${goal.id}`, {
        title: title.trim(), description, category, color,
        deadline: deadline || null,
      })
      toast({ title: 'Goal updated' })
      onOpenChange()
      onSaved()
    } catch {
      toast({ title: 'Failed to update goal', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!goal} onOpenChange={(v) => !v && onOpenChange()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit goal</DialogTitle>
          <DialogDescription>Change anything — title, deadline, color. Works for completed goals too.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Goal title" aria-label="Goal title" autoFocus />
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Why does this matter? (optional)" className="min-h-[60px]" aria-label="Description" />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted-foreground">Category</label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => <SelectItem key={c} value={c} className="capitalize">{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Deadline</label>
              <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Color</label>
            <div className="mt-1.5 flex gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={cn('h-7 w-7 rounded-full border-2 transition-transform hover:scale-110', color === c ? 'border-foreground' : 'border-transparent')}
                  style={{ background: colorHex(c) }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onOpenChange}>Cancel</Button>
          <Button onClick={save} disabled={busy || !title.trim()}>
            {busy && <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" />} Save changes
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
