'use client'

// Settings, a grouped quiet list (iOS-settings idiom). Five labeled groups
// so the page is scannable: Account / Preferences / Integrations / Apply
// Agent / Data. ONE save model: every change persists instantly (on blur or
// on tap) with a small inline "Saved" flash, there are no save buttons,
// because three different save idioms on one page was the least intuitive
// thing here. Rows are [label (+ one hint when it earns it) | control].

import { FaAt, FaCheck, FaChrome, FaCopy, FaCrown, FaFileCode, FaFileLines, FaInbox, FaRightFromBracket, FaRotate, FaSpinner, FaCalendarPlus } from 'react-icons/fa6'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { api } from '@/lib/client'
import { useApi } from '@/lib/client'
import { useMounted, Segmented } from '@/components/shared'
import { Card, CardContent } from '@/components/ui/card'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTheme } from 'next-themes'
import { useToast } from '@/hooks/use-toast'
import { cn, displayName } from '@/lib/utils'
import type { GoogleStatus } from '@/lib/types'
import { AgentCard } from '@/components/views/settings-agent-card'

interface SettingsData {
  id: string
  name: string
  theme: string
  lastDigestSentAt: string | null
}

interface BillingStatus {
  plan: 'free' | 'pro'
  pro: boolean
  planExpiresAt: string | null
  billingProvider: string | null
}

// Section micro-header + one divide-y card. The labels give the page a
// scannable skeleton, six unlabeled identical cards forced users to read
// every row to find anything.
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{title}</h2>
      <Card>
        <CardContent className="divide-y p-0">{children}</CardContent>
      </Card>
    </section>
  )
}

// One settings row: label (+ optional one-line hint) left, control right.
// Stacks on mobile, splits on ≥sm. Rows sit inside a divide-y card.
function Row({
  label,
  hint,
  children,
  className,
}: {
  label: React.ReactNode
  hint?: React.ReactNode
  children?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4', className)}>
      <div className="min-w-0">
        <p className="text-[13px] font-medium leading-tight">{label}</p>
        {hint && <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{hint}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

// Inline save confirmation. Always mounted with reserved width so rows
// don't shift when it appears; fades via opacity.
function SavedMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex w-14 shrink-0 items-center justify-center gap-1 text-[11px] font-medium text-chart-2 transition-opacity duration-300',
        on ? 'opacity-100' : 'opacity-0'
      )}
    >
      <FaCheck className="h-3 w-3" /> Saved
    </span>
  )
}

export function SettingsView() {
  const { toast } = useToast()
  const { theme, setTheme } = useTheme()
  const { data } = useApi<{ setting: SettingsData }>('/api/settings')
  const { data: me } = useApi<{ user: { id: string; name: string; email: string } } | null>('/api/auth/me')
  const { data: billing, loading: billingLoading } = useApi<BillingStatus | null>('/api/billing/status')
  const mounted = useMounted()

  // When the last morning briefing actually left the building (the mark is
  // written only after the provider accepted the send), rendered on the
  // read-only Morning email row so delivery gaps are visible to the user.
  const lastDigest = data?.setting?.lastDigestSentAt
    ? new Date(data.setting.lastDigestSentAt).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null

  const [flash, setFlash] = useState<string | null>(null)
  const flashTimer = useRef<number | null>(null)
  function ping(key: string) {
    setFlash(key)
    if (flashTimer.current) window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFlash(null), 1800)
  }

  async function persist(patch: Record<string, string>): Promise<boolean> {
    try {
      await api.put('/api/settings', patch)
      return true
    } catch {
      toast({ title: 'Could not save', variant: 'destructive' })
      return false
    }
  }

  return (
    <div className="anim-fade-up mx-auto max-w-2xl pb-10">
      <h1 className="mb-4 text-2xl font-semibold tracking-[-0.02em]">Settings</h1>

      <div className="space-y-6">
        {/* ── Account ─────────────────────────────────────────────── */}
        <Group title="Account">
          {me?.user && <AccountCard user={me.user} pro={billing?.pro === true} />}
          <PlanRow billing={billing} loading={billingLoading} />
          <Row label="Display name">
            {/* Instant save: onBlur (and Enter → blur). No save button
                the same model as every other row on this page. Keyed by the
                loaded name so the field fills in once /api/settings
                resolves; displayName() hides legacy "there" rows. */}
            <Input
              key={data?.setting?.name ?? 'loading'}
              id="name"
              name="name"
              defaultValue={displayName(data?.setting?.name)}
              placeholder="Your name"
              disabled={!data}
              className="h-8 w-full text-xs sm:w-48"
              aria-label="Display name"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  ;(e.target as HTMLInputElement).blur()
                }
              }}
              onBlur={(e) => {
                const next = e.target.value.trim()
                if (next === displayName(data?.setting?.name)) return
                persist({ name: next }).then((ok) => ok && ping('name'))
              }}
            />
            <SavedMark on={flash === 'name'} />
          </Row>
        </Group>

        {/* ── Preferences ─────────────────────────────────────────── */}
        <Group title="Preferences">
          <Row label="Theme">
            <Segmented
              ariaLabel="Theme"
              value={mounted ? theme ?? 'system' : 'system'}
              onChange={(v) => {
                setTheme(v)
                persist({ theme: v }).then((ok) => ok && ping('theme'))
              }}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
                { value: 'system', label: 'System' },
              ]}
            />
            <SavedMark on={flash === 'theme'} />
          </Row>

          {/* Read-only info: no control slot, so it never reads as a
              setting you can flip. The last-delivered stamp turns "why no
              mail?" into a visible fact: markDigestSent only runs when the
              provider ACCEPTED the send, so a recent stamp means the email
              left the building (check spam), an old one means the cron
              never completed. */}
          <Row
            label="Morning email"
            hint={lastDigest ? `Daily at 08:00 (Asia/Karachi), only sent when something needs your attention. Last delivered ${lastDigest}.` : 'Daily at 08:00 (Asia/Karachi), only sent when something needs your attention. No briefing delivered yet.'}
          />
        </Group>

        {/* ── Integrations ────────────────────────────────────────── */}
        <Group title="Integrations">
          <GoogleCard />
        </Group>

        {/* ── Apply Agent ─────────────────────────────────────────── */}
        <Group title="Apply Agent">
          <AgentCard />
        </Group>

        {/* ── Data ────────────────────────────────────────────────── */}
        <Group title="Data">
          <Row label="Export" hint="Everything you've created, in raw form.">
            <a href="/api/export?format=json" download>
              <Button variant="outline" size="sm" className="h-8 text-xs"><FaFileCode className="mr-1.5 h-3.5 w-3.5" /> JSON</Button>
            </a>
            <a href="/api/export?format=md" download>
              <Button variant="outline" size="sm" className="h-8 text-xs"><FaFileLines className="mr-1.5 h-3.5 w-3.5" /> Markdown</Button>
            </a>
          </Row>
        </Group>
      </div>

      <p className="mt-5 px-1 text-xs text-muted-foreground">Changes save automatically · synced across your devices.</p>
    </div>
  )
}

function PlanRow({ billing, loading }: { billing?: BillingStatus | null; loading?: boolean }) {
  // Tri-state: while /api/billing/status is in flight (or failed) we must NOT
  // render "Free", a paying Pro user on a slow connection would see the wrong
  // plan and an upgrade CTA. Unknown plan → neutral "checking" state.
  const known = !loading && billing !== undefined
  const pro = billing?.pro === true
  const expiry = billing?.planExpiresAt
    ? new Date(billing.planExpiresAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null

  return (
    <Row
      label={
        <span className="flex items-center gap-1.5">
          {known && pro ? 'Cortex Pro' : known ? 'Plan' : 'Plan'}
          {known && pro && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-chart-2 px-1.5 py-[3px] text-[8.5px] font-bold uppercase leading-none tracking-[0.14em] text-primary-foreground shadow-sm" title="Cortex Pro">
              <FaCrown className="h-2 w-2" aria-hidden /> Pro
            </span>
          )}
        </span>
      }
      hint={
        !known
          ? 'Checking your plan…'
          : pro
            ? <>Active{expiry ? ` · renews ${expiry}` : ''}, manage billing from your receipt email.</>
            : 'Unlimited AI Copilot, summaries, cards & mind maps.'
      }
    >
      {known && (
        <Button asChild size="sm" variant={pro ? 'outline' : 'default'} className={cn('h-8 text-xs', !pro && 'sheen')}>
          <Link href="/pricing">{pro ? 'View pricing' : 'See pricing'}</Link>
        </Button>
      )}
    </Row>
  )
}

function AccountCard({ user, pro }: { user: { id: string; name: string; email: string }; pro?: boolean }) {
  const router = useRouter()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)

  async function signOut() {
    setBusy(true)
    try {
      await api.post('/api/auth/logout', {})
      router.replace('/login')
      router.refresh()
    } catch {
      toast({ title: 'Could not sign out', variant: 'destructive' })
      setBusy(false)
    }
  }

  return (
    <Row
      label={
        <span className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground" aria-hidden>
            {user.name.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 truncate text-[13px] font-semibold">
              {user.name}
              {pro && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-chart-2 px-1.5 py-[3px] text-[8.5px] font-bold uppercase leading-none tracking-[0.14em] text-primary-foreground shadow-sm" title="Cortex Pro">
                  <FaCrown className="h-2 w-2" aria-hidden /> Pro
                </span>
              )}
            </span>
            <span className="flex items-center gap-1 truncate text-xs text-muted-foreground"><FaAt className="h-3 w-3" aria-hidden /> {user.email}</span>
          </span>
        </span>
      }
    >
      <Button variant="outline" size="sm" className="h-8 text-xs" onClick={signOut} disabled={busy}>
        {busy ? <FaSpinner className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <FaRightFromBracket className="mr-1.5 h-3.5 w-3.5" />}
        Sign out
      </Button>
    </Row>
  )
}

// ─── Google OAuth (Gmail + Calendar) ─────────────────────────────────────
// One quiet state row; everything operator-ish (self-host setup steps,
// redirect URI) lives inside a collapsed <details> so the normal user page
// stays calm.

function GoogleCard() {
  const { toast } = useToast()
  const { data: status, reload } = useApi<GoogleStatus>('/api/auth/google/status')
  const [busy, setBusy] = useState<string | null>(null)

  async function disconnect() {
    setBusy('disconnect')
    try {
      await api.del('/api/auth/google')
      toast({ title: 'Google account disconnected' })
      reload()
    } catch {
      toast({ title: 'Failed to disconnect', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  async function importGmail() {
    setBusy('gmail')
    try {
      const r = await api.post<{ scanned: number; imported: number; skipped: number; message?: string }>('/api/gmail/import')
      toast({
        title: r.imported > 0 ? `${r.imported} applications added to Career` : 'Nothing new to import',
        description: r.message ?? `Scanned ${r.scanned} recent emails · ${r.skipped} already imported or irrelevant.`,
      })
      reload()
    } catch (e) {
      toast({ title: 'Gmail import failed', description: e instanceof Error ? e.message : 'Try reconnecting.', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  async function pushCalendar() {
    setBusy('calendar')
    try {
      const r = await api.post<{ pushed: number; skipped: number; message?: string }>('/api/calendar/push')
      toast({
        title: r.pushed > 0 ? `${r.pushed} tasks added to Google Calendar` : 'Nothing to push',
        description: r.message ?? `${r.skipped} skipped (already scheduled or no due date).`,
      })
    } catch (e) {
      toast({ title: 'Calendar push failed', description: e instanceof Error ? e.message : 'Try reconnecting.', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  function copyRedirect() {
    if (status?.redirectUri) {
      navigator.clipboard.writeText(status.redirectUri)
      toast({ title: 'Redirect URI copied' })
    }
  }

  return (
    <>
      {!status ? (
        <div className="h-16 animate-pulse bg-muted" />
      ) : !status.configured ? (
        /* ── Not set up on this server ── */
        <>
          <Row label="Google" hint="Gmail scan and Calendar sync aren't configured on this server.">
            <span className="rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Not set up</span>
          </Row>
          <div className="px-4 py-3">
            <details className="text-xs">
              <summary className="cursor-pointer select-none font-medium text-foreground">Self-hosting? Show the one-time setup steps</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-muted-foreground">
                <li>Go to <span className="font-mono text-xs">console.cloud.google.com</span> → create/select a project.</li>
                <li>APIs &amp; Services → Library → enable <b>Gmail API</b> and <b>Google Calendar API</b>.</li>
                <li>OAuth consent screen → External → add yourself as a test user.</li>
                <li>Credentials → Create OAuth client ID → <b>Web application</b>; add the redirect URI below.</li>
                <li>Put the client ID &amp; secret into <span className="font-mono text-xs">.env</span> as <span className="font-mono text-xs">GOOGLE_CLIENT_ID</span> and <span className="font-mono text-xs">GOOGLE_CLIENT_SECRET</span>, then restart the app.</li>
              </ol>
              <div className="mt-2.5 flex items-center gap-2 rounded-lg border bg-muted/40 p-2">
                <code className="min-w-0 flex-1 truncate text-xs">{status.redirectUri ?? 'https://your-app-url/api/auth/google/callback'}</code>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={copyRedirect} aria-label="Copy redirect URI">
                  <FaCopy className="h-3.5 w-3.5" />
                </Button>
              </div>
              <p className="mt-2 text-muted-foreground">No OAuth? Paste an email into Career → Add application.</p>
            </details>
          </div>
        </>
      ) : status.connected ? (
        /* ── Connected ── */
        <>
          <Row
            label={status.email ?? 'Google account'}
            hint="Connected · read-only, tokens refresh automatically."
          >
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 text-xs" disabled={busy === 'disconnect'}>
                  Disconnect
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Disconnect Google account?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Gmail application scans and Calendar pushes will stop working until you reconnect. Your existing Career entries and tasks are kept.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={disconnect}>Disconnect</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </Row>
          <Row label="Run a sync" hint="Scan Gmail for applications · push deadline tasks to Calendar.">
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={importGmail} disabled={busy === 'gmail'}>
              {busy === 'gmail' ? <FaRotate className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <FaInbox className="mr-1.5 h-3.5 w-3.5" />}
              Scan inbox
            </Button>
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={pushCalendar} disabled={busy === 'calendar'}>
              {busy === 'calendar' ? <FaRotate className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <FaCalendarPlus className="mr-1.5 h-3.5 w-3.5" />}
              Push to Calendar
            </Button>
          </Row>
        </>
      ) : (
        /* ── Configured, not connected ── */
        <Row label="Google" hint="Connect to scan Gmail for applications and sync deadlines to Calendar.">
          <a href="/api/auth/google">
            <Button size="sm" className="h-8 text-xs"><FaChrome className="mr-1.5 h-3.5 w-3.5" /> Connect Google</Button>
          </a>
        </Row>
      )}
    </>
  )
}
