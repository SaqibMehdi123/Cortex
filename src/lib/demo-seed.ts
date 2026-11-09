// ─── The Cortex demo account ────────────────────────────────────────────────
//
// One shared account ("Try the demo" on the landing and login pages) seeded
// with a believable screenful of content so a visitor can feel the loop in
// 60 seconds instead of staring at an empty workspace: a readable document
// with highlights, due flashcards, a mindmap, a goal with real progress, a
// plan, a small career pipeline and a filled candidate profile.
//
// The same account is shared by every demo visitor, so their clicks drift
// the content. /api/cron/reset-demo (vercel.json, daily) calls
// resetDemoContent() to put everything back. The login endpoint refuses to
// hand out a session when DEMO_MODE=false, so self-hosters can turn the
// surface off entirely.
//
// This module is deliberately dependency-free beyond Prisma and the Web
// Crypto password hash (no server-only imports), so `bun scripts/demo-seed.ts`
// can run it locally and the cron route can run it in production.

import { webcrypto as crypto } from 'node:crypto'
import { PrismaClient } from '@prisma/client'

export const DEMO_EMAIL = 'demo@cortex.test'
export const DEMO_PASSWORD = 'try-cortex-demo'

const enc = new TextEncoder()
const b64url = (b: Uint8Array | ArrayBuffer) =>
  b instanceof Uint8Array ? Buffer.from(b).toString('base64url') : Buffer.from(new Uint8Array(b)).toString('base64url')

async function hashPassword(pw: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const km = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 210000 }, km, 256)
  return `pbkdf2$210000$${b64url(salt)}$${b64url(bits)}`
}

// db: passed in (the cron route reuses the shared client), or created here
// for script use.
type Db = PrismaClient
function getDb(existing?: Db): Db {
  return existing ?? new PrismaClient()
}

const now = () => new Date()
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000)
const daysAhead = (d: number) => new Date(Date.now() + d * 86_400_000)

const DEMO_ARTICLE = `How to study so it sticks

Most study time is spent on the weakest technique available: rereading. It feels productive because the words get familiar, but familiarity is not memory. The page looks known, so the brain stops working, and a week later the material is gone.

A century of memory research points at two techniques that actually work, and both feel harder in the moment.

The first is retrieval practice. Instead of looking at the material again, pull it out of your head. Close the book and ask: what were the three claims? What was the evidence for the second one? Answering is the studying. Each successful retrieval strengthens the memory trace and makes the next retrieval easier, which is the opposite of rereading, where each pass makes the page easier and the recall no easier.

The second is spacing. Memory decays on a curve, and the cheapest moment to interrupt that decay is right before the memory would have faded. Reviewing today what you learned ten days ago does more good than reviewing it ten times today. The intervals grow: a day, then three, then a week, then a month. The SM-2 algorithm, the scheduler behind most spaced-repetition software, formalizes this: after every review you grade how hard the recall was, and the algorithm adjusts the next interval. Easy answers stretch the interval fast; a lapse resets it to a short one and lowers the ease factor, so the card comes back sooner and stays back until it is stable.

The two techniques compose into a loop that Cortex is built around. Read something, pull out the passages that carry the argument, and turn each one into a question. From then on the system decides when you see each question again, front-loading the hard ones and letting the easy ones drift out to weekly and monthly intervals. Ten minutes a day replaces the pre-exam panic reread, because nothing ever fully decays.

What feels wrong about this, at first, is the effort. Retrieval is slower and less pleasant than rereading, and spacing deliberately shows you material you have half forgotten, which produces a small shock of "I don't remember this". Both reactions are the technique working. The struggle to produce an answer is the moment the memory gets stronger, and the half-forgotten card is exactly the one worth reviewing.

One practical note: cards work best when they test one idea each. A card that asks "what was chapter four about?" produces a vague answer and a dishonest grade. Split it. "What is the testing effect?" and "what does a lapse do to the ease factor?" each produce a crisp answer, a clean grade, and a reliable schedule.

None of this is new. The testing effect was documented by Ebbinghaus in 1885, spacing by the same man a few years later, and the modern synthesis is settled enough that it appears in every introductory psychology textbook. What is new is that the scheduling, the part nobody does by hand, is now free.`

// A small believable mindmap: root, 3 branches, leaves.
const DEMO_NODES = [
  { id: 'n1', label: 'How learning works', x: 480, y: 300, parentId: null, color: 'indigo' },
  { id: 'n2', label: 'Retrieval practice', x: 210, y: 150, parentId: 'n1', color: 'emerald' },
  { id: 'n3', label: 'Spacing (SM-2)', x: 750, y: 150, parentId: 'n1', color: 'cyan' },
  { id: 'n4', label: 'Rereading is passive', x: 60, y: 60, parentId: 'n2', color: 'rose' },
  { id: 'n5', label: 'The struggle is the point', x: 60, y: 250, parentId: 'n2', color: 'rose' },
  { id: 'n6', label: 'Intervals grow: 1d, 3d, 7d...', x: 900, y: 60, parentId: 'n3', color: 'amber' },
  { id: 'n7', label: 'A lapse shortens the gap', x: 900, y: 250, parentId: 'n3', color: 'amber' },
]

export async function ensureDemoUser(db?: Db) {
  const conn = getDb(db)
  const hash = await hashPassword(DEMO_PASSWORD)
  const user = await conn.user.upsert({
    where: { email: DEMO_EMAIL },
    update: { passwordHash: hash, emailVerified: true },
    create: {
      email: DEMO_EMAIL,
      name: 'Demo',
      passwordHash: hash,
      emailVerified: true,
      plan: 'free',
    },
  })
  return user
}

/** Wipes and rebuilds every demo surface. Idempotent, safe to run daily. */
export async function resetDemoContent(db?: Db) {
  const conn = getDb(db)
  const user = await ensureDemoUser(conn)
  const uid = user.id

  // Wipe in dependency-safe order. ReviewLogs and Flashcards cascade from the
  // user, but explicit deletes keep the wipe readable.
  await conn.reviewLog.deleteMany({ where: { userId: uid } })
  await conn.flashcard.deleteMany({ where: { userId: uid } })
  await conn.highlight.deleteMany({ where: { userId: uid } })
  await conn.mindMap.deleteMany({ where: { userId: uid } })
  await conn.readingSession.deleteMany({ where: { userId: uid } })
  await conn.focusSession.deleteMany({ where: { userId: uid } })
  await conn.task.deleteMany({ where: { userId: uid } })
  await conn.milestone.deleteMany({ where: { userId: uid } })
  await conn.plan.deleteMany({ where: { userId: uid } })
  await conn.goal.deleteMany({ where: { userId: uid } })
  await conn.opportunity.deleteMany({ where: { userId: uid } })
  await conn.jobListing.deleteMany({ where: { userId: uid } })
  await conn.newsArticle.deleteMany({ where: { userId: uid } })
  await conn.paper.deleteMany({ where: { userId: uid } })
  await conn.scholarship.deleteMany({ where: { userId: uid } })
  await conn.document.deleteMany({ where: { userId: uid } })

  // ── Library: one readable article + highlights + cards ──────────────
  const doc = await conn.document.create({
    data: {
      userId: uid,
      title: 'How to study so it sticks',
      author: 'Cortex demo',
      type: 'article',
      source: 'pasted text',
      content: DEMO_ARTICLE,
      status: 'reading',
      progress: 40,
      summary:
        'Rereading feels productive and is not. Retrieval practice and spaced review (SM-2) are the two techniques the evidence actually supports, and they compose into a ten-minute daily loop.',
      takeaways: JSON.stringify([
        'Retrieval beats rereading: producing an answer is the studying',
        'Review right before forgetting; intervals grow 1d, 3d, 7d, then a month',
        'A lapse shortens the gap, so half-forgotten cards come back sooner',
        'One idea per card, or grades stop meaning anything',
      ]),
      lastReadAt: daysAgo(1),
      createdAt: daysAgo(6),
    },
  })

  const h1 = await conn.highlight.create({
    data: {
      userId: uid,
      documentId: doc.id,
      text: 'Instead of looking at the material again, pull it out of your head.',
      color: 'yellow',
      position: 320,
      createdAt: daysAgo(5),
    },
  })
  const h2 = await conn.highlight.create({
    data: {
      userId: uid,
      documentId: doc.id,
      text: 'The cheapest moment to interrupt that decay is right before the memory would have faded.',
      color: 'green',
      position: 900,
      createdAt: daysAgo(5),
    },
  })
  await conn.highlight.create({
    data: {
      userId: uid,
      documentId: doc.id,
      text: 'A card that asks "what was chapter four about?" produces a vague answer and a dishonest grade.',
      color: 'blue',
      position: 1750,
      createdAt: daysAgo(4),
    },
  })

  await conn.flashcard.createMany({
    data: [
      { userId: uid, front: 'What is retrieval practice?', back: 'Pulling the answer out of your head instead of rereading; the act of producing it strengthens the trace.', documentId: doc.id, highlightId: h1.id, ease: 2.5, interval: 1, repetitions: 1, dueAt: now() },
      { userId: uid, front: 'When is the best moment for a spaced review?', back: 'Right before the memory would have faded.', documentId: doc.id, highlightId: h2.id, ease: 2.5, interval: 0, repetitions: 0, dueAt: now() },
      { userId: uid, front: 'What does SM-2 do after a lapse?', back: 'Resets the interval to a short one and lowers the ease factor, so the card returns sooner until stable.', documentId: doc.id, ease: 2.36, interval: 3, repetitions: 2, dueAt: daysAhead(2) },
      { userId: uid, front: 'Why is one idea per card a rule?', back: 'Vague answers get dishonest grades, and the schedule stops matching reality.', documentId: doc.id, ease: 2.6, interval: 6, repetitions: 3, dueAt: daysAhead(5) },
      { userId: uid, front: 'Who first documented the testing effect?', back: 'Hermann Ebbinghaus, 1885.', documentId: doc.id, ease: 2.8, interval: 9, repetitions: 4, dueAt: daysAhead(9) },
    ],
  })

  await conn.mindMap.create({
    data: {
      userId: uid,
      title: 'How learning works',
      nodes: JSON.stringify(DEMO_NODES),
      createdAt: daysAgo(4),
    },
  })

  // ── Goals, milestones, tasks, plans ─────────────────────────────────
  const goal = await conn.goal.create({
    data: {
      userId: uid,
      title: 'Read 12 papers this quarter',
      description: 'Keep up with the reading list without the pre-exam panic reread.',
      category: 'learning',
      deadline: daysAhead(40),
      color: 'emerald',
      createdAt: daysAgo(20),
    },
  })
  const m1 = await conn.milestone.create({
    data: { userId: uid, goalId: goal.id, title: 'Papers 1 to 4', done: true, completedAt: daysAgo(9), order: 0 },
  })
  await conn.milestone.create({ data: { userId: uid, goalId: goal.id, title: 'Papers 5 to 8', done: false, order: 1 } })

  const t1 = await conn.task.create({
    data: { userId: uid, goalId: goal.id, milestoneId: m1.id, title: 'Read "Scaling Laws for Precision"', status: 'doing', priority: 'high', dueDate: now(), estimate: 45, order: 0 },
  })
  await conn.task.create({
    data: { userId: uid, goalId: goal.id, milestoneId: m1.id, title: 'Summarize it into five takeaways', status: 'todo', priority: 'med', dueDate: daysAhead(1), estimate: 20, order: 1 },
  })
  await conn.task.create({
    data: { userId: uid, title: 'Review due flashcards', status: 'done', priority: 'med', estimate: 10, completedAt: daysAgo(1), order: 2 },
  })

  const week = await conn.plan.create({
    data: { userId: uid, goalId: goal.id, timeframe: 'week', title: 'This week: finish paper 5', startDate: daysAgo(2), endDate: daysAhead(5), createdAt: daysAgo(2) },
  })
  await conn.plan.create({ data: { userId: uid, parentId: week.id, goalId: goal.id, timeframe: 'day', title: 'Tue: read method section', done: true } })
  await conn.plan.create({ data: { userId: uid, parentId: week.id, goalId: goal.id, timeframe: 'day', title: 'Wed: write the summary' } })

  // ── Career: pipeline + a filled profile for the apply agent ─────────
  await conn.opportunity.createMany({
    data: [
      { userId: uid, company: 'Stripe', role: 'Software Engineer, Payments', type: 'job', status: 'applied', source: 'Discover', url: 'https://stripe.example/careers/1', nextAction: 'Check status on Friday', updatedAt: daysAgo(6), createdAt: daysAgo(9) },
      { userId: uid, company: 'Google', role: 'STEP Intern', type: 'internship', status: 'saved', source: 'Discover', url: 'https://google.example/careers/1', deadline: daysAhead(4), createdAt: daysAgo(3) },
      { userId: uid, company: 'Anthropic', role: 'Research Engineer', type: 'job', status: 'saved', source: 'Discover', url: 'https://anthropic.example/careers/1', nextAction: 'Tailor the cover letter', createdAt: daysAgo(1) },
    ],
  })

  await conn.candidateProfile.upsert({
    where: { userId: uid },
    update: {},
    create: {
      userId: uid,
      headline: 'Final-year CS student, full stack + ML coursework',
      summary: 'Built full stack web apps in Next.js and Flask; comfortable with TypeScript, Python, SQL. Looking for internships and research assistant roles.',
      skills: ['TypeScript', 'React', 'Next.js', 'Python', 'Flask', 'SQL', 'Prisma', 'Git'],
      experience: [
        {
          company: 'University HCI Lab',
          title: 'Research Assistant',
          start: '2025-02',
          end: null,
          current: true,
          bullets: ['Built the participant-facing dashboard in React', 'Ran two usability studies and wrote up results'],
        },
      ],
      education: [{ school: 'University of Karachi', degree: 'BS Computer Science', start: '2022', end: '2026' }],
      links: { github: 'https://github.com/demo', portfolio: null },
      workAuth: 'Needs sponsorship',
      prefs: { roleFamilies: ['engineering', 'research'], locations: ['Remote', 'Karachi'], remote: true, types: ['internship', 'job'] },
    },
  })

  // ── Radar content, with fresh fetch stamps so auto-sync stays quiet ──
  await conn.newsArticle.createMany({
    data: [
      { userId: uid, title: 'OpenAI ships GPT-5.2 with a native memory graph', source: 'OpenAI', url: 'https://openai.com/demo-1', summary: 'The model keeps a long-lived structured memory instead of a context dump.', category: 'company', publishedAt: daysAgo(0), read: false },
      { userId: uid, title: 'Anthropic research: sparse autoencoders at scale', source: 'Anthropic', url: 'https://anthropic.com/demo-1', summary: 'Interpretability work scales to production-size models.', category: 'research', publishedAt: daysAgo(0), read: false },
      { userId: uid, title: 'Hugging Face release note: transformers v4.51', source: 'Hugging Face', url: 'https://huggingface.co/demo-1', summary: 'Faster tokenizers and a unified quantization API.', category: 'company', publishedAt: daysAgo(1), read: false },
      { userId: uid, title: 'Import AI 320: evals, agents, and policy', source: 'Import AI', url: 'https://jack-clark.net/demo-1', summary: 'This week: agentic evals get honest, policy catches up.', category: 'newsletter', publishedAt: daysAgo(2), read: true },
    ],
  })
  await conn.paper.createMany({
    data: [
      { userId: uid, arxivId: '2505.10001', title: 'Scaling Laws for Precision', authors: 'A. Author, B. Author', abstract: 'How much precision can you trade away before scaling breaks?', url: 'https://arxiv.org/abs/2505.10001', pdfUrl: 'https://arxiv.org/pdf/2505.10001', source: 'arxiv', upvotes: 98, publishedAt: daysAgo(0) },
      { userId: uid, arxivId: '2505.10002', title: 'Attention Is All You Need, Revisited', authors: 'C. Author', abstract: 'A modern rederivation of the transformer with today\u2019s hardware constraints.', url: 'https://arxiv.org/abs/2505.10002', pdfUrl: 'https://arxiv.org/pdf/2505.10002', source: 'huggingface', upvotes: 61, publishedAt: daysAgo(1) },
      { userId: uid, arxivId: '2505.10003', title: 'Sparse Mixture-of-Experts at the Edge', authors: 'D. Author, E. Author', abstract: 'Running MoE models on consumer hardware.', url: 'https://arxiv.org/abs/2505.10003', pdfUrl: 'https://arxiv.org/pdf/2505.10003', source: 'arxiv', upvotes: 44, publishedAt: daysAgo(2) },
    ],
  })
  await conn.jobListing.createMany({
    data: [
      { userId: uid, company: 'Stripe', role: 'Software Engineer, Payments', roleFamily: 'engineering', type: 'job', location: 'Karachi', source: 'LinkedIn', url: 'https://stripe.example/1', matchScore: 82 },
      { userId: uid, company: 'Anthropic', role: 'Research Engineer', roleFamily: 'research', type: 'job', location: 'Remote', source: 'Greenhouse', url: 'https://anthropic.example/2', matchScore: 76 },
      { userId: uid, company: 'Linear', role: 'Product Engineer', roleFamily: 'product', type: 'job', location: 'Remote', source: 'Lever', url: 'https://linear.example/1', matchScore: 65 },
      { userId: uid, company: 'OpenAI', role: 'Residency', roleFamily: 'research', type: 'internship', location: 'SF', source: 'Careers', url: 'https://openai.example/1', matchScore: 58 },
    ],
  })
  await conn.scholarship.createMany({
    data: [
      { userId: uid, title: 'DAAD EPOS Masters Scholarship', provider: 'DAAD', url: 'https://daad.example/1', level: 'masters', kind: 'scholarship', country: 'Germany', funding: 'Fully funded', summary: 'Development-related postgraduate courses, full funding.', source: 'scholarshipscorner' },
      { userId: uid, title: 'ETH Excellence PhD Fellowship', provider: 'ETH Zürich', url: 'https://eth.example/1', level: 'phd', kind: 'scholarship', country: 'Switzerland', funding: 'Full stipend', summary: 'Competitive fellowship for doctoral students.', source: 'scholarshipscorner' },
    ],
  })

  // ── A little history so analytics has something to draw ─────────────
  await conn.readingSession.createMany({
    data: [
      { userId: uid, documentId: doc.id, minutes: 34, day: daysAgo(1) },
      { userId: uid, documentId: doc.id, minutes: 22, day: daysAgo(2) },
      { userId: uid, documentId: doc.id, minutes: 41, day: daysAgo(4) },
    ],
  })
  await conn.focusSession.create({
    data: { userId: uid, taskId: t1.id, goalId: goal.id, minutes: 25, startedAt: daysAgo(1), endedAt: new Date(Date.now() - 86_400_000 + 25 * 60_000) },
  })

  await conn.user.update({
    where: { id: uid },
    data: {
      lastNewsFetchAt: now(),
      lastPapersFetchAt: now(),
      lastJobsFetchAt: now(),
      lastScholarshipsFetchAt: now(),
    },
  })

  return user
}
