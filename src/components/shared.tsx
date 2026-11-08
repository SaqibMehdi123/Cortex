'use client'

import { FaCheck, FaChevronDown, FaClock, FaMagnifyingGlass, FaRotate, FaSliders, FaXmark } from 'react-icons/fa6'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import { useRef, useState, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { motion, useMotionValue, animate } from 'framer-motion'
import { toast } from '@/hooks/use-toast'
import type { Task } from '@/lib/types'

// ─── Goal color palette (cool-neutral register for the mono skin — keys
//     stay DB-compatible, only the hex values moved) ────────────────────
export const GOAL_COLORS: Record<string, string> = {
  indigo: '#6E6F76', // graphite
  teal: '#3B7A74', // harbor
  emerald: '#299E60', // signal green
  amber: '#B8860B', // dark gold
  rose: '#D4442E', // signal red
  violet: '#6E56CF', // muted iris
  cyan: '#4F7F7B', // eucalyptus
  zinc: '#8F8F8F', // neutral gray
}

export function colorHex(color?: string | null) {
  return GOAL_COLORS[color ?? 'indigo'] ?? GOAL_COLORS.indigo
}

// ─── Vercel-mono structural primitives ─────────────────────────────
// The B direction is a LAYOUT language, not just a palette: stat cards
// with mono numerals, one flat panel of hairline rows, horizontal
// meters. These primitives encode that so every view stays consistent.

// Stat card: quiet label → large Geist Mono value → mono delta line.
// tone: 'up' (green) | 'down' (red) | 'flat' (muted) — used sparingly,
// color only ever carries status, never decoration.
export function StatCard({
  label,
  value,
  delta,
  tone = 'flat',
  onClick,
}: {
  label: string
  value: ReactNode
  delta?: ReactNode
  tone?: 'up' | 'down' | 'flat'
  onClick?: () => void
}) {
  const toneCls = tone === 'up' ? 'text-success' : tone === 'down' ? 'text-danger' : 'text-muted-foreground'
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      onClick={onClick}
      className={cn(
        'block w-full rounded-[10px] border bg-card px-4 py-3.5 text-left shadow-soft',
        onClick && 'transition-colors hover:bg-muted/40'
      )}
    >
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 font-mono text-[26px] font-medium leading-none tracking-[-0.03em] tabular-nums">{value}</div>
      {delta !== undefined && <div className={cn('mt-1.5 font-mono text-xs tabular-nums', toneCls)}>{delta}</div>}
    </Tag>
  )
}

// Responsive row of stat cards: 2-up on mobile, N-up from sm up.
export function StatRow({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 | 6 }) {
  const sm = cols === 3 ? 'sm:grid-cols-3' : cols === 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3 lg:grid-cols-6'
  return <div className={cn('grid grid-cols-2 gap-3.5', sm)}>{children}</div>
}

// Flat panel: one bordered card, header row, children are hairline rows.
// This replaces grids of chunky cards — the Vercel list register.
export function Panel({
  title,
  count,
  action,
  children,
  className,
}: {
  title: ReactNode
  count?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('overflow-hidden rounded-[10px] border bg-card shadow-soft', className)}>
      <header className="flex min-h-[46px] items-center gap-2 border-b px-4 py-2.5">
        <h2 className="text-[13px] font-semibold tracking-[-0.01em]">{title}</h2>
        {count !== undefined && <span className="font-mono text-xs tabular-nums text-muted-foreground">{count}</span>}
        {action && <div className="ml-auto flex items-center gap-2">{action}</div>}
      </header>
      {children}
    </section>
  )
}

// Hairline row inside a Panel — every row after the first gets a top border.
export function PanelRow({ children, className, first }: { children: ReactNode; className?: string; first?: boolean }) {
  return (
    <div className={cn('flex items-center gap-3 px-4 py-3 text-sm', !first && 'border-t', className)}>
      {children}
    </div>
  )
}

// Horizontal meter — the B progress bar: thin track in border color,
// near-black fill. `value` 0..100. Mono pct is rendered by the caller.
export function Meter({ value, className }: { value: number; className?: string }) {
  const pct = Math.min(100, Math.max(0, value))
  return (
    <div className={cn('h-[6px] w-full overflow-hidden rounded-[3px] bg-border', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-[3px] bg-primary transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
    </div>
  )
}

// ─── Progress ring (SVG) ───────────────────────────────────────────
// Pass `sizeMobile` where the ring sits next to a page title (News, Goals
// headers): phones render a smaller ring with a tighter caption so the
// ambient stat doesn't outweigh the heading; ≥sm keeps the given size.
// Exactly one variant is ever in the a11y tree (display:none on the other).
export function ProgressRing({
  value,
  size = 64,
  stroke = 6,
  color = 'var(--chart-1)',
  label,
  sublabel,
  sizeMobile,
}: {
  value: number
  size?: number
  sizeMobile?: number
  stroke?: number
  color?: string
  label?: ReactNode
  sublabel?: ReactNode
}) {
  const pct = Math.min(100, Math.max(0, value))

  const ring = (ringSize: number, ringStroke: number, compact: boolean) => {
    const r = (ringSize - ringStroke) / 2
    const c = 2 * Math.PI * r
    return (
      <div className="relative" style={{ width: ringSize, height: ringSize }}>
        <svg width={ringSize} height={ringSize} className="-rotate-90" role="img" aria-label={`Progress ${pct}%`}>
          <circle cx={ringSize / 2} cy={ringSize / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={ringStroke} />
          <circle
            cx={ringSize / 2}
            cy={ringSize / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={ringStroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c - (pct / 100) * c}
            style={{ transition: 'stroke-dashoffset 500ms ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          {label ?? <span className={cn('font-semibold', compact ? 'text-[11px]' : 'text-sm')}>{pct}%</span>}
        </div>
      </div>
    )
  }

  const caption = (textCls: string, maxCls: string) =>
    sublabel && <div className={cn('truncate text-center text-muted-foreground', textCls, maxCls)}>{sublabel}</div>

  if (sizeMobile !== undefined) {
    const mobileStroke = Math.max(3, Math.round(stroke * (sizeMobile / size)))
    return (
      <>
        <div className="flex flex-col items-center gap-1 sm:hidden">
          {ring(sizeMobile, mobileStroke, true)}
          {caption('text-[10px]', 'max-w-[110px]')}
        </div>
        <div className="hidden flex-col items-center gap-1.5 sm:flex">
          {ring(size, stroke, false)}
          {caption('text-xs', 'max-w-[96px]')}
        </div>
      </>
    )
  }

  return (
    <div className="flex flex-col items-center gap-1.5">
      {ring(size, stroke, false)}
      {caption('text-xs', 'max-w-[96px]')}
    </div>
  )
}

// ─── Empty state that teaches ──────────────────────────────────────
export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
}: {
  icon: ReactNode
  title: string
  description: string
  action?: { label: string; onClick: () => void }
  secondaryAction?: { label: string; onClick: () => void }
}) {
  return (
    <div className="anim-fade-up flex flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed bg-card/50 px-6 py-10 text-center sm:py-14">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:h-5 [&_svg]:w-5">
        {icon}
      </div>
      <div>
        <p className="text-base font-semibold tracking-[-0.01em]">{title}</p>
        <p className="mx-auto mt-1 max-w-xs text-[13px] leading-relaxed text-muted-foreground sm:max-w-sm sm:text-sm">{description}</p>
      </div>
      {(action || secondaryAction) && (
        <div className="mt-1 flex flex-col items-center gap-2 sm:flex-row">
          {action && (
            <Button size="sm" onClick={action.onClick}>
              {action.label}
            </Button>
          )}
          {secondaryAction && (
            <Button size="sm" variant="outline" onClick={secondaryAction.onClick}>
              {secondaryAction.label}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Consistent page header (title + subtitle + actions) ───────────
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-[1.7rem]">{title}</h1>
        {/* filler subtitles only earn their space on wide screens — on a
            phone every line of gray text pushes content down */}
        {description && <p className="mt-0.5 hidden text-sm text-muted-foreground sm:block">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

// ─── Skeleton card ─────────────────────────────────────────────────
export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div className={cn('rounded-xl border bg-card p-5 space-y-3', className)}>
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-3 w-2/3" />
      <Skeleton className="h-3 w-1/2" />
    </div>
  )
}

// ─── Mobile filter disclosure ──────────────────────────────────────
// The resting page shows ONE control line on a phone: search grows to
// fill, every remaining control collapses behind a "Filters" toggle
// whose badge counts active filters (progressive disclosure — fewer
// visible controls, nothing removed; a filtered view is never silent
// because the count + tinted toggle keep the state legible). Desktop
// (≥sm) keeps the full inline row it always had.
export function FilterBar({
  search,
  activeCount = 0,
  open,
  onOpenChange,
  onReset,
  children,
  desktop,
  mobileTrailing,
}: {
  search: { value: string; onChange: (v: string) => void; placeholder: string; ariaLabel: string }
  activeCount?: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onReset?: () => void
  /** filter controls revealed by the toggle on mobile */
  children: ReactNode
  /** ≥sm: the existing inline control row, unchanged */
  desktop?: ReactNode
  /** icon tools that stay visible beside the Filters toggle on mobile */
  mobileTrailing?: ReactNode
}) {
  return (
    <>
      <div className="flex items-center gap-1.5 sm:hidden">
        <div className="relative min-w-0 flex-1">
          <FaMagnifyingGlass className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
            placeholder={search.placeholder}
            aria-label={search.ariaLabel}
            className="h-8 rounded-[10px] bg-muted/50 pl-8 pr-7 text-xs"
          />
          {search.value && (
            <button
              type="button"
              onClick={() => search.onChange('')}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <FaXmark className="h-3 w-3" aria-hidden />
            </button>
          )}
        </div>
        {mobileTrailing}
        <button
          type="button"
          aria-expanded={open}
          aria-label={activeCount > 0 ? `Filters — ${activeCount} active` : 'Filters'}
          onClick={() => onOpenChange(!open)}
          className={cn(
            'flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] px-2.5 text-xs font-medium transition-colors',
            open || activeCount > 0
              ? 'bg-primary/[0.08] text-primary ring-1 ring-inset ring-primary/25'
              : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <FaSliders className="h-3 w-3" aria-hidden />
          Filters
          {activeCount > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground tabular-nums">
              {activeCount}
            </span>
          )}
          <FaChevronDown className={cn('h-3 w-3 transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </div>

      {open && (
        <div className="anim-fade-up rounded-xl border bg-card p-2.5 shadow-soft sm:hidden">
          <div className="flex flex-wrap items-center gap-1.5">{children}</div>
          {onReset && activeCount > 0 && (
            <div className="mt-2 flex justify-end border-t pt-2">
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" onClick={onReset}>
                <FaRotate className="mr-1 h-3 w-3" aria-hidden /> Reset filters
              </Button>
            </div>
          )}
        </div>
      )}

      {desktop && <div className="hidden sm:block">{desktop}</div>}
    </>
  )
}

// ─── Swipeable task row (mobile: right=complete, left=snooze) ─────
export function SwipeTaskRow({
  task,
  onToggle,
  onSnooze,
  children,
}: {
  task: Task
  onToggle: (t: Task) => void
  onSnooze: (t: Task) => void
  children: ReactNode
}) {
  const x = useMotionValue(0)
  const [hint, setHint] = useState<'none' | 'done' | 'snooze'>('none')
  const dragging = useRef(false)

  return (
    <div className="relative overflow-hidden rounded-lg">
      {/* action backgrounds — only visible while the row is swiped aside.
          The content layer below MUST stay opaque (border bg-card), or these
          bleed through at rest as a permanent amber/green split behind every
          task (regression shipped once — user flagged it with a screenshot). */}
      <div className="absolute inset-y-0 right-0 flex w-1/2 items-center justify-end bg-success/15 pr-4 text-success">
        <FaCheck className="h-5 w-5" />
      </div>
      <div className="absolute inset-y-0 left-0 flex w-1/2 items-center bg-warning/15 pl-4 text-warning">
        <FaClock className="h-5 w-5" />
      </div>
      <motion.div
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.35}
        dragMomentum={false}
        style={{ x }}
        onDragStart={() => (dragging.current = true)}
        onDrag={(_, info) => setHint(info.offset.x > 44 ? 'done' : info.offset.x < -44 ? 'snooze' : 'none')}
        onDragEnd={(_, info) => {
          dragging.current = false
          setHint('none')
          if (info.offset.x > 64 && task.status !== 'done') {
            animate(x, 0, { duration: 0.15 })
            onToggle(task)
          } else if (info.offset.x < -64) {
            animate(x, 0, { duration: 0.15 })
            onSnooze(task)
          } else {
            animate(x, 0, { type: 'spring', stiffness: 400, damping: 30 })
          }
        }}
        className={cn('relative rounded-lg border bg-card', hint === 'done' && 'ring-2 ring-success/50', hint === 'snooze' && 'ring-2 ring-warning/50')}
      >
        {children}
      </motion.div>
    </div>
  )
}

// ─── Priority dot & status helpers ─────────────────────────────────
export function PriorityDot({ priority }: { priority: string }) {
  return (
    <span
      aria-label={`Priority ${priority}`}
      className={cn('inline-block h-2 w-2 shrink-0 rounded-full', priority === 'high' ? 'bg-danger' : priority === 'med' ? 'bg-warning' : 'bg-muted-foreground/40')}
    />
  )
}

// ─── Toast helper ──────────────────────────────────────────────────
export function useToastHelper() {
  return {
    success: (title: string, description?: string) => toast({ title, description }),
    error: (title: string, description?: string) => toast({ title, description, variant: 'destructive' }),
  }
}

// ─── Keyboard shortcut hint chip ───────────────────────────────────
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{children}</kbd>
}

// ─── Filter kit: the quiet control-row language ────────────────────
// Three primitives so every list page filters the same way: Segmented
// (the primary dimension, as a joined pill group), ToggleChip (on/off
// filters), GhostSelect (borderless dropdown). All h-8 / text-xs /
// rounded-[10px] — one register, no loud fills, so the content below
// stays the loudest thing on the page.

export function Segmented({
  value,
  onChange,
  options,
  ariaLabel,
  className,
}: {
  value: string
  onChange: (v: string) => void
  options: Array<{ value: string; label: ReactNode; count?: number }>
  ariaLabel?: string
  className?: string
}) {
  const listRef = useRef<HTMLDivElement>(null)

  // WAI-ARIA tabs pattern: arrows move (and activate) the selection with
  // wrap-around; Home/End jump. Without this the roving tabindex locks
  // keyboard users onto a single tab.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const tabs = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])
    if (!tabs.length) return
    const active = document.activeElement as HTMLButtonElement | null
    let i = active ? tabs.indexOf(active) : -1
    if (e.key === 'Home') i = 0
    else if (e.key === 'End') i = tabs.length - 1
    else i = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    const next = tabs[i]
    next?.focus()
    const v = next?.getAttribute('data-value')
    if (v) onChange(v)
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        'inline-flex h-8 max-w-full items-center gap-0.5 overflow-x-auto rounded-[10px] bg-muted/70 p-[3px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className
      )}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            data-value={o.value}
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex h-[26px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 [&_svg]:h-3 [&_svg]:w-3',
              active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {o.label}
            {o.count !== undefined && o.count > 0 && (
              <span className="ml-1.5 text-[10px] tabular-nums opacity-60">{o.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function ToggleChip({
  active,
  onClick,
  children,
  ariaLabel,
  className,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  ariaLabel?: string
  className?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={ariaLabel}
      onClick={onClick}
      className={cn(
        'flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-2.5 text-xs font-medium transition-colors [&_svg]:h-3 [&_svg]:w-3',
        active
          ? 'bg-primary/[0.08] text-primary ring-1 ring-inset ring-primary/25'
          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        className
      )}
    >
      {children}
    </button>
  )
}

// Borderless dropdown that reads as quiet text until opened. Empty-string
// values map to a sentinel because Radix Select forbids empty item values;
// the trigger turns ink-dark once a non-default option is chosen.
const GHOST_EMPTY = '__all__'

export function GhostSelect({
  value,
  onChange,
  options,
  ariaLabel,
  className,
}: {
  value: string
  onChange: (v: string) => void
  options: Array<{ value: string; label: string }>
  ariaLabel: string
  className?: string
}) {
  const toRadix = (v: string) => (v === '' ? GHOST_EMPTY : v)
  const current = options.find((o) => o.value === value)
  return (
    <Select value={toRadix(value)} onValueChange={(v) => onChange(v === GHOST_EMPTY ? '' : v)}>
      <SelectTrigger
        size="sm"
        aria-label={ariaLabel}
        className={cn(
          'gap-1 rounded-[10px] border-none bg-transparent px-2.5 text-xs font-medium text-muted-foreground shadow-none transition-colors hover:bg-muted hover:text-foreground data-[state=open]:bg-muted data-[state=open]:text-foreground dark:bg-transparent dark:hover:bg-muted dark:data-[state=open]:bg-muted [&>svg]:size-3',
          value !== (options[0]?.value ?? '') && 'text-foreground',
          className
        )}
      >
        <span className="max-w-[170px] truncate">{current?.label ?? options[0]?.label ?? ''}</span>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={toRadix(o.value)}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// hook: mounted (SSR-safe, no setState-in-effect)
const emptySubscribe = () => () => {}
export function useMounted() {
  return useSyncExternalStore(emptySubscribe, () => true, () => false)
}

// hook: media query
export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const update = () => setMatches(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [query])
  return matches
}
