'use client'

// Settings → Apply Agent card: default CV picker, job preferences, the ATS
// opt-in, and the one-click "delete my agent data" control required by the
// privacy rules. ONE save model, same as the rest of Settings: every change
// PATCHes immediately (the server merges prefs slices) and an inline
// "Saved" mark confirms. No save buttons — the old save-a-subset row was
// the least intuitive element on the page.

import { useEffect, useRef, useState } from 'react'
import { FaCheck, FaChevronDown, FaFileLines, FaSpinner, FaTrashCan } from 'react-icons/fa6'
import { api } from '@/lib/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import type { ProfilePrefs, ReusableAnswer } from '@/lib/agent/types'

interface AgentProfilePayload {
  profile: {
    headline: string | null
    location: string | null
    workAuth: string | null
    salaryTarget: string | null
    skills: string[] | null
    prefs: ProfilePrefs | null
    answers: ReusableAnswer[] | null
  } | null
  resumes: { id: string; label: string; fileName: string; isDefault: boolean }[]
}

const FAMILY_OPTIONS = [
  { key: 'engineering', label: 'Engineering' },
  { key: 'data', label: 'Data' },
  { key: 'product', label: 'Product' },
  { key: 'design', label: 'Design' },
  { key: 'gtm', label: 'GTM / Sales' },
  { key: 'ops', label: 'Operations' },
  { key: 'research', label: 'Research' },
  { key: 'other', label: 'Other' },
]

// One settings row: label (+ optional one-line hint) left, control right.
// `stack` keeps the control under the label at full width (chip groups).
// Rows stack on mobile, split on ≥sm, and sit inside a divide-y card.
function Row({
  label,
  hint,
  children,
  className,
  stack,
}: {
  label: React.ReactNode
  hint?: React.ReactNode
  children?: React.ReactNode
  className?: string
  stack?: boolean
}) {
  return (
    <div className={cn('flex flex-col gap-2 px-4 py-3', !stack && 'sm:flex-row sm:items-center sm:justify-between sm:gap-4', className)}>
      <div className="min-w-0">
        <p className="text-[13px] font-medium leading-tight">{label}</p>
        {hint && <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{hint}</p>}
      </div>
      {children && <div className={cn('flex flex-wrap items-center gap-2', !stack && 'shrink-0')}>{children}</div>}
    </div>
  )
}

// Inline save confirmation (same language as Settings rows). Reserved width,
// opacity fade — no layout shift.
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

const chipBase = 'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors'

export function AgentCard() {
  const { toast } = useToast()
  const [data, setData] = useState<AgentProfilePayload | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [flash, setFlash] = useState<string | null>(null)
  const flashTimer = useRef<number | null>(null)

  const profile = data?.profile ?? null
  const resumes = data?.resumes ?? []
  const defaultResume = resumes.find((r) => r.isDefault)

  // local editable mirror
  const [salary, setSalary] = useState('')
  const [locations, setLocations] = useState('')
  const [prefs, setPrefs] = useState<ProfilePrefs>({})
  const [atsOptIn, setAtsOptIn] = useState(false)
  // loaded mirrors — so blur handlers only PATCH when the value actually changed
  const [loadedSalary, setLoadedSalary] = useState('')
  const [loadedLocations, setLoadedLocations] = useState('')

  function ping(key: string) {
    setFlash(key)
    if (flashTimer.current) window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFlash(null), 1800)
  }

  useEffect(() => {
    api
      .get<AgentProfilePayload>('/api/agent/profile')
      .then((d) => {
        setData(d)
        setSalary(d.profile?.salaryTarget ?? '')
        setLoadedSalary(d.profile?.salaryTarget ?? '')
        setLocations((d.profile?.prefs?.locations ?? []).join(', '))
        setLoadedLocations((d.profile?.prefs?.locations ?? []).join(', '))
        setPrefs(d.profile?.prefs ?? {})
        setAtsOptIn(Boolean((d.profile?.prefs as { atsOptIn?: boolean } | null)?.atsOptIn))
      })
      .catch(() => setData({ profile: null, resumes: [] }))
  }, [])

  // PATCH one slice; optimistic UI already applied by the caller, reverted
  // here on failure. `key` drives the inline Saved mark.
  async function patch(body: Record<string, unknown>, key: string, revert?: () => void): Promise<boolean> {
    try {
      const updated = await api.patch<AgentProfilePayload>('/api/agent/profile', body)
      setData((prev) => (updated?.profile !== undefined ? { ...prev, profile: updated.profile, resumes: updated.resumes ?? prev?.resumes ?? [] } : prev))
      ping(key)
      return true
    } catch (e) {
      revert?.()
      toast({ title: (e as Error).message || 'Could not save', variant: 'destructive' })
      return false
    }
  }

  function chooseRemote(k: 'remote' | 'hybrid_onsite' | 'any') {
    const prev = prefs.remote
    setPrefs((p) => ({ ...p, remote: k }))
    patch({ prefs: { remote: k } }, 'remote', () => setPrefs((p) => ({ ...p, remote: prev })))
  }

  function toggleFamily(key: string) {
    const current = prefs.roleFamilies ?? []
    const next = current.includes(key) ? current.filter((k) => k !== key) : [...current, key]
    setPrefs((p) => ({ ...p, roleFamilies: next }))
    patch({ prefs: { roleFamilies: next } }, 'families', () => setPrefs((p) => ({ ...p, roleFamilies: current })))
  }

  function chooseAts(checked: boolean) {
    setAtsOptIn(checked)
    patch({ prefs: { atsOptIn: checked } }, 'ats', () => setAtsOptIn(!checked))
  }

  function blurSalary() {
    const next = salary.trim()
    if (next === loadedSalary) return
    patch({ salaryTarget: next }, 'salary', () => setSalary(loadedSalary)).then((ok) => ok && setLoadedSalary(next))
  }

  function blurLocations() {
    if (locations === loadedLocations) return
    const arr = locations.split(',').map((s) => s.trim()).filter(Boolean)
    patch({ prefs: { locations: arr } }, 'locations', () => setLocations(loadedLocations)).then((ok) => ok && setLoadedLocations(locations))
  }

  async function deleteAgentData() {
    setDeleting(true)
    try {
      await api.del('/api/agent/data')
      setData({ profile: null, resumes: [] })
      setSalary('')
      setLoadedSalary('')
      setLocations('')
      setLoadedLocations('')
      setPrefs({})
      setAtsOptIn(false)
      toast({ title: 'Agent data deleted', description: 'CVs, profile, drafts and the agent chat were removed.' })
    } catch {
      toast({ title: 'Could not delete agent data', variant: 'destructive' })
    } finally {
      setDeleting(false)
    }
  }

  // Progressive disclosure: for a user without a parsed profile the seven
  // preference rows are noise — collapse them behind one line; once a CV is
  // attached they render open (open is the initial state, user toggles win).
  const hasProfile = Boolean(profile)

  return (
    <>
      <Row
        label="Profile"
        hint={
          profile
            ? <span className="line-clamp-1">{profile.headline || 'Profile saved'} · {(profile.skills ?? []).slice(0, 8).join(' · ') || 'No skills parsed yet'}</span>
            : 'No profile yet — attach a CV in the Copilot dock\'s Apply Agent tab.'
        }
      />

      <details open={hasProfile} className="group">
        <summary className="flex cursor-pointer select-none list-none items-center justify-between gap-4 px-4 py-3 text-[13px] font-medium [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2">
            <FaChevronDown className="h-3 w-3 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
            Job preferences
          </span>
          <span className="hidden text-xs font-normal text-muted-foreground sm:block">Salary · locations · work setting · roles</span>
        </summary>
        <div className="divide-y border-t">
        {resumes.length > 0 && (
          <Row label="Default CV">
            <Select
              value={defaultResume?.id ?? ''}
              onValueChange={(id) => patch({ defaultResumeId: id }, 'cv')}
            >
              <SelectTrigger className="h-8 w-full text-xs sm:w-52" aria-label="Default CV"><SelectValue placeholder="Pick a CV" /></SelectTrigger>
              <SelectContent>
                {resumes.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    <span className="flex items-center gap-1.5"><FaFileLines className="h-3 w-3" /> {r.label}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <SavedMark on={flash === 'cv'} />
          </Row>
        )}

        <Row label="Salary expectation">
          <Input
            id="agent-salary"
            value={salary}
            onChange={(e) => setSalary(e.target.value)}
            onBlur={blurSalary}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur() } }}
            placeholder="e.g. 80k PKR"
            className="h-8 w-full text-xs sm:w-44"
            aria-label="Salary expectation"
          />
          <SavedMark on={flash === 'salary'} />
        </Row>

        <Row label="Locations">
          <Input
            id="agent-locations"
            value={locations}
            onChange={(e) => setLocations(e.target.value)}
            onBlur={blurLocations}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur() } }}
            placeholder="Islamabad, Remote"
            className="h-8 w-full text-xs sm:w-52"
            aria-label="Locations, comma separated"
          />
          <SavedMark on={flash === 'locations'} />
        </Row>

        <Row label="Work setting">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Work setting">
            {(['remote', 'hybrid_onsite', 'any'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={(prefs.remote ?? 'any') === k}
                onClick={() => chooseRemote(k)}
                className={cn(
                  chipBase,
                  (prefs.remote ?? 'any') === k ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {k === 'remote' ? 'Remote only' : k === 'hybrid_onsite' ? 'Hybrid/onsite OK' : 'Any'}
              </button>
            ))}
          </div>
          <SavedMark on={flash === 'remote'} />
        </Row>

        <Row label="Target role families" stack>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Target role families">
            {FAMILY_OPTIONS.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={(prefs.roleFamilies ?? []).includes(f.key)}
                onClick={() => toggleFamily(f.key)}
                className={cn(
                  chipBase,
                  (prefs.roleFamilies ?? []).includes(f.key) ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <SavedMark on={flash === 'families'} />
        </Row>

        {/* Tier B opt-in — honest experimental copy, one line */}
        <Row
          label={
            <span className="flex items-center gap-2.5">
              <Switch
                checked={atsOptIn}
                onCheckedChange={chooseAts}
                aria-label="Allow direct submissions to Greenhouse and Lever boards"
              />
              Direct submissions (Greenhouse &amp; Lever)
            </span>
          }
          hint="Experimental — you approve every submission. Max 5/day, fully audited."
        >
          <SavedMark on={flash === 'ats'} />
        </Row>

        <p className="px-4 py-2.5 text-xs text-muted-foreground">Changes save automatically and apply to new applications.</p>
        </div>
      </details>

      {/* danger — quiet destructive row, kept away from the preference rows */}
      <Row
          label={<span className="text-danger">Delete my agent data</span>}
          hint="Removes every CV, your profile, drafts and the agent chat. Pipeline entries stay."
          className="sm:items-center"
        >
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 border-danger/40 text-xs text-danger hover:bg-danger/10" disabled={deleting || (!profile && resumes.length === 0)}>
                {deleting ? <FaSpinner className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <FaTrashCan className="mr-1.5 h-3.5 w-3.5" />} Delete
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete all Apply Agent data?</AlertDialogTitle>
                <AlertDialogDescription>
                  Every CV file, your parsed profile, all application drafts and the agent conversation will be permanently removed. Your pipeline board and tasks are not touched. This cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={deleteAgentData}>Delete everything</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </Row>
    </>
  )
}
