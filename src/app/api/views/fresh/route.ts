import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser, unauthorized } from '@/lib/auth-server'

// GET /api/views/fresh — what changed since the user last LOOKED at each
// radar view. Powers the sidebar "new since your last visit" badges, the
// Career "best new match" hero and the weekly reading ring.
//
// "New" = rows created/fetched after the view's last-visit timestamp (a null
// timestamp — first ever visit — falls back to the last 24h so a fresh
// account isn't greeted with a 400-item badge). A visit is stamped by POST
// { view } when the view mounts, so the badge clears itself on open.
export async function GET() {
  try {
    const user = await getSessionUser()
    if (!user) return unauthorized()

    // getSessionUser() returns the narrow session shape — fetch the two
    // view-visit timestamps explicitly.
    const row = await db.user.findUnique({
      where: { id: user.id },
      select: { lastNewsViewAt: true, lastCareerViewAt: true },
    })
    const newsViewAt = row?.lastNewsViewAt ?? null
    const careerViewAt = row?.lastCareerViewAt ?? null

    const dayAgo = new Date(Date.now() - 24 * 3600 * 1000)
    const newsSince = newsViewAt ?? dayAgo
    const careerSince = careerViewAt ?? dayAgo

    // Week start for the reading ring: last Monday 00:00 UTC — close enough
    // to the user's local Monday for a motivational counter, and TZ-proof.
    const now = new Date()
    const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7))

    const [newsCount, newListings, newOpportunities, bestMatch, opens] = await Promise.all([
      db.newsArticle.count({ where: { userId: user.id, createdAt: { gt: newsSince } } }),
      db.jobListing.count({ where: { userId: user.id, fetchedAt: { gt: careerSince } } }),
      db.opportunity.count({ where: { userId: user.id, createdAt: { gt: careerSince } } }),
      db.jobListing.findFirst({
        where: { userId: user.id, matchScore: { not: null }, saved: false },
        orderBy: [{ matchScore: 'desc' }, { matchRunAt: 'desc' }],
        select: {
          id: true, company: true, role: true, url: true, location: true, type: true,
          matchScore: true, matchWhy: true, matchRunAt: true, fetchedAt: true,
        },
      }),
      db.contentOpen.count({ where: { userId: user.id, createdAt: { gte: monday } } }),
    ])

    return NextResponse.json({
      news: { lastViewAt: newsViewAt?.toISOString() ?? null, newCount: Math.min(newsCount, 99) },
      career: {
        lastViewAt: careerViewAt?.toISOString() ?? null,
        newCount: Math.min(newListings + newOpportunities, 99),
        bestMatch: bestMatch
          ? {
              id: bestMatch.id,
              company: bestMatch.company,
              role: bestMatch.role,
              url: bestMatch.url,
              location: bestMatch.location,
              type: bestMatch.type,
              matchScore: bestMatch.matchScore,
              matchWhy: bestMatch.matchWhy,
              matchRunAt: bestMatch.matchRunAt?.toISOString() ?? null,
              isNew: bestMatch.fetchedAt > careerSince,
            }
          : null,
      },
      week: { opens, target: 5 },
    })
  } catch (e) {
    console.error('GET /api/views/fresh error', e)
    return NextResponse.json({ error: 'Failed to load fresh counts' }, { status: 500 })
  }
}

// POST /api/views/fresh — two bookkeeping writes:
//   { view: 'news' | 'career' }            → stamp the view's last-visit time
//   { kind, refId? }                        → log one content open (weekly ring)
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser()
    if (!user) return unauthorized()

    const body = await req.json().catch(() => ({}))

    if (body.view === 'news' || body.view === 'career') {
      const data = body.view === 'news' ? { lastNewsViewAt: new Date() } : { lastCareerViewAt: new Date() }
      await db.user.update({ where: { id: user.id }, data })
      return NextResponse.json({ ok: true })
    }

    const KINDS = ['news', 'paper', 'scholarship', 'listing']
    if (typeof body.kind === 'string' && KINDS.includes(body.kind)) {
      await db.contentOpen.create({
        data: {
          userId: user.id,
          kind: body.kind,
          refId: typeof body.refId === 'string' ? body.refId.slice(0, 64) : null,
        },
      })
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: 'Nothing to record' }, { status: 400 })
  } catch (e) {
    console.error('POST /api/views/fresh error', e)
    return NextResponse.json({ error: 'Failed to record' }, { status: 500 })
  }
}
