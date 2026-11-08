'use client'

import { FaBolt, FaBell, FaBookOpen, FaBrain, FaBullseye, FaCalendarDay, FaChevronRight, FaClock, FaCloudSun, FaFire, FaLayerGroup, FaMoon, FaNewspaper, FaSpinner, FaStopwatch, FaSun, FaTriangleExclamation } from 'react-icons/fa6'
import { useMemo, useState } from 'react'
import { api, todayISO, fmtDate } from '@/lib/client'
import { useUI } from '@/lib/nav-config'
import type { DashboardData, Task, Reminder } from '@/lib/types'
import { useApi } from '@/lib/client'
import { recurrenceLabel } from '@/lib/reminder-span'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ProgressRing, SwipeTaskRow, PriorityDot, EmptyState, SkeletonCard, colorHex } from '@/components/shared'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { useAutoSync } from '@/hooks/use-auto-sync'
import { fireConfetti } from '@/lib/confetti'

function greeting() {
  const h = new Date().getHours()
  if (h < 5) return { text: 'Burning the midnight oil', icon: <FaMoon className="h-4 w-4" /> }
  if (h < 12) return { text: 'Good morning', icon: <FaSun className="h-4 w-4" /> }
  if (h < 18) return { text: 'Good afternoon', icon: <FaSun className="h-4 w-4" /> }
  return { text: 'Good evening', icon: <FaCloudSun className="h-4 w-4" /> }
}

// task row body shared by nested (under-plan) and individual timeline rows
function NestedTaskBody({ task: t, completing, onToggle, onFocus }: {
  task: Task
  completing: boolean
  onToggle: (t: Task) => void
  onFocus: () => void
}) {
  return (
    <div className={cn('flex items-start gap-3 px-3 py-2.5', completing && 'opacity-40')}>
      <Checkbox
        checked={false}
        onCheckedChange={() => onToggle(t)}
        aria-label={`Complete ${t.title}`}
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{t.title}</p>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
          <PriorityDot priority={t.priority} />
          {t.dueDate && <span>{fmtDate(t.dueDate, { hour: 'numeric', minute: '2-digit' })}</span>}
          <span>~{t.estimate}m</span>
          {t.goal && (
            <span className="inline-flex items-center gap-1">
              <FaBullseye className="h-3 w-3" style={{ color: colorHex(t.goal.color) }} /> {t.goal.title}
            </span>
          )}
        </div>
      </div>
      <button
        onClick={onFocus}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
        aria-label={`Focus on ${t.title}`}
      >
        <FaStopwatch className="h-4 w-4" />
      </button>
    </div>
  )
}

export function DashboardView() {
  const setView = useUI((s) => s.setView)
  const openReader = useUI((s) => s.openReader)
  const setReaderMemoryHint = useUI((s) => s.setReaderMemoryHint)
  const setCopilotOpen = useUI((s) => s.setCopilotOpen)
  const setFocusTask = useUI((s) => s.setFocusTask)
  const { toast } = useToast()
  // tzOffset keeps every "today" window on the USER's calendar (the serverless
  // runtime runs on UTC — without it early-morning items shift days)
  const tzOffset = new Date().getTimezoneOffset()
  const { data, loading, error, setData, reload } = useApi<DashboardData>(`/api/dashboard?tzOffset=${tzOffset}`)
  const [completingIds, setCompletingIds] = useState<Set<string>>(new Set())

  // First visit / stale feed: quietly pull news in the background so the digest
  // card is never a dead end. Dashboard refreshes itself when the fetch lands.
  const { autoFetching: newsAutoFetching } = useAutoSync({
    key: 'news',
    statusEndpoint: '/api/news/status',
    fetchEndpoint: '/api/news/fetch',
    onAutoFetched: () => {
      reload()
    },
  })

  const g = greeting()

  // ── Today's timeline grouping ──
  // Tasks attached to a plan render UNDER that plan (never in a second flat
  // list — no duplication); tasks without a plan are "individual". Counts
  // are capped so the dashboard stays a briefing, not a backlog.
  const timeline = useMemo(() => {
    const byPlan = new Map<string, Task[]>()
    const individual: Task[] = []
    for (const t of data?.todayTasks ?? []) {
      if (t.planId) {
        const arr = byPlan.get(t.planId) ?? []
        arr.push(t)
        byPlan.set(t.planId, arr)
      } else {
        individual.push(t)
      }
    }
    const shownPlans = (data?.todayPlans ?? []).slice(0, 5).map((p) => ({ id: p.id, title: p.title, tasks: byPlan.get(p.id) ?? [] }))
    const shownIds = new Set(shownPlans.map((s) => s.id))
    // tasks whose plan didn't make the "today" cut still stay under their own
    // plan (mini rows), never dumped into the flat list
    const extras = [...byPlan.entries()]
      .filter(([id]) => !shownIds.has(id))
      .slice(0, 3)
      .map(([id, tasks]) => ({ id, title: tasks[0]?.plan?.title ?? 'Plan', tasks }))
    return { shownPlans, extras, individual }
  }, [data])

  async function toggleTask(t: Task) {
    const done = t.status === 'done'
    try {
      const { task } = await api.patch<{ task: Task }>(`/api/tasks/${t.id}`, { status: done ? 'todo' : 'done' })
      if (data) {
        if (!done) {
          // completed — remove from today list
          setData({ ...data, briefing: { ...data.briefing, tasksDoneToday: data.briefing.tasksDoneToday + 1 }, todayTasks: data.todayTasks.filter((x) => x.id !== t.id) })
          if (data.briefing.nextBestTask?.id === t.id) fireConfetti(50)
        }
      }
      setCompletingIds((prev) => new Set(prev).add(t.id))
      void task
    } catch {
      toast({ title: 'Could not update task', variant: 'destructive' })
    }
  }

  async function snoozeTask(t: Task) {
    try {
      await api.patch(`/api/tasks/${t.id}`, { snooze: 1, baseDue: t.dueDate ?? todayISO() })
      if (data) setData({ ...data, todayTasks: data.todayTasks.filter((x) => x.id !== t.id) })
      toast({ title: 'Snoozed to tomorrow' })
    } catch {
      toast({ title: 'Could not snooze task', variant: 'destructive' })
    }
  }

  // a reminder checked off here hides its CURRENT occurrence only — a monthly
  // reminder done today still comes back next month
  async function dismissReminder(r: Reminder) {
    try {
      await api.patch(`/api/reminders/${r.id}`, { done: true })
      if (data) setData({ ...data, todayReminders: (data.todayReminders ?? []).filter((x) => x.id !== r.id) })
    } catch {
      toast({ title: 'Could not dismiss reminder', variant: 'destructive' })
    }
  }

  if (loading || !data) {
    // a failed cold load used to spin skeletons forever — distinguish it
    if (!loading && error) {
      return (
        <div className="anim-fade-up space-y-4">
          <EmptyState
            icon={<FaTriangleExclamation className="h-5 w-5 text-danger" />}
            title="Couldn't load your day"
            description="Something went wrong while fetching your briefing, tasks and goals. Your data is safe — nothing was lost."
            action={{ label: 'Try again', onClick: () => reload() }}
          />
        </div>
      )
    }
    return (
      <div className="space-y-4">
        <SkeletonCard className="h-28" />
        <div className="grid gap-4 md:grid-cols-2">
          <SkeletonCard className="h-64" />
          <SkeletonCard className="h-64" />
        </div>
        <SkeletonCard className="h-48" />
      </div>
    )
  }

  const b = data.briefing

  return (
    <div className="anim-fade-up space-y-5 pb-8">
      {/* Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {g.icon}
            {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          </div>
          <h1 className="mt-1 break-words text-2xl font-bold tracking-tight">
            {g.text}, {data.greetingName}
          </h1>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <FaClock className="h-3.5 w-3.5" /> {b.readMinutesToday}m read · {b.focusMinutesToday}m focused today
        </div>
      </div>

      {/* Copilot briefing card */}
      <Card className="gap-4 py-5 transition-shadow hover:shadow-soft">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            Daily briefing
          </CardTitle>
          <CardAction>
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setCopilotOpen(true)}>
              Ask Copilot <FaChevronRight className="h-3.5 w-3.5" />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-2">
            {b.dueFlashcards > 0 && (
              <button onClick={() => setView('flashcards')} className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted">
                <FaLayerGroup className="h-3.5 w-3.5 text-primary" /> {b.dueFlashcards} flashcard{b.dueFlashcards === 1 ? '' : 's'} due
              </button>
            )}
            {b.memory.dueCount > 0 && b.memory.docs[0] && (
              <button
                onClick={() => {
                  setReaderMemoryHint(true)
                  openReader(b.memory.docs[0].id)
                }}
                className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted"
              >
                <FaBrain className="h-3.5 w-3.5 text-primary" /> {b.memory.dueCount} checkpoint{b.memory.dueCount === 1 ? '' : 's'} to refresh
              </button>
            )}
            {b.unreadNews > 0 && (
              <button onClick={() => setView('news')} className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted">
                <FaNewspaper className="h-3.5 w-3.5 text-primary" /> {b.unreadNews} unread storie{b.unreadNews === 1 ? 'y' : 's'}
              </button>
            )}
            {b.streakBest > 0 && (
              <span className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-medium">
                <FaFire className="h-3.5 w-3.5 text-warning" /> {b.streakBest}-day best streak
              </span>
            )}
            <span className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-medium">
              <FaBolt className="h-3.5 w-3.5 text-primary" /> {b.tasksDoneToday}/{b.tasksTotalToday} tasks today
            </span>
          </div>
          {b.nextBestTask && (
            <div className="flex items-start gap-2 rounded-lg bg-card p-3">
              <FaBolt className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">Next best task</p>
                <p className="truncate font-medium">{b.nextBestTask.title}</p>
              </div>
            </div>
          )}
          {b.atRiskGoals.map((gr) => (
            <button key={gr.id} onClick={() => setView('goals')} className="flex w-full items-start gap-2 rounded-lg bg-danger/5 p-3 text-left transition-colors hover:bg-danger/10">
              <FaTriangleExclamation className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
              <div className="min-w-0">
                <p className="break-words text-xs font-medium text-danger">At-risk goal: {gr.title}</p>
                <p className="break-words text-xs text-muted-foreground">{gr.reason}</p>
              </div>
            </button>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Today's timeline */}
        <Card className="gap-4 py-5 transition-shadow hover:shadow-soft">
          <CardHeader>
            <CardTitle className="text-sm">Today&apos;s timeline</CardTitle>
            <CardAction>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setView('plans')}>
                Plans <FaChevronRight className="h-3.5 w-3.5" />
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.todayTasks.length === 0 && data.todayPlans.length === 0 && (data.todayReminders?.length ?? 0) === 0 ? (
              <div className="py-6 text-center">
                <p className="text-sm text-muted-foreground">Nothing scheduled today. Enjoy the calm — or plan something.</p>
                <Button variant="outline" size="sm" className="mt-2" onClick={() => setView('plans')}>
                  Open Plans
                </Button>
              </div>
            ) : (
              <>
                {/* reminders active today — dismissible (current occurrence only) */}
                {(data.todayReminders?.length ?? 0) > 0 && (
                  <div className="space-y-1.5">
                    <p className="flex items-center gap-1.5 pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      <FaBell className="h-3 w-3" /> Reminders for today
                    </p>
                    {data.todayReminders!.map((r) => (
                      <div key={r.id} className="flex items-center gap-3 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2.5">
                        <Checkbox checked={false} onCheckedChange={() => dismissReminder(r)} aria-label={`Done with ${r.title}`} className="mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{r.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {recurrenceLabel(r.recurrence, r.startDate)}
                            {r.showDays > 1 && r.recurrence !== 'daily' ? ` · shows for ${r.showDays} day${r.showDays === 1 ? '' : 's'}` : ''}
                          </p>
                        </div>
                        <FaBell className="h-4 w-4 shrink-0 text-warning" />
                      </div>
                    ))}
                  </div>
                )}

                {/* plans active today — each with its own tasks nested beneath it */}
                {timeline.shownPlans.map((section) => (
                  <div key={section.id} className="space-y-1.5">
                    <div className="flex items-center gap-2.5 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                      <FaCalendarDay className="h-4 w-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1 truncate font-medium">{section.title}</span>
                      {section.tasks.length > 0 && (
                        <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{section.tasks.length} task{section.tasks.length === 1 ? '' : 's'}</span>
                      )}
                    </div>
                    {section.tasks.slice(0, 3).map((t) => (
                      <div key={t.id} className="ml-5 sm:ml-7">
                        <SwipeTaskRow task={t} onToggle={toggleTask} onSnooze={snoozeTask}>
                          <NestedTaskBody task={t} completing={completingIds.has(t.id)} onToggle={toggleTask} onFocus={() => setFocusTask({ id: t.id, title: t.title, goalId: t.goalId })} />
                        </SwipeTaskRow>
                      </div>
                    ))}
                    {section.tasks.length > 3 && (
                      <button onClick={() => setView('plans')} className="block w-full text-center text-[10px] text-muted-foreground transition-colors hover:text-primary">
                        + {section.tasks.length - 3} more in this plan — open Plans
                      </button>
                    )}
                  </div>
                ))}

                {/* tasks from plans not active today — still under their plan */}
                {timeline.extras.map((section) => (
                  <div key={section.id} className="space-y-1.5">
                    <div className="flex items-center gap-2.5 rounded-lg border border-dashed px-3 py-2 text-sm">
                      <FaCalendarDay className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate font-medium text-muted-foreground">{section.title}</span>
                      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{section.tasks.length} task{section.tasks.length === 1 ? '' : 's'}</span>
                    </div>
                    {section.tasks.slice(0, 3).map((t) => (
                      <div key={t.id} className="ml-5 sm:ml-7">
                        <SwipeTaskRow task={t} onToggle={toggleTask} onSnooze={snoozeTask}>
                          <NestedTaskBody task={t} completing={completingIds.has(t.id)} onToggle={toggleTask} onFocus={() => setFocusTask({ id: t.id, title: t.title, goalId: t.goalId })} />
                        </SwipeTaskRow>
                      </div>
                    ))}
                  </div>
                ))}

                {/* individual tasks — no plan attached */}
                {timeline.individual.length > 0 && (
                  <>
                    <p className="pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Individual tasks</p>
                    {timeline.individual.slice(0, 6).map((t) => (
                      <SwipeTaskRow key={t.id} task={t} onToggle={toggleTask} onSnooze={snoozeTask}>
                        <NestedTaskBody task={t} completing={completingIds.has(t.id)} onToggle={toggleTask} onFocus={() => setFocusTask({ id: t.id, title: t.title, goalId: t.goalId })} />
                      </SwipeTaskRow>
                    ))}
                    {timeline.individual.length > 6 && (
                      <button onClick={() => setView('plans')} className="block w-full text-center text-[10px] text-muted-foreground transition-colors hover:text-primary">
                        + {timeline.individual.length - 6} more — open Plans
                      </button>
                    )}
                  </>
                )}
                <p className="hidden pt-1 text-center text-[10px] text-muted-foreground sm:block">
                  Drag a task sideways — right to complete, left to snooze
                </p>
              </>
            )}
          </CardContent>
        </Card>

        {/* Progress rings */}
        <Card className="gap-4 py-5 transition-shadow hover:shadow-soft">
          <CardHeader>
            <CardTitle className="text-sm">Active goals</CardTitle>
            <CardAction>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setView('goals')}>
                Goals <FaChevronRight className="h-3.5 w-3.5" />
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {data.goals.length === 0 ? (
              <EmptyState
                icon={<FaBullseye className="h-5 w-5" />}
                title="No goals yet"
                description="Set a goal with milestones and watch the rings fill as you progress."
                action={{ label: 'Create your first goal', onClick: () => setView('goals') }}
              />
            ) : (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4">
                {data.goals.map((goal) => (
                  <button key={goal.id} onClick={() => setView('goals')} className="group rounded-xl p-1 transition-transform active:scale-95">
                    <ProgressRing
                      value={goal.progress}
                      color={colorHex(goal.color)}
                      sublabel={
                        <span className="inline-flex items-center gap-1">
                          {goal.streak > 0 && <FaFire className="h-3 w-3 text-warning" />}
                          {goal.title}
                        </span>
                      }
                    />
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* News digest */}
        <Card className="gap-4 py-5 transition-shadow hover:shadow-soft">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <FaNewspaper className="h-4 w-4 text-primary" /> News &amp; Papers
            </CardTitle>
            <CardAction>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setView('news')}>
                Open <FaChevronRight className="h-3.5 w-3.5" />
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.newsDigest.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                  {newsAutoFetching && <FaSpinner className="h-3.5 w-3.5 animate-spin" />}
                  {newsAutoFetching ? 'Fetching the latest AI news…' : 'No stories yet — pull a fresh feed in one click.'}
                </p>
                {!newsAutoFetching && (
                  <Button variant="outline" size="sm" onClick={() => setView('news')}>
                    Go to News &amp; Papers
                  </Button>
                )}
              </div>
            ) : (
              data.newsDigest.map((n) => (
                <a
                  key={n.id}
                  href={n.url}
                  target="_blank"
                  rel="noreferrer"
                  className="group block rounded-xl border px-3 py-2.5 transition-colors hover:border-primary/30 hover:bg-muted/50"
                >
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{n.source ?? 'Web'}</span>
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide">{n.category}</span>
                  </div>
                  <p className="mt-1 line-clamp-1 text-sm font-medium [overflow-wrap:anywhere] group-hover:text-primary">{n.title}</p>
                  {n.summary && (
                    <div className="mt-1.5 space-y-1">
                      {n.summary
                        .split('\n')
                        .map((line) => line.trim())
                        .filter(Boolean)
                        .slice(0, 3)
                        .map((line, i) => (
                          <p key={i} className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                            <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-muted-foreground/40" />
                            <span className="line-clamp-1 [overflow-wrap:anywhere]">{line}</span>
                          </p>
                        ))}
                    </div>
                  )}
                </a>
              ))
            )}
          </CardContent>
        </Card>

        {/* Deadlines */}
        <Card className="gap-4 py-5 transition-shadow hover:shadow-soft">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <FaCalendarDay className="h-4 w-4 text-primary" /> Deadlines
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.deadlines.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No deadlines in the next 7 days.</p>
            ) : (
              data.deadlines.map((d) => (
                <div key={d.kind + d.id} className="flex items-center gap-3 rounded-lg border px-3 py-2.5">
                  <span
                    className={cn(
                      'h-2 w-2 shrink-0 rounded-full',
                      d.daysLeft < 0 ? 'bg-danger' : d.daysLeft <= 2 ? 'bg-warning' : 'bg-success'
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{d.title}</p>
                    <p className="break-words text-xs text-muted-foreground">{d.subtitle ?? (d.kind === 'task' ? 'Task' : d.kind === 'goal' ? 'Goal' : 'Application')}</p>
                  </div>
                  <Badge variant="outline" className={cn('shrink-0 text-[10px]', d.daysLeft < 0 && 'border-danger/50 text-danger', d.daysLeft >= 0 && d.daysLeft <= 2 && 'border-warning/50 text-warning')}>
                    {d.daysLeft < 0 ? `${-d.daysLeft}d overdue` : d.daysLeft === 0 ? 'Due today' : `${d.daysLeft}d`}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Continue reading */}
      {data.continueReading.length > 0 && (
        <Card className="gap-4 py-5 transition-shadow hover:shadow-soft">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <FaBookOpen className="h-4 w-4 text-primary" /> Continue reading
            </CardTitle>
            <CardAction>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setView('library')}>
                Library <FaChevronRight className="h-3.5 w-3.5" />
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {data.continueReading.map((doc) => (
                <button
                  key={doc.id}
                  onClick={() => openReader(doc.id)}
                  className="flex items-center gap-3 rounded-xl border p-3 text-left transition-all hover:shadow-soft active:scale-[0.99]"
                >
                  <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded-md border bg-secondary font-mono text-lg text-foreground/40">
                    {(doc.title.trim().charAt(0) || '·').toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{doc.title}</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <Progress value={doc.progress} className="h-1.5 w-full" />
                      <span className="shrink-0 text-[10px] text-muted-foreground">{doc.progress}%</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
