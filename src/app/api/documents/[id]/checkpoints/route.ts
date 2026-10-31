import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { createAI, isAiUpstreamError } from '@/lib/ai'
import { getSessionUser, unauthorized } from '@/lib/auth-server'
import { guardUsage, isActivePro, limitMessage, usageFields } from '@/lib/entitlements'
import { docRetention, firstDue } from '@/lib/checkpoints'

// Long AI generations must not hit the default serverless timeout (Vercel Hobby caps at 60 s).
export const maxDuration = 60

// GET /api/documents/[id]/checkpoints — the document's memory checkpoints
// plus its computed retention health. Degrades to an empty list when the
// table has not been pushed yet (first deploy ordering).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSessionUser()
    if (!user) return unauthorized()

    const { id } = await params
    const document = await db.document.findFirst({
      where: { id, userId: user.id },
      select: { id: true, checkpointsGeneratedAt: true },
    })
    if (!document) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    let rows: Awaited<ReturnType<typeof db.documentCheckpoint.findMany>> = []
    try {
      rows = await db.documentCheckpoint.findMany({
        where: { documentId: id, userId: user.id },
        orderBy: { order: 'asc' },
      })
    } catch {
      // table not pushed yet — empty until the next deploy heals it
    }

    const retention = docRetention(rows.map((r) => r.dueAt))
    return NextResponse.json({
      checkpoints: rows,
      generatedAt: document.checkpointsGeneratedAt,
      health: retention.health,
      dueCount: retention.dueCount,
      nextDueAt: retention.nextDueAt?.toISOString() ?? null,
    })
  } catch (e) {
    console.error('GET /api/documents/[id]/checkpoints error', e)
    return NextResponse.json({ error: 'Failed to load checkpoints' }, { status: 500 })
  }
}

// POST /api/documents/[id]/checkpoints — distill the document into 3-5 memory
// checkpoints with one recall question each (the Retention Engine). Source
// material, in order of reliability: the user's own highlights (already
// hand-picked), otherwise the extracted text. Regenerating replaces the old
// set and restarts the schedule.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSessionUser()
    if (!user) return unauthorized()

    const { id } = await params
    const document = await db.document.findFirst({ where: { id, userId: user.id } })
    if (!document) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const highlights = await db.highlight.findMany({
      where: { documentId: id, userId: user.id },
      orderBy: { createdAt: 'asc' },
      take: 12,
      select: { text: true, note: true },
    })
    const content = document.content?.slice(0, 14000) ?? ''
    if (!content && highlights.length === 0) {
      return NextResponse.json(
        { error: 'Nothing to distill yet — this document has no extracted text and no highlights. Read a page or highlight a passage first.' },
        { status: 422 }
      )
    }

    // Free plan: 10 checkpoint generations/month (reviews are always free).
    const verdict = await guardUsage(user.id, 'checkpoints', isActivePro(user))
    if (!verdict.allowed) {
      return NextResponse.json(
        { error: limitMessage('checkpoints', verdict.limit), ...usageFields('checkpoints', verdict) },
        { status: 402 }
      )
    }

    const sourceBlock =
      highlights.length >= 3
        ? `The reader's own highlights from "${document.title}" (already hand-picked as important):\n${highlights
            .map((h, i) => `${i + 1}. ${h.text.slice(0, 400)}`)
            .join('\n')}`
        : `Text of "${document.title}":\n${content}`

    const ai = await createAI()
    const completion = await ai.chat.completions.create({
      messages: [
        {
          role: 'system',
          content:
            'You power a memory system: you distill reading material into "checkpoints" — the few passages that carry the argument, each with one recall question. ' +
            'Return ONLY valid JSON: {"checkpoints": [{"passage": string, "question": string, "answer": string}]} with 3 to 5 items. ' +
            'Rules: passage = the key sentence, condensed to at most 280 characters, close to the author\'s wording; ' +
            'question = tests recall of the IDEA (why/what/how), never trivia like names or numbers unless they are the point; ' +
            'answer = at most 200 characters. No markdown fences.',
        },
        { role: 'user', content: sourceBlock },
      ],
      thinking: { type: 'disabled' },
    })

    let raw = (completion.choices[0]?.message?.content ?? '').replace(/```json|```/g, '').trim()
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    if (start === -1 || end === -1) throw new Error('bad AI response')
    const parsed = JSON.parse(raw.slice(start, end + 1))

    const items = (Array.isArray(parsed.checkpoints) ? parsed.checkpoints : [])
      .map((c: { passage?: unknown; question?: unknown; answer?: unknown }) => ({
        passage: typeof c.passage === 'string' ? c.passage.trim().slice(0, 600) : '',
        question: typeof c.question === 'string' ? c.question.trim().slice(0, 400) : '',
        answer: typeof c.answer === 'string' ? c.answer.trim().slice(0, 400) || null : null,
      }))
      .filter((c: { passage: string; question: string }) => c.passage && c.question)
      .slice(0, 5)

    if (items.length === 0) throw new Error('AI returned no usable checkpoints')

    const due = firstDue()
    const results = await db.$transaction([
      db.documentCheckpoint.deleteMany({ where: { documentId: id, userId: user.id } }),
      ...items.map((c: { passage: string; question: string; answer: string | null }, i: number) =>
        db.documentCheckpoint.create({
          data: {
            userId: user.id,
            documentId: id,
            order: i,
            passage: c.passage,
            question: c.question,
            answer: c.answer,
            dueAt: due,
          },
        })
      ),
      db.document.update({ where: { id }, data: { checkpointsGeneratedAt: new Date() } }),
    ])

    const rows = results.slice(1, 1 + items.length) as Awaited<ReturnType<typeof db.documentCheckpoint.findMany>>
    return NextResponse.json({ checkpoints: rows })
  } catch (e) {
    console.error('POST /api/documents/[id]/checkpoints error', e)
    if (isAiUpstreamError(e)) return NextResponse.json({ error: e.message }, { status: 502 })
    return NextResponse.json({ error: 'Checkpoint generation failed. Please try again.' }, { status: 500 })
  }
}
