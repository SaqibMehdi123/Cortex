'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { FaSpinner, FaArrowRight } from 'react-icons/fa6'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { api } from '@/lib/client'

// One click into the shared demo workspace. The server checks DEMO_MODE,
// rate limits, and whether the demo account is seeded; this component only
// handles the three outcomes the visitor can act on.
export function DemoButton({
  className,
  children,
}: {
  className?: string
  children?: React.ReactNode
}) {
  const router = useRouter()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)

  async function enter() {
    if (busy) return
    setBusy(true)
    try {
      await api.post('/api/auth/demo')
      router.replace('/app')
      router.refresh()
    } catch (err) {
      toast({
        title: 'Demo unavailable',
        description: err instanceof Error ? err.message : 'Try again shortly.',
      })
      setBusy(false)
    }
  }

  return (
    <Button variant="outline" onClick={enter} disabled={busy} className={className}>
      {busy ? <FaSpinner className="mr-1.5 h-4 w-4 animate-spin" /> : <FaArrowRight className="mr-1.5 h-4 w-4" />}
      {children ?? 'Try the demo'}
    </Button>
  )
}
