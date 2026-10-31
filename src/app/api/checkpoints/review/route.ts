import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { schedule, type Grade } from '@/lib/sm2'
import { getSessionUser, unauthorized } from '@/lib/auth-server'

// POST /api/checkpoints/review — grade one memory checkpoint with SM-2
// scheduling (the Retention Engine's review endpoint; mirrors
// /api/flashcards/review).
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser()
    if (!user) return unauthorized()

    const body = await req.json()
    const { checkpointId, grade } = body
    if (!checkpointId || !['again', 'hard', 'good', 'easy'].includes(grade)) {
      return NextResponse.json({ error: 'checkpointId and valid grade required' }, { status: 400 })
    }

    const checkpoint = await db.documentCheckpoint.findFirst({
      where: { id: checkpointId, userId: user.id },
    })
    if (!checkpoint) return NextResponse.json({ error: 'Checkpoint not found' }, { status: 404 })

    const next = schedule(
      { ease: checkpoint.ease, interval: checkpoint.interval, repetitions: checkpoint.repetitions, lapses: checkpoint.lapses },
      grade as Grade
    )

    const updated = await db.documentCheckpoint.update({
      where: { id: checkpointId },
      data: {
        ease: next.ease,
        interval: next.interval,
        repetitions: next.repetitions,
        lapses: next.lapses,
        dueAt: next.dueAt,
        lastReviewedAt: next.lastReviewedAt,
      },
    })

    return NextResponse.json({ checkpoint: updated })
  } catch (e) {
    console.error('POST /api/checkpoints/review error', e)
    return NextResponse.json({ error: 'Failed to record review' }, { status: 500 })
  }
}
