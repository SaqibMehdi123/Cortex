'use client'

import { FaArrowTrendUp, FaBell, FaBullseye, FaCalendarDays, FaCalendarWeek, FaCheck, FaChevronDown, FaChevronLeft, FaChevronRight, FaClock, FaClone, FaEllipsis, FaList, FaPencil, FaPlus, FaSpinner, FaStopwatch, FaSun, FaTableColumns, FaTrashCan, FaWandMagicSparkles, FaXmark } from 'react-icons/fa6'
import { useCallback, useMemo, useState, useEffect, type FormEvent, type ReactNode } from 'react'
import { api, todayISO } from '@/lib/client'
import type { Plan, Task, Goal, Reminder } from '@/lib/types'
import { useApi } from '@/lib/client'
import { planSpan, formatSpan, hasTimePart } from '@/lib/plan-span'
import { reminderActiveOn, recurrenceLabel } from '@/lib/reminder-span'
import { usePomodoro } from '@/lib/pomodoro'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { TimePicker } from '@/components/ui/time-picker'
import { useToast } from '@/hooks/use-toast'
import { ToastAction } from '@/components/ui/toast'
import { useUI } from '@/lib/nav-config'
import { cn } from '@/lib/utils'
import { PriorityDot, EmptyState, Segmented, SkeletonCard, useMediaQuery } from '@/components/shared'
import { Drawer, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { motion, AnimatePresence } from 'framer-motion'

type PlanNode = Plan & { children: Plan[] }

// Collapse-state persistence for the outline tree, the hide/show sub-items
// toggle must survive page reloads, so the collapsed id set lives in
// localStorage (IDs are DB ids, stable across sessions). Browser-wide by
// design, same convention as reader.tsx's page markers; stale ids of since-
// deleted plans/tasks are harmless (they simply never match again).
const COLLAPSED_KEY = 'cortex:plans:collapsed'

export function PlansView() {
  const { toast } = useToast()
  const setCaptureOpen = useUI((s) => s.setCaptureOpen)
  const { data, loading, reload } = useApi<{ plans: PlanNode[] }>('/api/plans')
  // one page, two boards: outline (the plan tree) is the default and the
  // home of everything; kanban is an optional task-status lens.
  // Above the tree sit two day-scoped cards, the day agenda (individual
  // tasks for the selected day + a quick-add) and reminders, plans
  // themselves are NOT repeated there; they live in the outline below.
  const [mode, setMode] = useState<'outline' | 'kanban'>('outline')
  const [selectedDay, setSelectedDay] = useState(todayISO())
  // Week navigation: 0 = the current week, -1 = last week, +1 = next, so a
  // past day stays reachable (on a Monday you can still open last Sunday's
  // agenda and kanban to review what was planned and what got done).
  const [weekOffset, setWeekOffset] = useState(0)
  const [addOpen, setAddOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  // ISO date of the week-strip day currently hovered by a dragged task
  // paints a ring on the drop target so "drag to reschedule" is discoverable.
  const [dragOverDay, setDragOverDay] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  // Re-hydrate the saved collapse state once after mount. Reading localStorage
  // during the render would throw on the server (Next SSRs client components'
  // first paint) and would mismatch hydration, so the tree always renders
  // expanded for that first paint and collapses the moment this lands.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(COLLAPSED_KEY)
      if (raw) setCollapsed(new Set(JSON.parse(raw) as string[]))
    } catch {
      /* corrupt or unavailable storage, start expanded */
    }
  }, [])
  // Persist on every change. This also fires right after the hydration write
  // above lands, writing back what was just read, idempotent.
  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed]))
    } catch {
      /* private mode / quota, collapsing just won't persist */
    }
  }, [collapsed])
  const [goalFor, setGoalFor] = useState<PlanNode | null>(null)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [editPlan, setEditPlan] = useState<PlanNode | null>(null)
  const [templateFor, setTemplateFor] = useState<PlanNode | null>(null)
  const [editingReminder, setEditingReminder] = useState<Reminder | null>(null)

  const week = useMemo(() => {
    const now = new Date()
    const day = (now.getDay() + 6) % 7 // Monday=0
    const monday = new Date(now)
    monday.setDate(now.getDate() - day + weekOffset * 7)
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(monday)
      d.setDate(monday.getDate() + i)
      return d
    })
  }, [weekOffset])
  // "Sep 8 - 14" for the week pager (same-month weeks collapse the range).
  const weekLabel = useMemo(() => {
    const a = week[0]
    const b = week[6]
    const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
    const left = a.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    const right = b.toLocaleDateString('en-US', sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' })
    return `${left} - ${right}`
  }, [week])
  // Relative tag over the pager's range, turns a bare date range into a
  // position the eye can parse at a glance ("Last week" reads faster than
  // "is Oct 19 before or after Oct 26?").
  const relativeWeekLabel =
    weekOffset === 0 ? 'This week'
    : weekOffset === -1 ? 'Last week'
    : weekOffset < 0 ? `${-weekOffset} weeks ago`
    : weekOffset === 1 ? 'Next week'
    : `In ${weekOffset} weeks`
  const awayFromToday = weekOffset !== 0 || selectedDay !== todayISO()
  // Step a whole week back/forward and land on the target week's EDGE day:
  // going BACK enters the target week at its last day (Sunday, the day of
  // that week closest to today, so from a Wednesday you land on the previous
  // Sunday, not the previous Wednesday); going FORWARD enters at its first
  // day (Monday, a planning pass starts at the week's beginning). The
  // anchor derives from the current week's Monday (week[0]) so it is
  // independent of whichever day happens to be selected.
  const shiftWeek = (dir: number) => {
    const monday = new Date(week[0])
    monday.setDate(monday.getDate() + dir * 7)
    const anchor = new Date(monday)
    if (dir < 0) anchor.setDate(anchor.getDate() + 6) // Sunday = last day
    setWeekOffset((o) => o + dir)
    setSelectedDay(todayISO(anchor))
  }
  // Back to the current week + today.
  const goToday = () => {
    setWeekOffset(0)
    setSelectedDay(todayISO())
  }

  // tzOffset (Date#getTimezoneOffset, minutes) lets the server build the day
  // window on the USER's calendar instead of the server's UTC clock.
  const tzOffset = new Date().getTimezoneOffset()
  const dayTasks = useApi<{ tasks: Task[] }>(
    `/api/tasks?date=${selectedDay}&tzOffset=${tzOffset}`,
    [selectedDay]
  )
  // Tasks with no plan (quick-capture home AND the kanban's individual
  // column source). ALL statuses, the kanban's Done column needs them too;
  // the day agenda's "Unscheduled" group filters done ones out itself.
  const unassignedTasks = useApi<{ tasks: Task[] }>(`/api/tasks?unassigned=1`, [])
  // Kanban cutoff, local midnight of the selected day expressed as a UTC
  // instant (same convention as the tasks day-window API). The board is a
  // day-aware lens: tasks completed before this moment, or scheduled before
  // it and still open, stay in the outline instead of the board.
  const kanbanCutoff = useMemo(() => {
    const [y, m, d] = selectedDay.split('-').map((v) => Number.parseInt(v, 10))
    return Date.UTC(y, (m || 1) - 1, d || 1) + tzOffset * 60_000
  }, [selectedDay, tzOffset])
  // Reminders, filtered per selected day by the shared reminder-span rules.
  const reminders = useApi<{ reminders: Reminder[] }>('/api/reminders', [])
  const activeReminders = useMemo(
    () => (reminders.data?.reminders ?? []).filter((r) => reminderActiveOn(r, selectedDay)),
    [reminders.data, selectedDay]
  )

  const allPlansFlat = useMemo(() => {
    const out: { id: string; title: string; timeframe: string }[] = []
    const walk = (nodes: PlanNode[]) => {
      for (const n of nodes) {
        out.push({ id: n.id, title: `${n.timeframe === 'day' ? '☀' : n.timeframe === 'week' ? '🗓' : n.timeframe === 'month' ? '📅' : n.timeframe === 'quarter' ? '📈' : '🎯'} ${n.title}`, timeframe: n.timeframe })
        walk((n.children as PlanNode[]) ?? [])
      }
    }
    walk(data?.plans ?? [])
    return out
  }, [data])

  async function toggleTask(t: Task) {
    const next = t.status === 'done' ? 'todo' : 'done'
    try {
      await api.patch(`/api/tasks/${t.id}`, { status: next })
      reload()
      dayTasks.reload()
      unassignedTasks.reload()
    } catch {
      toast({ title: 'Could not update task', variant: 'destructive' })
    }
  }

  async function snoozeTask(t: Task) {
    try {
      await api.patch(`/api/tasks/${t.id}`, { snooze: 1, baseDue: t.dueDate ?? todayISO() })
      toast({ title: 'Snoozed to tomorrow' })
      reload()
      dayTasks.reload()
      unassignedTasks.reload()
    } catch {
      toast({ title: 'Could not snooze', variant: 'destructive' })
    }
  }

  async function addTaskToPlan(planId: string | null, title: string, dueISO?: string) {
    try {
      await api.post('/api/tasks', { title, planId, dueDate: dueISO ?? (planId ? undefined : selectedDay) })
      reload()
      dayTasks.reload()
      unassignedTasks.reload()
    } catch {
      toast({ title: 'Could not add task', variant: 'destructive' })
    }
  }

  // Day-agenda quick-add: creates a STANDALONE task (no plan), the
  // replacement for the old inbox adds. The date defaults to the selected
  // day; time optional.
  async function addDayTask(title: string, dueISO?: string) {
    try {
      await api.post('/api/tasks', { title, dueDate: dueISO })
      toast({ title: 'Task added', description: dueISO ? undefined : 'No date set, find it under Unscheduled.' })
      reload()
      dayTasks.reload()
      unassignedTasks.reload()
    } catch {
      toast({ title: 'Could not add task', variant: 'destructive' })
    }
  }

  function reloadAll() {
    reload()
    dayTasks.reload()
    unassignedTasks.reload()
  }

  function openEdit(t: Task) {
    setEditingTask(t)
    setEditOpen(true)
  }

  // ── reminders ──
  async function completeReminder(r: Reminder) {
    try {
      await api.patch(`/api/reminders/${r.id}`, { done: true })
      reminders.reload()
      toast({
        title: 'Reminder completed',
        action: (
          <ToastAction altText="Undo" onClick={() => { void api.patch(`/api/reminders/${r.id}`, { done: false }).then(() => reminders.reload()) }}>
            Undo
          </ToastAction>
        ),
      })
    } catch (e) {
      toast({ title: 'Could not update reminder', description: e instanceof Error ? e.message : undefined, variant: 'destructive' })
    }
  }

  async function deleteReminder(r: Reminder) {
    try {
      await api.del(`/api/reminders/${r.id}`)
      reminders.reload()
      toast({ title: 'Reminder deleted' })
    } catch (e) {
      toast({ title: 'Could not delete reminder', description: e instanceof Error ? e.message : undefined, variant: 'destructive' })
    }
  }

  function toggleCollapse(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (loading || !data) {
    return (
      <div className="space-y-4 pb-8">
        <SkeletonCard className="h-20" />
        <SkeletonCard className="h-64" />
      </div>
    )
  }

  const dayLabel = new Date(`${selectedDay}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })

  return (
    <div className="anim-fade-up space-y-4 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">Plans</h1>
        </div>
        {/* full-width row on mobile; labels collapse to icons, four labeled
            controls + the view toggle can't fit a 390px viewport in one line */}
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <Segmented
            ariaLabel="Plan view"
            value={mode}
            onChange={(v) => setMode(v as 'outline' | 'kanban')}
            options={[
              { value: 'outline', label: <> <FaList className="h-3 w-3" aria-hidden /> Outline</> },
              { value: 'kanban', label: <> <FaTableColumns className="h-3 w-3" aria-hidden /> Kanban</> },
            ]}
          />
          <Button variant="outline" className="px-2.5" onClick={() => usePomodoro.getState().open()} aria-label="Open Pomodoro timer">
            <FaStopwatch className="h-4 w-4" /> <span className="hidden sm:inline">Pomodoro</span>
          </Button>
          <Button variant="outline" className="px-2.5" onClick={() => setTemplatesOpen(true)} aria-label="Browse plan templates">
            <FaWandMagicSparkles className="h-4 w-4" /> <span className="hidden sm:inline">Templates</span>
          </Button>
          <Button className="px-2.5" onClick={() => setAddOpen(true)} aria-label="New plan">
            <FaPlus className="h-4 w-4" /> <span className="hidden sm:inline">Plan</span>
          </Button>
        </div>
      </div>

      {/* Week navigator, ONE cohesive bar: nav row on top (chevrons + a
          centered block that names WHERE you are: relative tag + date range,
          with a "· ☀ Today" affordance when away from the current week),
          a hairline divider, then the 7-day strip. Day states are ranked:
          selected = solid filled pill (loudest), today = ring around the
          number (classic calendar "you are here"), past days dimmed, so
          today / selected / other days can never be confused. Cells also
          accept dragged tasks to reschedule them (ring lights up on hover). */}
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center gap-1 px-2 py-1.5">
          <Button variant="ghost" className="h-8 w-8 shrink-0 rounded-full p-0" onClick={() => shiftWeek(-1)} aria-label="Previous week">
            <FaChevronLeft className="h-4 w-4" />
          </Button>
          <button
            type="button"
            onClick={goToday}
            disabled={!awayFromToday}
            className={cn(
              'mx-1 flex min-w-0 flex-1 flex-col items-center rounded-lg px-2 py-0.5 leading-tight transition-colors',
              awayFromToday ? 'hover:bg-muted' : 'cursor-default',
            )}
            aria-label={awayFromToday ? 'Back to the current week and today' : 'Viewing the current week'}
          >
            <span className={cn('text-[10px] font-bold uppercase tracking-widest', awayFromToday ? 'text-primary' : 'text-muted-foreground/60')} aria-live="polite">
              {relativeWeekLabel}
            </span>
            <span className="flex items-center gap-1.5 text-xs font-semibold tabular-nums">
              {weekLabel}
              {awayFromToday && (
                <>
                  <span className="text-muted-foreground/50" aria-hidden>·</span>
                  <span className="flex items-center gap-1 text-primary">
                    <FaSun className="h-3 w-3" aria-hidden /> Today
                  </span>
                </>
              )}
            </span>
          </button>
          <Button variant="ghost" className="h-8 w-8 shrink-0 rounded-full p-0" onClick={() => shiftWeek(1)} aria-label="Next week">
            <FaChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="border-t" />
        <div className="grid grid-cols-7 gap-0.5 p-1.5 sm:gap-1 sm:p-2">
          {week.map((d) => {
            // local calendar date (NOT toISOString, that slices the UTC date)
            const iso = todayISO(d)
            const isToday = iso === todayISO()
            const isSel = iso === selectedDay
            // ISO strings compare lexicographically = chronologically
            const isPast = iso < todayISO()
            return (
              <button
                key={iso}
                onClick={() => setSelectedDay(iso)}
                onDragOver={(e) => e.preventDefault()}
                onDragEnter={() => setDragOverDay(iso)}
                onDragLeave={() => setDragOverDay((cur) => (cur === iso ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragOverDay(null)
                  const taskId = e.dataTransfer.getData('text/task-id')
                  if (taskId) {
                    // 09:00 in the USER's timezone, as a real instant, a bare
                    // `${iso}T09:00:00` is parsed as UTC by the server and
                    // landed at 14:00 for UTC+5 users.
                    const due = new Date(`${iso}T09:00:00`).toISOString()
                    api.patch(`/api/tasks/${taskId}`, { dueDate: due })
                      .then(() => { reload(); dayTasks.reload(); unassignedTasks.reload(); toast({ title: `Rescheduled to ${d.toLocaleDateString('en-US', { weekday: 'short' })}` }) })
                      .catch(() => toast({ title: 'Reschedule failed', variant: 'destructive' }))
                  }
                }}
                aria-pressed={isSel}
                aria-current={isToday ? 'date' : undefined}
                className={cn(
                  'flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-lg py-1.5 transition-colors sm:min-h-[64px]',
                  isSel ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'hover:bg-muted/60',
                  !isSel && isPast && 'opacity-45 hover:opacity-80',
                  !isSel && dragOverDay === iso && 'ring-2 ring-primary ring-inset',
                )}
              >
                {/* narrow single letter on phones, short name from sm up */}
                <span className={cn('text-[10px] font-medium uppercase tracking-wide sm:hidden', isSel ? 'text-primary-foreground/70' : 'text-muted-foreground')} aria-hidden>
                  {d.toLocaleDateString('en-US', { weekday: 'narrow' })}
                </span>
                <span className={cn('hidden text-[10px] font-medium uppercase tracking-wide sm:inline', isSel ? 'text-primary-foreground/70' : 'text-muted-foreground')}>
                  {d.toLocaleDateString('en-US', { weekday: 'short' })}
                </span>
                {/* today (when not selected) gets a ring around the number
                    reads as the calendar "you are here" mark without shouting */}
                <span
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums sm:h-8 sm:w-8 sm:text-base',
                    isToday && !isSel && 'border-2 border-primary text-primary',
                  )}
                >
                  {d.getDate()}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Day agenda (OUTLINE lens only), individual tasks due on the
          selected day, with a quick-add (+ → text + date/time, no plan
          attached). Hidden on the kanban lens: those same standalone tasks
          already sit on the board's columns, and listing them a second time
          here made the kanban tab redundant. Plans themselves are NOT
          repeated here either (they live in the outline below, exactly
          once), only standalone tasks get a day listing. ── */}
      {mode === 'outline' && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <FaClock className="h-4 w-4 text-primary" />
              Tasks for {dayLabel}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {dayTasks.loading ? (
              <div className="space-y-2">{[1, 2].map((i) => <SkeletonCard key={i} className="h-10" />)}</div>
            ) : (dayTasks.data?.tasks.filter((t) => !t.planId).length ?? 0) === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No tasks for this day.
              </p>
            ) : (
              dayTasks.data!.tasks.filter((t) => !t.planId).map((t) => (
                <TaskRow key={t.id} task={t} onToggle={toggleTask} onSnooze={snoozeTask} onEdit={openEdit} draggable />
              ))
            )}
            {/* Undated standalone tasks (e.g. quick-capture without a day)
                visible on today's agenda so they can't silently vanish; drag
                one onto a day above to schedule it. */}
            {selectedDay === todayISO() && (unassignedTasks.data?.tasks.filter((t) => !t.dueDate && t.status !== 'done').length ?? 0) > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Unscheduled, no date yet</p>
                {unassignedTasks.data!.tasks.filter((t) => !t.dueDate && t.status !== 'done').map((t) => (
                  <TaskRow key={t.id} task={t} onToggle={toggleTask} onSnooze={snoozeTask} onEdit={openEdit} draggable />
                ))}
              </div>
            )}
            <DayQuickAdd selectedDay={selectedDay} onAdd={addDayTask} />
          </CardContent>
        </Card>
      )}

      {/* ── Reminders, day-anchored nudges with optional repeats. Shown ONLY
          on the days they cover (one day, or several via "show for N days").
          Replaces the old inbox card. ── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <FaBell className="h-4 w-4 text-primary" />
            <span className="whitespace-nowrap">Reminders</span>
            <span className="ml-1 text-xs font-normal text-muted-foreground">· appear only on the days they&apos;re for</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {reminders.loading ? (
            <div className="space-y-2">{[1, 2].map((i) => <SkeletonCard key={i} className="h-10" />)}</div>
          ) : activeReminders.length === 0 ? (
            <p className="py-3 text-center text-sm text-muted-foreground">
              No reminders on this day. Add one below, e.g. pay rent on the 1st of every month.
            </p>
          ) : (
            activeReminders.map((r) => (
              <ReminderRow key={r.id} reminder={r} onDone={completeReminder} onDelete={deleteReminder} onEdit={setEditingReminder} />
            ))
          )}
          <ReminderQuickAdd selectedDay={selectedDay} onSaved={reminders.reload} />
        </CardContent>
      </Card>

      {/* ── Outline mode (management view of every plan) ── */}
      {mode === 'outline' ? (
        <div className="space-y-2">
          {data.plans.length === 0 ? (
            <EmptyState
              icon={<FaCalendarDays className="h-5 w-5" />}
              title="Build your first plan"
              description="Create a yearly or monthly plan, nest weeks and days under it, then attach tasks. Or start from a template."
              action={{ label: 'Browse templates', onClick: () => setTemplatesOpen(true) }}
            />
          ) : (
            data.plans.map((p) => (
              <PlanNodeRow
                key={p.id}
                node={p}
                depth={0}
                collapsed={collapsed}
                toggleCollapse={toggleCollapse}
                onToggleTask={toggleTask}
                onSnoozeTask={snoozeTask}
                onAddTask={addTaskToPlan}
                onEditTask={openEdit}
                onReload={reload}
                allPlans={allPlansFlat}
                onEditPlan={setEditPlan}
                onSetGoal={setGoalFor}
                onSaveTemplate={setTemplateFor}
              />
            ))
          )}
        </div>
      ) : null}

      {/* ── Kanban mode, plan tasks AND individual (no-plan) tasks. ── */}
      {mode === 'kanban' && (
        <KanbanBoard
          plans={data.plans}
          individual={unassignedTasks.data?.tasks.filter((t) => !t.planId) ?? []}
          cutoffMs={kanbanCutoff}
          day={selectedDay}
          onToggle={toggleTask}
          onEditTask={openEdit}
          onReload={reloadAll}
        />
      )}

      <EditTaskDialog open={editOpen} task={editingTask} plans={allPlansFlat} onClose={() => { setEditOpen(false); setEditingTask(null) }} onSaved={reloadAll} />
      <PlanDialog open={addOpen} onOpenChange={setAddOpen} plan={null} allPlans={allPlansFlat} onSaved={reload} />
      <PlanDialog open={!!editPlan} onOpenChange={(v) => { if (!v) setEditPlan(null) }} plan={editPlan} allPlans={allPlansFlat} onSaved={() => { setEditPlan(null); reload() }} />
      <TemplatesDialog open={templatesOpen} onOpenChange={setTemplatesOpen} onApplied={() => { reload(); toast({ title: 'Template applied', description: 'Plans & tasks created.' }) }} />
      <SaveTemplateDialog node={templateFor} onClose={() => setTemplateFor(null)} onSaved={() => { setTemplateFor(null); toast({ title: 'Saved to your templates', description: 'Open Templates to apply it to any future plan.' }) }} />
      <GoalSelectDialog node={goalFor} onClose={() => setGoalFor(null)} onSaved={() => { setGoalFor(null); reload() }} />
      <ReminderEditDialog reminder={editingReminder} onClose={() => setEditingReminder(null)} onSaved={reminders.reload} />
    </div>
  )
}

// ─── Plan title with one-click done toggle + inline rename ──────────
function PlanTitleToggle({ node, onReload }: { node: PlanNode; onReload: () => void }) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(node.title)
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  async function toggleDone() {
    try {
      await api.patch(`/api/plans/${node.id}`, { done: !node.done })
      onReload()
    } catch {
      toast({ title: 'Could not update plan', variant: 'destructive' })
    }
  }

  async function save() {
    const t = title.trim()
    if (!t || t === node.title) return setEditing(false)
    setBusy(true)
    try {
      await api.patch(`/api/plans/${node.id}`, { title: t })
      setEditing(false)
      onReload()
    } catch {
      toast({ title: 'Could not rename plan', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  if (editing) {
    return (
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
          if (e.key === 'Escape') {
            setTitle(node.title)
            setEditing(false)
          }
        }}
        onBlur={save}
        disabled={busy}
        className="h-7 max-w-[240px] text-sm font-semibold"
        autoFocus
        aria-label="Plan title"
      />
    )
  }

  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <button
        onClick={toggleDone}
        className={cn(
          'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors',
          node.done ? 'border-success bg-success text-white' : 'border-input text-transparent hover:border-success'
        )}
        aria-label={node.done ? `Mark "${node.title}" as not done` : `Mark "${node.title}" as done`}
      >
        <FaCheck className="h-3 w-3" />
      </button>
      <span className={cn('truncate text-sm font-semibold', node.done && 'text-muted-foreground line-through')} title={node.title}>
        {node.title}
      </span>
    </span>
  )
}

// menu: edit details / destination goal / save as template / delete
function PlanRowMenu({ node, onReload, onSetGoal, onEditPlan, onSaveTemplate }: { node: PlanNode; onReload: () => void; onSetGoal: (node: PlanNode) => void; onEditPlan: (node: PlanNode) => void; onSaveTemplate: (node: PlanNode) => void }) {
  const { toast } = useToast()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground opacity-60 transition-opacity hover:bg-muted hover:opacity-100"
            aria-label={`Actions for ${node.title}`}
          >
            <FaEllipsis className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={() => onEditPlan(node)}>
            <FaPencil className="mr-2 h-3.5 w-3.5" /> Edit details…
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onSetGoal(node)}>
            <FaBullseye className="mr-2 h-3.5 w-3.5" /> Destination goal…
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onSaveTemplate(node)}>
            <FaClone className="mr-2 h-3.5 w-3.5" /> Save as template…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            // opens the confirm dialog (rendered outside the menu, which must
            // close first), deleting a plan cascade-kills its sub-plans & tasks
            onSelect={(e) => {
              e.preventDefault()
              setConfirmDelete(true)
            }}
            className="text-danger focus:text-danger"
          >
            <FaTrashCan className="mr-2 h-3.5 w-3.5" /> Delete plan…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{node.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes this plan, its sub-plans and all their tasks. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex justify-end gap-2">
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await api.del(`/api/plans/${node.id}`)
                  toast({ title: 'Plan deleted' })
                  onReload()
                } catch (e) {
                  toast({ title: 'Could not delete the plan', description: e instanceof Error ? e.message : undefined, variant: 'destructive' })
                } finally {
                  setBusy(false)
                  setConfirmDelete(false)
                }
              }}
            >
              {busy ? <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" /> : <FaTrashCan className="mr-1.5 h-4 w-4" />}
              Delete plan
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

// ─── Recursive plan node row ───────────────────────────────────────
function PlanNodeRow({
  node, depth, collapsed, toggleCollapse, onToggleTask, onSnoozeTask, onAddTask, onEditTask, onReload, allPlans, onEditPlan, onSetGoal, onSaveTemplate,
}: {
  node: PlanNode
  depth: number
  collapsed: Set<string>
  toggleCollapse: (id: string) => void
  onToggleTask: (t: Task) => void
  onSnoozeTask: (t: Task) => void
  onAddTask: (planId: string | null, title: string, dueISO?: string) => void
  onEditTask: (t: Task) => void
  onReload: () => void
  allPlans: { id: string; title: string; timeframe: string }[]
  onEditPlan: (node: PlanNode) => void
  onSetGoal: (node: PlanNode) => void
  onSaveTemplate: (node: PlanNode) => void
}) {
  const [adding, setAdding] = useState(false)
  const [newTask, setNewTask] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [dueTime, setDueTime] = useState('')
  const [sending, setSending] = useState(false)
  const { toast } = useToast()
  const setView = useUI((s) => s.setView)
  const hasChildren = (node.children?.length ?? 0) > 0
  const isCollapsed = collapsed.has(node.id)
  const tasks = node.tasks ?? []
  const doneCount = tasks.filter((t) => t.status === 'done').length
  // a node is collapsible when it has ANY hidden-able content, sub-plans
  // OR tasks (a tasks-only plan used to be stuck expanded, which made long
  // task lists impossible to tuck away)
  const canCollapse = hasChildren || tasks.length > 0

  const TF_ICON: Record<string, React.ReactNode> = {
    year: <FaBullseye className="h-3.5 w-3.5 text-primary" />,
    quarter: <FaArrowTrendUp className="h-3.5 w-3.5 text-[var(--chart-3)]" />,
    month: <FaCalendarDays className="h-3.5 w-3.5 text-[var(--chart-4)]" />,
    week: <FaCalendarWeek className="h-3.5 w-3.5 text-[var(--chart-5)]" />,
    day: <FaSun className="h-3.5 w-3.5 text-warning" />,
  }

  function closeForm() {
    setAdding(false)
    setNewTask('')
    setDueDate('')
    setDueTime('')
  }

  async function submitTask() {
    const t = newTask.trim()
    if (!t || sending) return
    setSending(true)
    try {
      // date + time compose into a real instant in the USER's timezone (a bare
      // string would be parsed as UTC on the server and shift the clock)
      const due = dueDate ? new Date(`${dueDate}T${dueTime || '09:00'}:00`).toISOString() : undefined
      await onAddTask(node.id, t, due)
      closeForm()
    } finally {
      setSending(false)
    }
  }

  return (
    <div style={{ marginLeft: depth > 0 ? 16 : 0 }}>
      <div className={cn('rounded-xl border bg-card transition-shadow hover:shadow-soft', depth === 0 && 'shadow-soft')}>
        <div className="flex items-center gap-2 px-3 py-2.5">
          {canCollapse ? (
            <button onClick={() => toggleCollapse(node.id)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted" aria-label={isCollapsed ? `Show ${tasks.length} task${tasks.length === 1 ? '' : 's'}${hasChildren ? ' and sub-plans' : ''}` : 'Hide tasks and sub-plans'}>
              {isCollapsed ? <FaChevronRight className="h-4 w-4" /> : <FaChevronDown className="h-4 w-4" />}
            </button>
          ) : (
            <span className="flex w-6 shrink-0 justify-center text-muted-foreground">{TF_ICON[node.timeframe] ?? <FaCalendarDays className="h-3.5 w-3.5" />}</span>
          )}
          <PlanTitleToggle node={node} onReload={onReload} />
          <PlanSpanChip node={node} />
          {node.goal && (
            <button
              onClick={() => setView('goals')}
              className="hidden shrink-0 items-center gap-1 rounded-full bg-sidebar-accent px-2 py-0.5 text-[10px] font-medium text-sidebar-accent-foreground transition-opacity hover:opacity-80 sm:inline-flex"
              title={`Destination goal: ${node.goal.title}, open Goals`}
            >
              <FaBullseye className="h-3 w-3" />
              <span className="max-w-[140px] truncate">{node.goal.title}</span>
            </button>
          )}
          <span className="ml-auto shrink-0 text-[10px] tabular-nums text-muted-foreground">
            {isCollapsed && canCollapse
              ? `${[tasks.length ? `${tasks.length} task${tasks.length === 1 ? '' : 's'}` : '', hasChildren ? `${(node.children as PlanNode[]).length} sub-plan${(node.children as PlanNode[]).length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')} hidden`
              : `${doneCount}/${tasks.length} tasks${hasChildren ? ` · ${(node.children as PlanNode[]).length} sub` : ''}`}
          </span>
          <PlanRowMenu node={node} onReload={onReload} onSetGoal={onSetGoal} onEditPlan={onEditPlan} onSaveTemplate={onSaveTemplate} />
          <button
            onClick={() => (adding ? closeForm() : setAdding(true))}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-primary hover:bg-muted"
            aria-label={adding ? 'Cancel adding a task' : 'Add task to plan'}
            title={adding ? 'Cancel' : 'Add task'}
          >
            {adding ? <FaXmark className="h-4 w-4" /> : <FaPlus className="h-4 w-4" />}
          </button>
        </div>

        {adding && (
          <div className="space-y-2 px-3 pb-3">
            <div className="flex gap-2">
              <Input
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitTask()
                  if (e.key === 'Escape') closeForm()
                }}
                placeholder="Add a task to this plan…"
                className="h-9"
                autoFocus
              />
              <Button size="sm" className="h-9" onClick={submitTask} disabled={sending}>
                {sending ? <FaSpinner className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                Add
              </Button>
              <Button size="sm" variant="ghost" className="h-9" onClick={closeForm}>
                Cancel
              </Button>
            </div>
            <DueFields dueDate={dueDate} dueTime={dueTime} onDate={setDueDate} onTime={setDueTime} hint="Optional, when this task is due" />
          </div>
        )}

        <AnimatePresence initial={false}>
          {!isCollapsed && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <div className="space-y-1 px-3 pb-3">
                {tasks.map((t) => (
                  <TaskRow key={t.id} task={t} onToggle={onToggleTask} onSnooze={onSnoozeTask} onEdit={onEditTask} draggable />
                ))}
                {hasChildren && (node.children as PlanNode[]).map((child) => (
                  <PlanNodeRow
                    key={child.id}
                    node={child}
                    depth={depth + 1}
                    collapsed={collapsed}
                    toggleCollapse={toggleCollapse}
                    onToggleTask={onToggleTask}
                    onSnoozeTask={onSnoozeTask}
                    onAddTask={onAddTask}
                    onEditTask={onEditTask}
                    onReload={onReload}
                    allPlans={allPlans}
                    onEditPlan={onEditPlan}
                    onSetGoal={onSetGoal}
                    onSaveTemplate={onSaveTemplate}
                  />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

// start → end chip; red when the deadline passed while the plan is open.
// Spans are derived from the timeframe when no end date is set.
function PlanSpanChip({ node }: { node: PlanNode }) {
  const span = planSpan(node)
  const label = formatSpan(node)
  if (!span) {
    return (
      <span className="hidden shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground sm:inline-flex" title="No start date set, edit the plan to place it on the calendar">
        no date
      </span>
    )
  }
  const overdue = !node.done && span.end.getTime() < Date.now()
  return (
    <span
      className={cn(
        'hidden shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium sm:inline-flex',
        overdue ? 'bg-danger/10 text-danger' : 'bg-muted text-muted-foreground'
      )}
      title={overdue ? 'Deadline passed' : 'Plan span'}
    >
      <FaClock className="h-3 w-3" />
      {label}
    </span>
  )
}

// shared optional due date + time fields for inline task adds.
// The time is the DUE (deadline) time, when the task should be done BY
// picked on a clock dial instead of the native spinny time input.
function DueFields({ dueDate, dueTime, onDate, onTime, hint }: { dueDate: string; dueTime: string; onDate: (v: string) => void; onTime: (v: string) => void; hint?: string }) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <Input
          type="date"
          value={dueDate}
          onChange={(e) => onDate(e.target.value)}
          className="h-8 text-xs"
          aria-label="Due date (optional)"
        />
        <TimePicker
          value={dueTime}
          onChange={onTime}
          disabled={!dueDate}
          className="h-8 text-xs"
          ariaLabel="Due time (optional)"
          placeholder="due time"
        />
      </div>
      <p className="mt-0.5 text-[10px] text-muted-foreground">{hint ?? 'Optional, the time this task is DUE (its deadline), not a start time'}</p>
    </div>
  )
}

// ─── Task row: checkbox + title; tap the row for the full detail popup.
// On phones the three action icons (pomodoro / edit / snooze) are hidden —
// they ate the row width and truncated long titles to a few words — and
// every action lives in the popup instead, one tap deeper but never more
// than one tap. Desktop keeps the hover-revealed icons next to the popup.
function TaskRow({ task, onToggle, onSnooze, onEdit, draggable }: { task: Task; onToggle: (t: Task) => void; onSnooze: (t: Task) => void; onEdit: (t: Task) => void; draggable?: boolean }) {
  const setFocusTask = useUI((s) => s.setFocusTask)
  const [detail, setDetail] = useState(false)
  return (
    <div
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/task-id', task.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onClick={() => setDetail(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          setDetail(true)
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={`Task details: ${task.title}`}
      className={cn(
        'group flex cursor-pointer items-center gap-2.5 rounded-lg border bg-background px-3 py-2 text-left transition-all hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-primary active:bg-muted/60',
        task.status === 'done' && 'opacity-55'
      )}
    >
      <span onClick={(e) => e.stopPropagation()} className="flex shrink-0 items-center">
        <Checkbox checked={task.status === 'done'} onCheckedChange={() => onToggle(task)} aria-label={`Toggle ${task.title}`} />
      </span>
      <PriorityDot priority={task.priority} />
      <span className={cn('min-w-0 flex-1 truncate text-sm', task.status === 'done' && 'line-through')}>{task.title}</span>
      {task.goal && <span className="hidden shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground lg:inline">{task.goal.title}</span>}
      {task.dueDate && (
        <span className="flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground">
          <FaClock className="h-3 w-3" />
          {new Date(task.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          {hasTimePart(task.dueDate) && (
            <span className="tabular-nums"> · {new Date(task.dueDate).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>
          )}
        </span>
      )}
      <button
        onClick={(e) => { e.stopPropagation(); setFocusTask({ id: task.id, title: task.title, goalId: task.goalId }) }}
        className="hidden h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-primary focus-visible:opacity-100 sm:flex sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
        aria-label={`Pomodoro on ${task.title}`}
        title="Start a pomodoro on this task"
      >
        <FaStopwatch className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); onEdit(task) }}
        className="hidden h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-muted focus-visible:opacity-100 sm:flex sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
        aria-label={`Edit ${task.title}`}
        title="Edit task"
      >
        <FaPencil className="h-3.5 w-3.5" />
      </button>
      <button onClick={(e) => { e.stopPropagation(); onSnooze(task) }} className="hidden h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-muted focus-visible:opacity-100 sm:flex sm:group-hover:opacity-100 sm:focus-visible:opacity-100" aria-label="Snooze to tomorrow" title="Snooze to tomorrow">
        <FaClock className="h-3.5 w-3.5" />
      </button>
      <TaskDetailPopup
        open={detail}
        onOpenChange={setDetail}
        task={task}
        onToggle={onToggle}
        onSnooze={onSnooze}
        onEdit={onEdit}
      />
    </div>
  )
}

// ─── Task detail popup: bottom sheet on phones, centered dialog on desktop.
// Purely presentational — every action reuses the handlers the row already
// had (toggle / snooze / edit / focus), so no new API surface. Shows what
// the one-line row cannot: full title, status, priority, due date+time,
// estimate, focus minutes logged, plan, goal, created / completed dates.
function TaskDetailPopup({ open, onOpenChange, task, onToggle, onSnooze, onEdit }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  task: Task
  onToggle: (t: Task) => void
  onSnooze: (t: Task) => void
  onEdit: (t: Task) => void
}) {
  const setFocusTask = useUI((s) => s.setFocusTask)
  const isMobile = useMediaQuery('(max-width: 639px)')
  const done = task.status === 'done'

  const statusChip =
    done ? <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-600">Done</span> :
    task.status === 'doing' ? <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">Doing</span> :
    <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">To do</span>
  const priorityLabel = task.priority === 'high' ? 'High' : task.priority === 'med' ? 'Medium' : 'Low'
  const dueLabel = task.dueDate
    ? new Date(task.dueDate).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) +
      (hasTimePart(task.dueDate) ? ` · ${new Date(task.dueDate).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : '')
    : 'No date set'

  const meta = (
    <div className="space-y-2.5">
      <MetaRow label="Status">{statusChip}</MetaRow>
      <MetaRow label="Priority"><span className="inline-flex items-center gap-1.5"><PriorityDot priority={task.priority} />{priorityLabel}</span></MetaRow>
      <MetaRow label="Due">{dueLabel}</MetaRow>
      <MetaRow label="Estimate">{task.estimate > 0 ? `~${task.estimate} min` : 'Not set'}</MetaRow>
      {task.focusMinutes > 0 && <MetaRow label="Focus logged">{task.focusMinutes} min</MetaRow>}
      {task.plan?.title && <MetaRow label="Plan">{task.plan.title}</MetaRow>}
      {task.goal?.title && <MetaRow label="Goal">{task.goal.title}</MetaRow>}
      <MetaRow label="Created">{new Date(task.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</MetaRow>
      {task.completedAt && <MetaRow label="Completed">{new Date(task.completedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</MetaRow>}
    </div>
  )

  const actions = (
    <div className="grid grid-cols-2 gap-2">
      <Button
        variant={done ? 'outline' : 'default'}
        onClick={() => { onOpenChange(false); onToggle(task) }}
        className="col-span-2"
      >
        {done ? <><FaCheck className="mr-1.5 h-3.5 w-3.5" /> Reopen task</> : <><FaCheck className="mr-1.5 h-3.5 w-3.5" /> Mark as done</>}
      </Button>
      <Button variant="outline" onClick={() => { onOpenChange(false); setFocusTask({ id: task.id, title: task.title, goalId: task.goalId }) }}>
        <FaStopwatch className="mr-1.5 h-3.5 w-3.5" /> Focus
      </Button>
      <Button variant="outline" onClick={() => { onOpenChange(false); onEdit(task) }}>
        <FaPencil className="mr-1.5 h-3.5 w-3.5" /> Edit
      </Button>
      <Button variant="outline" onClick={() => { onOpenChange(false); onSnooze(task) }} className="col-span-2" disabled={done || !task.dueDate} title={done ? 'Completed tasks cannot be snoozed' : task.dueDate ? 'Push the due date to tomorrow' : 'Only dated tasks can be snoozed'}>
        <FaClock className="mr-1.5 h-3.5 w-3.5" /> Snooze to tomorrow
      </Button>
    </div>
  )

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent>
          <DrawerHeader className="pb-2">
            <DrawerTitle className={cn('flex items-start justify-center gap-2 text-left text-base leading-snug', done && 'line-through opacity-70')}>
              <PriorityDot priority={task.priority} />
              <span className="break-words">{task.title}</span>
            </DrawerTitle>
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2">{meta}</div>
          <DrawerFooter className="pt-2">{actions}</DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className={cn('flex items-start gap-2 pr-6 leading-snug', done && 'line-through opacity-70')}>
            <PriorityDot priority={task.priority} />
            <span className="break-words">{task.title}</span>
          </DialogTitle>
          <DialogDescription>Full details of this task.</DialogDescription>
        </DialogHeader>
        {meta}
        <div className="mt-4">{actions}</div>
      </DialogContent>
    </Dialog>
  )
}

function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right text-sm text-foreground">{children}</span>
    </div>
  )
}

// ─── Day agenda quick-add: "+" opens a text + date/time form for a
// standalone task (no plan); the date is preset to the selected day and the
// whole thing is dismissible, Add, Cancel or Escape all leave cleanly. ───
function DayQuickAdd({ selectedDay, onAdd }: { selectedDay: string; onAdd: (title: string, dueISO?: string) => void }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState(selectedDay)
  const [dueTime, setDueTime] = useState('')

  function openForm() {
    setDueDate(selectedDay)
    setDueTime('')
    setTitle('')
    setOpen(true)
  }

  function close() {
    setOpen(false)
    setTitle('')
    setDueDate(selectedDay)
    setDueTime('')
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const v = title.trim()
    if (!v) return
    // date + time compose into a real instant in the USER's timezone
    const due = dueDate ? new Date(`${dueDate}T${dueTime || '09:00'}:00`).toISOString() : undefined
    onAdd(v, due)
    close()
  }

  if (!open) {
    return (
      <button
        onClick={openForm}
        className="flex w-full items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
        aria-label="Add a task for this day"
      >
        <FaPlus className="h-3.5 w-3.5" /> Add a task for this day
      </button>
    )
  }

  return (
    <form className="space-y-2 rounded-lg border bg-muted/20 p-2.5" onSubmit={submit}>
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit(e as unknown as FormEvent)
          if (e.key === 'Escape') { e.preventDefault(); close() }
        }}
        placeholder="What needs doing?"
        aria-label="New task title"
        className="h-9"
        autoFocus
      />
      <DueFields dueDate={dueDate} dueTime={dueTime} onDate={setDueDate} onTime={setDueTime} hint={`Date is preset to the selected day, the time is when it's DUE (deadline)`} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" className="h-8" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" size="sm" className="h-8" disabled={!title.trim()}>
          Add
        </Button>
      </div>
    </form>
  )
}

// ─── Reminder row: complete (current occurrence), edit, confirm-delete ──
function ReminderRow({ reminder, onDone, onDelete, onEdit }: { reminder: Reminder; onDone: (r: Reminder) => void; onDelete: (r: Reminder) => void; onEdit: (r: Reminder) => void }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <div className="group flex items-center gap-2.5 rounded-lg border bg-background px-3 py-2 transition-all hover:bg-muted/40">
      <Checkbox checked={false} onCheckedChange={() => onDone(reminder)} aria-label={`Done with ${reminder.title}`} />
      <FaBell className="h-3.5 w-3.5 shrink-0 text-warning" />
      <span className="min-w-0 flex-1 truncate text-sm">{reminder.title}</span>
      <span className="hidden shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground sm:inline">
        {recurrenceLabel(reminder.recurrence, reminder.startDate)}
      </span>
      {reminder.showDays > 1 && reminder.recurrence !== 'daily' && (
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground" title="Days this reminder stays visible">
          shows {reminder.showDays}d
        </span>
      )}
      <button
        onClick={() => onEdit(reminder)}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground opacity-100 transition-opacity hover:bg-muted focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
        aria-label={`Edit ${reminder.title}`}
        title="Edit reminder"
      >
        <FaPencil className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={() => setConfirming(true)}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground opacity-100 transition-colors hover:bg-muted hover:text-danger sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
        aria-label={`Delete ${reminder.title}`}
        title="Delete reminder"
      >
        <FaTrashCan className="h-3.5 w-3.5" />
      </button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{reminder.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the reminder and all its future occurrences. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              onClick={() => onDelete(reminder)}
            >
              <FaTrashCan className="mr-1.5 h-4 w-4" /> Delete reminder
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ─── Reminder quick-add: title + first day + cadence + how many days it
// shows, fully dismissible like the task quick-adds. ─────────────────
function ReminderQuickAdd({ selectedDay, onSaved }: { selectedDay: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(selectedDay)
  const [recurrence, setRecurrence] = useState('once')
  const [showDays, setShowDays] = useState(1)
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  function openForm() {
    setDate(selectedDay)
    setRecurrence('once')
    setShowDays(1)
    setTitle('')
    setOpen(true)
  }

  function close() {
    setOpen(false)
    setTitle('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const v = title.trim()
    if (!v || busy) return
    setBusy(true)
    try {
      await api.post('/api/reminders', { title: v, startDate: date || selectedDay, recurrence, showDays })
      toast({ title: 'Reminder added' })
      onSaved()
      close()
    } catch (err) {
      toast({ title: 'Could not add reminder', description: err instanceof Error ? err.message : undefined, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button
        onClick={openForm}
        className="flex w-full items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
        aria-label="Add a reminder"
      >
        <FaBell className="h-3.5 w-3.5" /> Add a reminder
      </button>
    )
  }

  return (
    <form className="space-y-2 rounded-lg border bg-muted/20 p-2.5" onSubmit={submit}>
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); close() } }}
        placeholder="e.g. Pay tuition installment"
        aria-label="Reminder title"
        className="h-9"
        autoFocus
      />
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] text-muted-foreground">First day</label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-8 text-xs" aria-label="First day" />
        </div>
        <div>
          <label className="text-[10px] text-muted-foreground">Repeats</label>
          <Select value={recurrence} onValueChange={setRecurrence}>
            <SelectTrigger className="mt-0.5 h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="once">Once</SelectItem>
              <SelectItem value="daily">Every day</SelectItem>
              <SelectItem value="weekly">Every week</SelectItem>
              <SelectItem value="monthly">Every month</SelectItem>
              <SelectItem value="yearly">Every year</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {recurrence !== 'daily' && (
        <div>
          <label className="text-[10px] text-muted-foreground">Show for N day(s)</label>
          <Input
            type="number"
            min={1}
            max={30}
            value={showDays}
            onChange={(e) => setShowDays(Math.max(1, Math.min(30, Number.parseInt(e.target.value || '1', 10) || 1)))}
            className="h-8 w-24 text-xs"
            aria-label="Days to show"
          />
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" className="h-8" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" size="sm" className="h-8" disabled={busy || !title.trim()}>
          {busy && <FaSpinner className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Add
        </Button>
      </div>
    </form>
  )
}

// ─── Reminder edit dialog, title, first day, cadence, show-days ────
function ReminderEditDialog({ reminder, onClose, onSaved }: { reminder: Reminder | null; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [recurrence, setRecurrence] = useState('once')
  const [showDays, setShowDays] = useState(1)
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  useEffect(() => {
    if (!reminder) return
    setTitle(reminder.title)
    setDate(planDateInput(reminder.startDate))
    setRecurrence(reminder.recurrence)
    setShowDays(reminder.showDays)
  }, [reminder])

  async function save() {
    if (!reminder || !title.trim() || busy) return
    setBusy(true)
    try {
      await api.patch(`/api/reminders/${reminder.id}`, {
        title: title.trim(),
        startDate: date || undefined,
        recurrence,
        showDays,
      })
      toast({ title: 'Reminder updated' })
      onSaved()
      onClose()
    } catch (err) {
      toast({ title: 'Could not update reminder', description: err instanceof Error ? err.message : undefined, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!reminder} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FaBell className="h-4 w-4 text-primary" /> Edit reminder</DialogTitle>
          <DialogDescription>
            Shows on its first day, then on the cadence you pick, for as many days as you set.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Reminder title" placeholder="Reminder title" />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted-foreground">First day</label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1" aria-label="First day" />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Repeats</label>
              <Select value={recurrence} onValueChange={setRecurrence}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="once">Once</SelectItem>
                  <SelectItem value="daily">Every day</SelectItem>
                  <SelectItem value="weekly">Every week</SelectItem>
                  <SelectItem value="monthly">Every month</SelectItem>
                  <SelectItem value="yearly">Every year</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {recurrence !== 'daily' && (
            <div>
              <label className="text-xs text-muted-foreground">Show for N day(s)</label>
              <Input
                type="number"
                min={1}
                max={30}
                value={showDays}
                onChange={(e) => setShowDays(Math.max(1, Math.min(30, Number.parseInt(e.target.value || '1', 10) || 1)))}
                className="mt-1 w-28"
                aria-label="Days to show"
              />
              <p className="mt-1 text-[10px] text-muted-foreground">Consecutive days each occurrence stays visible, e.g. 3 makes a monthly reminder show on the 1st, 2nd and 3rd.</p>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy || !title.trim()}>
            {busy && <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" />} Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── Edit task dialog, full editing from inbox, day, plan or kanban ──
function EditTaskDialog({ open, task, plans, onClose, onSaved }: {
  open: boolean
  task: Task | null
  plans: { id: string; title: string; timeframe: string }[]
  onClose: () => void
  onSaved: () => void
}) {
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState('med')
  const [status, setStatus] = useState('todo')
  const [dueDate, setDueDate] = useState('')
  const [dueTime, setDueTime] = useState('')
  const [estimate, setEstimate] = useState(30)
  const [planId, setPlanId] = useState('none')
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  // prefill from the task each time the dialog opens
  useEffect(() => {
    if (!open || !task) return
    setTitle(task.title)
    setPriority(task.priority)
    setStatus(task.status)
    setEstimate(task.estimate)
    setPlanId(task.planId ?? 'none')
    if (task.dueDate) {
      const d = new Date(task.dueDate)
      setDueDate(todayISO(d))
      setDueTime(hasTimePart(task.dueDate) ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '')
    } else {
      setDueDate('')
      setDueTime('')
    }
  }, [open, task])

  async function save() {
    if (!task || !title.trim()) return
    setBusy(true)
    try {
      await api.patch(`/api/tasks/${task.id}`, {
        title: title.trim(),
        priority,
        status,
        estimate,
        // date + time compose in the USER's timezone (same rule as capture)
        dueDate: dueDate ? new Date(`${dueDate}T${dueTime || '09:00'}:00`).toISOString() : null,
        planId: planId === 'none' ? null : planId,
      })
      toast({ title: 'Task updated' })
      onSaved()
      onClose()
    } catch {
      toast({ title: 'Could not update task', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!task) return
    setBusy(true)
    try {
      await api.del(`/api/tasks/${task.id}`)
      toast({ title: 'Task deleted' })
      onSaved()
      onClose()
    } catch {
      toast({ title: 'Could not delete task', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit task</DialogTitle>
          <DialogDescription>Change the details, set a due date and time, move it to another plan, or delete it.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Task title" placeholder="Task title" />
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="text-xs text-muted-foreground">Priority</label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger className="mt-1 w-full min-w-0"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="med">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0">
              <label className="text-xs text-muted-foreground">Status</label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="mt-1 w-full min-w-0"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todo">To do</SelectItem>
                  <SelectItem value="doing">In progress</SelectItem>
                  <SelectItem value="done">Done</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <label className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Due date &amp; time</span>
              {dueDate && (
                <button type="button" onClick={() => { setDueDate(''); setDueTime('') }} className="text-[10px] font-medium text-primary hover:underline">
                  Clear
                </button>
              )}
            </label>
            <div className="mt-1 flex gap-2">
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="flex-1" aria-label="Due date" />
              <TimePicker
                value={dueTime}
                onChange={setDueTime}
                disabled={!dueDate}
                className="flex-1 h-9"
                ariaLabel="Due time (deadline)"
                placeholder="due time"
              />
            </div>
            <p className="mt-1 text-[10px] text-muted-foreground">The time is when the task is DUE, its deadline, not a start time.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="text-xs text-muted-foreground">Estimate (minutes)</label>
              <Input
                type="number"
                min={5}
                step={5}
                value={estimate}
                onChange={(e) => setEstimate(Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0))}
                className="mt-1"
                aria-label="Estimate in minutes"
              />
            </div>
            <div className="min-w-0">
              <label className="text-xs text-muted-foreground">Plan</label>
              <Select value={planId} onValueChange={setPlanId}>
                <SelectTrigger className="mt-1 w-full min-w-0"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No plan (standalone)</SelectItem>
                  {plans.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" className="text-danger hover:bg-danger/10 hover:text-danger" disabled={busy} aria-label="Delete task">
                <FaTrashCan className="mr-1.5 h-3.5 w-3.5" /> Delete
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete “{title}”?</AlertDialogTitle>
                <AlertDialogDescription>
                  The task is removed from this day. This cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-danger text-white hover:bg-danger/90"
                  disabled={busy}
                  onClick={() => remove()}
                >
                  {busy ? <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" /> : <FaTrashCan className="mr-1.5 h-4 w-4" />}
                  Delete task
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={busy || !title.trim()}>
              {busy && <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" />} Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── Kanban board (todo / doing / done) ────────────────────────────
function KanbanBoard({ plans, individual, cutoffMs, day, onToggle, onEditTask, onReload }: { plans: PlanNode[]; individual: Task[]; cutoffMs: number; day: string; onToggle: (t: Task) => void; onEditTask: (t: Task) => void; onReload: () => void }) {
  const { toast } = useToast()
  const columns: { key: string; label: string }[] = [
    { key: 'todo', label: 'To do' },
    { key: 'doing', label: 'In progress' },
    { key: 'done', label: 'Done' },
  ]
  // plan-tree tasks carry their plan's name; individual (planId=null) tasks
  //, quick capture, day-agenda adds, have none. Both belong on the board:
  // status lives on the task, not on the plan it may or may not have.
  // The board is a strict DAY lens: open tasks show only when scheduled
  // INSIDE the selected day (future-dated ones used to leak in via a
  // one-sided `>= cutoff` check); unscheduled tasks are always current;
  // done tasks show only if completed within the day. Earlier/later days
  // stay in the outline view, which remains the complete archive.
  const DAY_MS = 86_400_000
  const kanbanVisible = (t: Task) => {
    const dueMs = t.dueDate ? new Date(t.dueDate).getTime() : null
    if (t.status === 'done') {
      // done tasks without a completion timestamp (legacy rows) are treated
      // as stale, the outline keeps the full archive
      if (!t.completedAt) return false
      const doneMs = new Date(t.completedAt).getTime()
      return doneMs >= cutoffMs && doneMs < cutoffMs + DAY_MS
    }
    return dueMs === null || (dueMs >= cutoffMs && dueMs < cutoffMs + DAY_MS)
  }
  const allTasks = useMemo(() => {
    const out: { t: Task; planTitle: string | null }[] = []
    const walk = (nodes: PlanNode[]) => {
      for (const n of nodes) {
        for (const t of n.tasks ?? []) out.push({ t, planTitle: n.title })
        walk((n.children as PlanNode[]) ?? [])
      }
    }
    walk(plans)
    for (const t of individual) out.push({ t, planTitle: null })
    return out.filter(({ t }) => kanbanVisible(t))
    // kanbanVisible closes over cutoffMs
  }, [plans, individual, cutoffMs])
  const inColumn = (key: string) => allTasks.filter(({ t }) => t.status === key)

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        A strict day lens for {day}, tasks scheduled for this day, unscheduled tasks, and tasks completed on it. Use the week arrows above the strip to review other days.
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {columns.map((col) => (
        <div
          key={col.key}
          className="rounded-xl border bg-muted/30 p-2.5"
          onDragOver={(e) => e.preventDefault()}
          onDrop={async (e) => {
            e.preventDefault()
            const taskId = e.dataTransfer.getData('text/task-id')
            if (taskId) {
              try {
                await api.patch(`/api/tasks/${taskId}`, { status: col.key })
                onReload()
              } catch {
                toast({ title: 'Could not move the task', variant: 'destructive' })
              }
            }
          }}
        >
          <p className="px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {col.label} <span className="ml-1 text-[10px] font-normal">{inColumn(col.key).length}</span>
          </p>
          <div className="space-y-2">
            {inColumn(col.key).map(({ t, planTitle }) => (
              <motion.div key={t.id} layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 30 }}>
                <div
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/task-id', t.id)}
                  onClick={() => onEditTask(t)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onEditTask(t)
                    }
                  }}
                  className="cursor-pointer rounded-lg border bg-card p-3 transition-shadow focus-visible:outline-2 focus-visible:outline-primary hover:shadow-soft"
                  role="button"
                  aria-label={`Edit ${t.title}`}
                >
                  <div className="flex items-start gap-2">
                    <Checkbox
                      checked={t.status === 'done'}
                      onCheckedChange={() => onToggle(t)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Toggle ${t.title}`}
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <p className={cn('text-sm font-medium leading-snug', t.status === 'done' && 'line-through opacity-60')}>{t.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                        <PriorityDot priority={t.priority} /> ~{t.estimate}m
                        {t.dueDate && (
                          <span className="inline-flex items-center gap-1">
                            <FaClock className="h-3 w-3" />
                            {new Date(t.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                            {hasTimePart(t.dueDate) && <span className="tabular-nums">{new Date(t.dueDate).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>}
                          </span>
                        )}
                        <span className={cn('ml-auto max-w-[110px] truncate rounded-full px-1.5 py-0.5', planTitle ? 'bg-primary/10 text-primary' : 'bg-muted')}>
                          {planTitle ?? 'Individual'}
                        </span>
                      </div>
                      {/* touch fallback: HTML5 drag never fires on phones, so a
                          tap-friendly stage picker sits under the card meta */}
                      <Select
                        value={t.status}
                        onValueChange={async (v) => {
                          if (v === t.status) return
                          try {
                            await api.patch(`/api/tasks/${t.id}`, { status: v })
                            onReload()
                          } catch {
                            toast({ title: 'Could not move the task', variant: 'destructive' })
                          }
                        }}
                      >
                        <SelectTrigger
                          className="mt-2 h-7 w-full text-[11px] lg:hidden"
                          aria-label={`Stage for ${t.title}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {columns.map((c) => (
                            <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
            {inColumn(col.key).length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">Drag tasks here, or use the stage picker on a card</p>
            )}
          </div>
        </div>
      ))}
      </div>
    </div>
  )
}

// plan dates are saved from bare YYYY-MM-DD (server stores UTC midnight)
// recover the calendar day in UTC, never in the viewer's local zone
function planDateInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toISOString().slice(0, 10)
}

// ─── Plan dialog, create AND edit (title, timeframe, parent, goal,
//     start date, deadline, notes) ─────────────────────────────────────
function PlanDialog({ open, onOpenChange, plan, allPlans, onSaved }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  plan: PlanNode | null // null = create
  allPlans: { id: string; title: string; timeframe: string }[]
  onSaved: () => void
}) {
  const [title, setTitle] = useState('')
  const [timeframe, setTimeframe] = useState('day')
  const [parentId, setParentId] = useState('none')
  const [goalId, setGoalId] = useState('none')
  const [goals, setGoals] = useState<Goal[]>([])
  const [startDate, setStartDate] = useState(todayISO())
  const [endDate, setEndDate] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  const editing = !!plan

  useEffect(() => {
    if (!open) return
    api.get<{ goals: Goal[] }>('/api/goals').then((d) => setGoals(d.goals)).catch(() => setGoals([]))
    if (plan) {
      setTitle(plan.title)
      setTimeframe(plan.timeframe)
      setParentId(plan.parentId ?? 'none')
      setGoalId(plan.goalId ?? 'none')
      setStartDate(planDateInput(plan.startDate) || todayISO())
      setEndDate(planDateInput(plan.endDate))
      setNotes(plan.notes ?? '')
    } else {
      setTitle('')
      setTimeframe('day')
      setParentId('none')
      setGoalId('none')
      setStartDate(todayISO())
      setEndDate('')
      setNotes('')
    }
  }, [open, plan])

  async function submit() {
    if (!title.trim()) return
    setBusy(true)
    try {
      if (editing && plan) {
        await api.patch(`/api/plans/${plan.id}`, {
          title: title.trim(),
          timeframe,
          parentId: parentId === 'none' ? null : parentId,
          goalId: goalId === 'none' ? null : goalId,
          startDate: startDate || null,
          endDate: endDate || null,
          notes: notes.trim() || null,
        })
        toast({ title: 'Plan updated' })
      } else {
        await api.post('/api/plans', {
          title: title.trim(),
          timeframe,
          parentId: parentId === 'none' ? null : parentId,
          goalId: goalId === 'none' ? null : goalId,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          notes: notes.trim() || undefined,
        })
        toast({ title: 'Plan created' })
      }
      onOpenChange(false)
      onSaved()
    } catch {
      toast({ title: editing ? 'Could not update plan' : 'Failed to create plan', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit plan' : 'New plan'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Update the details or the deadline, the calendar visibility follows the start and end dates.'
              : 'Nest it under a parent plan and optionally aim it at a goal.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. September, interview sprint" aria-label="Plan title" autoFocus />
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="text-xs text-muted-foreground">Timeframe</label>
              <Select value={timeframe} onValueChange={setTimeframe}>
                <SelectTrigger className="mt-1 w-full min-w-0"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="year">Year</SelectItem>
                  <SelectItem value="quarter">Quarter</SelectItem>
                  <SelectItem value="month">Month</SelectItem>
                  <SelectItem value="week">Week</SelectItem>
                  <SelectItem value="day">Day</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0">
              <label className="text-xs text-muted-foreground">Under parent</label>
              <Select value={parentId} onValueChange={setParentId}>
                <SelectTrigger className="mt-1 w-full min-w-0"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None (top level)</SelectItem>
                  {allPlans.filter((p) => p.id !== plan?.id).map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="min-w-0">
            <label className="flex items-center gap-1 text-xs text-muted-foreground"><FaBullseye className="h-3 w-3" /> Destination goal (optional)</label>
            <Select value={goalId} onValueChange={setGoalId}>
              <SelectTrigger className="mt-1 w-full min-w-0"><SelectValue placeholder="No destination goal" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No destination goal</SelectItem>
                {goals.map((g) => (
                  <SelectItem key={g.id} value={g.id}>{g.title}{g.status === 'completed' ? ' ✓' : ''}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted-foreground">Start date</label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1" aria-label="Plan start date" />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Deadline (end date)</label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1" aria-label="Plan deadline (end date)" />
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Shown in the day agenda on every date the plan covers, without an end date, the timeframe decides the span.
          </p>
          <div>
            <label className="text-xs text-muted-foreground">Notes (optional)</label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 min-h-[64px]" aria-label="Plan notes" placeholder="Any details, links or context…" />
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !title.trim()}>
            {busy && <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" />} {editing ? 'Save changes' : 'Create plan'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── Templates dialog, starter templates + the user's own saved ones ──
type BuiltinTemplate = { id: string; name: string; description: string }
type UserTemplate = { id: string; name: string; description: string; planCount: number; taskCount: number }

function TemplatesDialog({ open, onOpenChange, onApplied }: { open: boolean; onOpenChange: (v: boolean) => void; onApplied: () => void }) {
  const [templates, setTemplates] = useState<BuiltinTemplate[] | null>(null)
  const [userTemplates, setUserTemplates] = useState<UserTemplate[] | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editing, setEditing] = useState<UserTemplate | null>(null)
  const [deletingTpl, setDeletingTpl] = useState<UserTemplate | null>(null)
  const { toast } = useToast()

  async function fetchAll() {
    try {
      const d = await api.get<{ templates: BuiltinTemplate[]; userTemplates: UserTemplate[] }>('/api/plans/templates')
      setTemplates(d.templates)
      setUserTemplates(d.userTemplates ?? [])
    } catch {
      setTemplates([])
      setUserTemplates([])
    }
  }

  useEffect(() => {
    if (open) void fetchAll()
  }, [open])

  async function apply(templateId: string) {
    setBusyId(templateId)
    try {
      await api.post('/api/plans/templates', { templateId })
      onApplied()
      onOpenChange(false)
    } catch {
      toast({ title: 'Could not apply template', variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  async function remove(t: UserTemplate) {
    setBusyId(t.id)
    try {
      await api.del(`/api/plans/templates?templateId=user:${t.id}`)
      setUserTemplates((prev) => (prev ?? []).filter((x) => x.id !== t.id))
      toast({ title: 'Template deleted' })
    } catch {
      toast({ title: 'Could not delete template', variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Plan templates</DialogTitle>
          <DialogDescription>
            Reusable blueprints, applying one creates a fresh copy of a plan, its sub-plans and its tasks.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
          {/* user templates */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">My templates</h3>
            {userTemplates === null ? (
              <p className="py-2 text-sm text-muted-foreground">Loading…</p>
            ) : userTemplates.length === 0 ? (
              <p className="rounded-xl border border-dashed p-3 text-xs text-muted-foreground">
                None yet, open any plan&apos;s <span className="font-medium">⋯ menu → Save as template…</span> to turn it into a reusable blueprint (nesting, tasks, priorities and estimates are kept; dates, statuses and goal links are not).
              </p>
            ) : (
              userTemplates.map((t) => (
                <div key={t.id} className="flex items-center gap-3 rounded-xl border bg-card p-3.5 transition-all hover:shadow-soft">
                  <FaClone className="h-5 w-5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{t.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {t.planCount} nested plan{t.planCount === 1 ? '' : 's'} · {t.taskCount} task{t.taskCount === 1 ? '' : 's'}
                    </span>
                  </span>
                  <Button size="sm" variant="outline" className="px-2.5" onClick={() => setEditing(t)} disabled={busyId === t.id} aria-label={`Edit template ${t.name}`}>
                    <FaPencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => apply(`user:${t.id}`)} disabled={busyId === t.id}>
                    {busyId === `user:${t.id}` ? <FaSpinner className="h-4 w-4 animate-spin" /> : 'Apply'}
                  </Button>
                  <button
                    onClick={() => setDeletingTpl(t)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-danger/10 hover:text-danger"
                    aria-label={`Delete template ${t.name}`}
                  >
                    {busyId === t.id ? <FaSpinner className="h-4 w-4 animate-spin" /> : <FaTrashCan className="h-4 w-4" />}
                  </button>
                </div>
              ))
            )}
          </section>

          {/* starter templates */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Starter templates</h3>
            <p className="text-[11px] text-muted-foreground">Built into Cortex, apply them as-is; only your own saved templates can be edited.</p>
            {(templates ?? []).map((t) => (
              <button
                key={t.id}
                onClick={() => apply(t.id)}
                disabled={busyId !== null}
                className="flex w-full items-center gap-3 rounded-xl border bg-card p-4 text-left transition-all hover:shadow-soft"
              >
                <FaWandMagicSparkles className="h-5 w-5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{t.name}</span>
                  <span className="block text-xs text-muted-foreground">{t.description}</span>
                </span>
                {busyId === t.id && <FaSpinner className="h-4 w-4 animate-spin text-primary" />}
              </button>
            ))}
            {templates !== null && templates.length === 0 && (
              <p className="text-sm text-muted-foreground">No starter templates available.</p>
            )}
          </section>
        </div>
      </DialogContent>
      <AlertDialog open={deletingTpl !== null} onOpenChange={(v) => !v && setDeletingTpl(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deletingTpl?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The template is removed from your library. Plans already created from it keep their copies. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              onClick={() => {
                if (deletingTpl) void remove(deletingTpl)
                setDeletingTpl(null)
              }}
            >
              <FaTrashCan className="mr-1.5 h-4 w-4" /> Delete template
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <EditTemplateDialog template={editing} onClose={() => setEditing(null)} onSaved={fetchAll} />
    </Dialog>
  )
}

// ─── Edit-template dialog, rename a saved template and rework its
//     blueprint (sub-plan names, tasks: add / rename / remove). Changes
//     only the STORED blueprint, plans already applied keep their copy. ──
type TemplateTaskLite = { id: string; title: string; estimate: number; priority: string }
type TemplatePlanNode = { id: string; title: string; timeframe: string; children: TemplatePlanNode[]; tasks: TemplateTaskLite[] }
type TemplateDetail = { template: { id: string; name: string; description: string }; tree: TemplatePlanNode | null }

function EditTemplateDialog({ template, onClose, onSaved }: { template: UserTemplate | null; onClose: () => void; onSaved: () => void }) {
  const [detail, setDetail] = useState<TemplateDetail | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  const reloadDetail = useCallback(async (id: string) => {
    try {
      const d = await api.get<TemplateDetail>(`/api/plans/templates?templateId=user:${id}`)
      setDetail(d)
      setDescription(d.template.description)
    } catch {
      toast({ title: 'Could not load template', variant: 'destructive' })
    }
  }, [toast])

  useEffect(() => {
    if (template) {
      setName(template.name)
      setDescription('')
      setDetail(null)
      void reloadDetail(template.id)
    }
  }, [template, reloadDetail])

  async function saveMeta() {
    if (!template || !name.trim()) return
    setBusy(true)
    try {
      await api.patch('/api/plans/templates', { templateId: `user:${template.id}`, name: name.trim(), description })
      toast({ title: 'Template updated' })
      onSaved()
    } catch {
      toast({ title: 'Could not update template', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!template} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FaClone className="h-4 w-4 text-primary" /> Edit template</DialogTitle>
          <DialogDescription>
            Rework the stored blueprint, names, sub-plans and tasks. Plans you already applied keep their copy; the next <b>Apply</b> uses this.
          </DialogDescription>
        </DialogHeader>

        {!template ? null : (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
              <div>
                <label className="text-xs text-muted-foreground">Template name</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1" aria-label="Template name" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Description</label>
                <Input value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1" aria-label="Template description" placeholder="When is this blueprint useful?" />
              </div>
            </div>

            <div className="max-h-[40vh] space-y-1 overflow-y-auto rounded-xl border bg-muted/20 p-2 scroll-thin">
              {detail === null ? (
                <p className="py-4 text-center text-sm text-muted-foreground">Loading blueprint…</p>
              ) : detail.tree === null ? (
                <p className="py-4 text-center text-sm text-muted-foreground">This template has no blueprint left inside.</p>
              ) : (
                <TplPlanRow node={detail.tree} depth={0} isRoot onChanged={() => template && void reloadDetail(template.id)} />
              )}
            </div>
          </div>
        )}

        <div className="flex justify-between gap-2">
          <Button variant="ghost" onClick={onClose}>Done</Button>
          <Button onClick={saveMeta} disabled={busy || !name.trim() || !template}>
            {busy && <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" />} Save details
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// one blueprint plan row: rename inline, delete subtree, tasks below it
function TplPlanRow({ node, depth, isRoot, onChanged }: { node: TemplatePlanNode; depth: number; isRoot: boolean; onChanged: () => void }) {
  const { toast } = useToast()
  const [renaming, setRenaming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tplConfirming, setTplConfirming] = useState(false)

  async function saveRename(title: string) {
    const t = title.trim()
    if (!t || t === node.title) return setRenaming(false)
    setBusy(true)
    try {
      await api.patch(`/api/plans/${node.id}`, { title: t })
      setRenaming(false)
      onChanged()
    } catch {
      toast({ title: 'Could not rename', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function removePlan() {
    setBusy(true)
    try {
      await api.del(`/api/plans/${node.id}`)
      onChanged()
    } catch {
      toast({ title: 'Could not remove plan', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ marginLeft: depth > 0 ? 14 : 0 }} className={cn(depth > 0 && 'border-l pl-2')}>
      <div className="group flex items-center gap-1.5 rounded-lg px-1 py-1 hover:bg-muted/60">
        <FaList className={cn('h-3 w-3 shrink-0', isRoot ? 'text-primary' : 'text-muted-foreground')} />
        {renaming ? (
          <Input
            defaultValue={node.title}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveRename((e.target as HTMLInputElement).value)
              if (e.key === 'Escape') setRenaming(false)
            }}
            onBlur={(e) => saveRename(e.target.value)}
            disabled={busy}
            className="h-7 text-sm"
            autoFocus
            aria-label="Plan name"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{node.title}</span>
        )}
        <span className="hidden shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground group-hover:inline sm:inline">{node.timeframe}</span>
        {renaming ? (
          <button onClick={() => setRenaming(false)} className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:text-foreground" aria-label="Stop renaming"><FaXmark className="h-3 w-3" /></button>
        ) : (
          <button onClick={() => setRenaming(true)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100" aria-label={`Rename ${node.title}`}><FaPencil className="h-3 w-3" /></button>
        )}
        {!isRoot && (
          <>
            <button
              onClick={() => setTplConfirming(true)}
              disabled={busy}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-colors hover:text-danger group-hover:opacity-100 group-focus-within:opacity-100"
              aria-label={`Remove ${node.title} from template`}
              title="Remove from template"
            >
              {busy ? <FaSpinner className="h-3 w-3 animate-spin" /> : <FaTrashCan className="h-3 w-3" />}
            </button>
            <AlertDialog open={tplConfirming} onOpenChange={setTplConfirming}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Remove “{node.title}” from the template?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This deletes the node, its sub-plans and their tasks from the stored blueprint. Plans already applied keep their copies. This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-danger text-white hover:bg-danger/90"
                    disabled={busy}
                    onClick={() => removePlan()}
                  >
                    {busy ? <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" /> : <FaTrashCan className="mr-1.5 h-4 w-4" />}
                    Remove from template
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </div>
      <div className={cn(isRoot ? 'pl-3' : 'pl-4')}>
        {node.tasks.map((t) => (
          <TplTaskRow key={t.id} task={t} onChanged={onChanged} />
        ))}
        <TplAddTask planId={node.id} onChanged={onChanged} />
        {node.children.map((c) => (
          <TplPlanRow key={c.id} node={c} depth={depth + 1} isRoot={false} onChanged={onChanged} />
        ))}
      </div>
    </div>
  )
}

function TplTaskRow({ task, onChanged }: { task: TemplateTaskLite; onChanged: () => void }) {
  const { toast } = useToast()
  const [renaming, setRenaming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [taskConfirming, setTaskConfirming] = useState(false)

  async function saveRename(title: string) {
    const t = title.trim()
    if (!t || t === task.title) return setRenaming(false)
    setBusy(true)
    try {
      await api.patch(`/api/tasks/${task.id}`, { title: t })
      setRenaming(false)
      onChanged()
    } catch {
      toast({ title: 'Could not rename task', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function removeTask() {
    setBusy(true)
    try {
      await api.del(`/api/tasks/${task.id}`)
      onChanged()
    } catch {
      toast({ title: 'Could not remove task', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="group flex items-center gap-1.5 rounded-lg px-1 py-0.5 hover:bg-muted/60">
      <span className="h-1 w-1 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden />
      {renaming ? (
        <Input
          defaultValue={task.title}
          onKeyDown={(e) => {
            if (e.key === 'Enter') saveRename((e.target as HTMLInputElement).value)
            if (e.key === 'Escape') setRenaming(false)
          }}
          onBlur={(e) => saveRename(e.target.value)}
          disabled={busy}
          className="h-7 text-sm"
          autoFocus
          aria-label="Task title"
        />
      ) : (
        <span className="min-w-0 flex-1 truncate text-[13px]">{task.title}</span>
      )}
      {renaming ? (
        <button onClick={() => setRenaming(false)} className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:text-foreground" aria-label="Stop renaming"><FaXmark className="h-3 w-3" /></button>
      ) : (
        <>
          <button onClick={() => setRenaming(true)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100" aria-label={`Rename task ${task.title}`}><FaPencil className="h-3 w-3" /></button>
          <button onClick={() => setTaskConfirming(true)} disabled={busy} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:text-danger group-hover:opacity-100" aria-label={`Remove task ${task.title}`}>
            {busy ? <FaSpinner className="h-3 w-3 animate-spin" /> : <FaTrashCan className="h-3 w-3" />}
          </button>
          <AlertDialog open={taskConfirming} onOpenChange={setTaskConfirming}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove “{task.title}” from the template?</AlertDialogTitle>
                <AlertDialogDescription>
                  The task is deleted from the stored blueprint. Plans already applied keep their copies. This cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-danger text-white hover:bg-danger/90"
                  disabled={busy}
                  onClick={() => removeTask()}
                >
                  {busy ? <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" /> : <FaTrashCan className="mr-1.5 h-4 w-4" />}
                  Remove task
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </div>
  )
}

function TplAddTask({ planId, onChanged }: { planId: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  async function add() {
    if (!title.trim()) return
    setBusy(true)
    try {
      await api.post('/api/tasks', { title: title.trim(), planId })
      setTitle('')
      setOpen(false)
      onChanged()
    } catch {
      toast({ title: 'Could not add task', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="flex items-center gap-1 rounded-lg px-1 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-primary" aria-label="Add task to this plan in the template">
        <FaPlus className="h-3 w-3" /> Add task
      </button>
    )
  }
  return (
    <div className="flex items-center gap-1 py-0.5">
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') add()
          if (e.key === 'Escape') { setTitle(''); setOpen(false) }
        }}
        placeholder="New task title…"
        className="h-7 text-[13px]"
        autoFocus
        aria-label="New task title"
      />
      <button onClick={add} disabled={busy || !title.trim()} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-primary hover:bg-muted" aria-label="Add task">
        {busy ? <FaSpinner className="h-3.5 w-3.5 animate-spin" /> : <FaCheck className="h-3.5 w-3.5" />}
      </button>
      <button onClick={() => { setTitle(''); setOpen(false) }} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted" aria-label="Cancel adding task">
        <FaXmark className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

// ─── Save-as-template dialog, blueprint a plan for future reuse ────
function SaveTemplateDialog({ node, onClose, onSaved }: { node: PlanNode | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  useEffect(() => {
    if (node) {
      setName(node.title)
      setDescription('')
    }
  }, [node])

  async function save() {
    if (!node || !name.trim()) return
    setBusy(true)
    try {
      await api.post(`/api/plans/${node.id}/template`, { name: name.trim(), description: description.trim() || undefined })
      onSaved()
    } catch {
      toast({ title: 'Could not save template', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!node} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FaClone className="h-4 w-4 text-primary" /> Save as template</DialogTitle>
          <DialogDescription>
            Stores “{node?.title}” with its sub-plans and tasks as a reusable blueprint. Dates, done-states and goal links are left out, so every future copy starts clean.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-muted-foreground">Template name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1" aria-label="Template name" placeholder="e.g. Weekly deep-work plan" autoFocus />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Description (optional)</label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1" aria-label="Template description" placeholder="When is this blueprint useful?" />
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy || !name.trim()}>
            {busy && <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" />} Save template
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── Destination goal picker, link a plan to the goal it serves ───
function GoalSelectDialog({ node, onClose, onSaved }: { node: PlanNode | null; onClose: () => void; onSaved: () => void }) {
  const [goals, setGoals] = useState<Goal[] | null>(null)
  const [goalId, setGoalId] = useState('none')
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  useEffect(() => {
    if (!node) return
    setGoalId(node.goalId ?? 'none')
    setGoals(null)
    api.get<{ goals: Goal[] }>('/api/goals').then((d) => setGoals(d.goals)).catch(() => setGoals([]))
  }, [node])

  async function save() {
    if (!node) return
    setBusy(true)
    try {
      await api.patch(`/api/plans/${node.id}`, { goalId: goalId === 'none' ? null : goalId })
      toast({ title: goalId === 'none' ? 'Destination goal removed' : 'Destination goal linked', description: goalId === 'none' ? undefined : `“${node.title}” now drives toward the selected goal.` })
      onSaved()
    } catch {
      toast({ title: 'Could not update plan', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!node} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FaBullseye className="h-4 w-4 text-primary" /> Destination goal</DialogTitle>
          <DialogDescription>
            Choose the goal “{node?.title}” is driving toward. Goals stay a separate tab, this only connects the two.
          </DialogDescription>
        </DialogHeader>
        <Select value={goalId} onValueChange={setGoalId}>
          <SelectTrigger className="w-full min-w-0"><SelectValue placeholder="Choose a goal" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No destination goal</SelectItem>
            {(goals ?? []).map((g) => (
              <SelectItem key={g.id} value={g.id}>{g.title}{g.status === 'completed' ? ' ✓' : ''}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {goals !== null && goals.length === 0 && (
          <p className="text-xs text-muted-foreground">No goals yet, create one in the Goals tab first.</p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy || goals === null}>
            {busy && <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" />} Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}


