'use client'

import { FaLink, FaListCheck, FaMicrophone, FaNoteSticky, FaSpinner, FaSquare, FaTrashCan } from 'react-icons/fa6'
import { useState, useRef, useEffect } from 'react'
import { useUI } from '@/lib/nav-config'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { TimePicker } from '@/components/ui/time-picker'
import { api } from '@/lib/client'
import { useToast } from '@/hooks/use-toast'

// Minimal SpeechRecognition typing
interface SpeechRecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

export function QuickCapture() {
  const captureOpen = useUI((s) => s.captureOpen)
  const captureType = useUI((s) => s.captureType)
  const setCaptureOpen = useUI((s) => s.setCaptureOpen)
  const { toast } = useToast()
  const [type, setType] = useState<'note' | 'voice' | 'url' | 'task'>('note')
  const [content, setContent] = useState('')
  const [url, setUrl] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [dueTime, setDueTime] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceSupported, setVoiceSupported] = useState(true)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)

  useEffect(() => {
    if (captureOpen) setType(captureType)
  }, [captureOpen, captureType])

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
    if (!Ctor) setVoiceSupported(false)
    return () => recognitionRef.current?.stop()
  }, [])

  const reset = () => {
    setContent('')
    setUrl('')
    setDueDate('')
    setDueTime('')
  }

  const toggleMic = () => {
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
    if (!Ctor) {
      setVoiceSupported(false)
      return
    }
    const rec = new Ctor()
    rec.continuous = true
    rec.interimResults = true
    rec.lang = 'en-US'
    rec.onresult = (e) => {
      let final = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) final += r[0].transcript
      }
      if (final) setContent((c) => (c ? `${c} ${final}` : final))
    }
    rec.onerror = () => {
      setListening(false)
      // mic permission denial or hardware failure — silence read as "broken button"
      toast({ title: 'Microphone unavailable', description: 'Check the browser permission for this site, or just type instead.', variant: 'destructive' })
    }
    rec.onend = () => setListening(false)
    recognitionRef.current = rec
    rec.start()
    setListening(true)
  }

  // inline validation: flag the empty field itself instead of a toast that
  // appears only after submit — cleared as soon as the user types again
  const [fieldError, setFieldError] = useState<string | null>(null)

  const submit = async () => {
    if (type === 'url') {
      if (!url.trim()) { setFieldError('Paste a link first'); return }
    } else if (type !== 'voice' && !content.trim()) {
      setFieldError(type === 'task' ? 'What is the task?' : 'Write something first')
      return
    }
    setFieldError(null)
    setBusy(true)
    try {
      if (type === 'url') {
        await api.post('/api/capture', { type: 'url', content: url.trim() })
      } else if (type === 'task') {
        // Compose a real instant: `date + T + time` parses in the BROWSER's
        // timezone, toISOString() pins it — the server would otherwise parse
        // the bare string as UTC and shift the time for non-UTC users.
        const due = dueDate ? new Date(`${dueDate}T${dueTime || '09:00'}:00`).toISOString() : undefined
        await api.post('/api/capture', { type: 'task', content: content.trim(), dueDate: due })
      } else {
        await api.post('/api/capture', { type, content: content.trim() })
      }
      reset()
      setCaptureOpen(false)
      toast({ title: 'Captured', description: type === 'url' ? 'Saved to your read-later queue.' : type === 'task' ? 'Task added to your plan.' : 'Note saved to your library.' })
    } catch (e) {
      toast({
        title: 'Capture failed',
        description: e instanceof Error ? e.message : 'Please try again',
        variant: 'destructive',
      })
    } finally {
      setBusy(false)
    }
  }

  const hasDraft = content.trim().length > 0 || url.trim().length > 0
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)

  const closeCapture = () => {
    recognitionRef.current?.stop()
    reset()
    setFieldError(null)
    setConfirmingDiscard(false)
    setCaptureOpen(false)
  }

  const cancelCapture = () => {
    // a dictated/typed draft shouldn't vanish on a stray click — confirm once
    if (hasDraft && !busy) {
      setConfirmingDiscard(true)
      return
    }
    closeCapture()
  }

  return (
    <Dialog open={captureOpen} onOpenChange={(open) => {
      if (!open) {
        // intercept EVERY close path (Esc, outside click, X) while a draft
        // exists — ask before throwing away what the user dictated or typed
        if (hasDraft && !busy) {
          setConfirmingDiscard(true)
          return
        }
        recognitionRef.current?.stop()
        setCaptureOpen(false)
      }
    }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Quick capture</DialogTitle>
          <DialogDescription>Capture from anywhere — it syncs across your devices.</DialogDescription>
        </DialogHeader>

        <Tabs value={type} onValueChange={(v) => setType(v as 'note' | 'voice' | 'url' | 'task')}>
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="note" className="gap-1.5"><FaNoteSticky className="h-3.5 w-3.5" /> Note</TabsTrigger>
            <TabsTrigger value="voice" className="gap-1.5"><FaMicrophone className="h-3.5 w-3.5" /> Voice</TabsTrigger>
            <TabsTrigger value="url" className="gap-1.5"><FaLink className="h-3.5 w-3.5" /> URL</TabsTrigger>
            <TabsTrigger value="task" className="gap-1.5"><FaListCheck className="h-3.5 w-3.5" /> Task</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="min-h-[120px]">
          {type === 'url' ? (
            <>
              <Input
                value={url}
                onChange={(e) => { setUrl(e.target.value); if (fieldError) setFieldError(null) }}
                placeholder="https://example.com/great-article"
                aria-label="URL to read later"
                aria-invalid={!!fieldError}
                autoFocus
              />
              {fieldError && <p className="mt-1.5 text-[11px] text-danger">{fieldError}</p>}
            </>
          ) : (
            <>
              <Textarea
                value={content}
                onChange={(e) => { setContent(e.target.value); if (fieldError) setFieldError(null) }}
                placeholder={type === 'task' ? 'e.g. Finish resume draft' : type === 'voice' ? 'Your transcript appears here — or type' : 'Write a note…'}
                className="min-h-[110px]"
                aria-label="Capture content"
                aria-invalid={!!fieldError}
                autoFocus
              />
              {fieldError && <p className="mt-1.5 text-[11px] text-danger">{fieldError}</p>}
            </>
          )}
          {type === 'task' && (
            <div className="mt-2">
              <label className="text-xs text-muted-foreground">Due date (optional)</label>
              <div className="mt-1 flex gap-2">
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="flex-1" />
                <TimePicker
                  value={dueTime}
                  onChange={setDueTime}
                  disabled={!dueDate}
                  className="flex-1 h-9"
                  ariaLabel="Due time (deadline)"
                  placeholder="due time"
                />
              </div>
              <p className="mt-1 text-[10px] text-muted-foreground">The time is when the task is DUE (its deadline).</p>
            </div>
          )}
          {type === 'voice' && (
            <div className="mt-3 flex items-center gap-3">
              <Button
                type="button"
                variant={listening ? 'destructive' : 'secondary'}
                size="sm"
                onClick={toggleMic}
                disabled={!voiceSupported}
                className="min-h-[44px]"
              >
                {listening ? <><FaSquare className="mr-1.5 h-3.5 w-3.5" /> Stop</> : <><FaMicrophone className="mr-1.5 h-3.5 w-3.5" /> Record</>}
              </Button>
              {listening && <span className="flex items-center gap-1.5 text-xs text-warning"><span className="h-2 w-2 animate-pulse rounded-full bg-warning" /> Listening…</span>}
              {!voiceSupported && <span className="text-xs text-muted-foreground">Voice input not supported here — just type instead.</span>}
              {content && (
                <Button type="button" variant="ghost" size="icon" className="ml-auto h-9 w-9" aria-label="Clear" onClick={() => setContent('')}>
                  <FaTrashCan className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={cancelCapture}>{hasDraft ? 'Discard' : 'Cancel'}</Button>
          <Button onClick={submit} disabled={busy}>
            {busy && <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" />}
            {type === 'url' ? 'Save to read later' : 'Capture'}
          </Button>
        </div>

        <AlertDialog open={confirmingDiscard} onOpenChange={setConfirmingDiscard}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Discard this capture?</AlertDialogTitle>
              <AlertDialogDescription>
                What you wrote (or dictated) so far will be lost.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep editing</AlertDialogCancel>
              <AlertDialogAction
                className="bg-danger text-white hover:bg-danger/90"
                onClick={closeCapture}
              >
                Discard
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  )
}
