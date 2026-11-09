// Screenshot seed: tops up the QA account with everything the README
// screenshots need (flashcards + review logs, highlights, a mindmap, a plan
// tree, reading/focus sessions, a real PDF for the reader). Run AFTER
// qa-seed.mjs, qa-seed-library.mjs and qa-seed-extra.mjs.
// Run: DATABASE_URL=postgresql://cortex:cortex@localhost:54329/cortex node scripts/qa-seed-shots.mjs
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()
const user = await db.user.findUnique({ where: { email: 'qa@cortex.test' } })
if (!user) { console.error('run scripts/qa-seed.mjs first'); process.exit(1) }

const daysAgo = (d) => new Date(now() - d * 86_400_000)
const hoursAgo = (h) => new Date(now() - h * 3_600_000)
function now() { return Date.now() }
const dayAt = (d, h) => { const t = new Date(now() - d * 86_400_000); t.setHours(h, 0, 0, 0); return t }

// ── the paper the reader, highlights and mindmap all point at ──────────
const doc = await db.document.findFirst({ where: { userId: user.id, title: 'Attention Is All You Need' } })
if (!doc) { console.error('run scripts/qa-seed-library.mjs first'); process.exit(1) }

const paperText = [
  'Abstract',
  'The dominant sequence transduction models are based on recurrent or convolutional networks. We propose a new architecture, the Transformer, which dispenses with recurrence and convolutions entirely and relies solely on attention mechanisms. On two machine translation tasks these models reach new state of the art quality while being far more parallel to train.',
  '1 Introduction',
  'Recurrent networks process tokens one at a time, which limits parallelism inside a training example and makes long range dependencies costly to carry. Attention has always been part of the encoder decoder stack, but until now it sat between a recurrent backbone.',
  '2 Background',
  'Self attention connects all positions of a single sequence with a constant number of sequentially executed steps. Convolutional models need O(k) steps to relate distant positions, self attention needs one.',
  '3 Model architecture',
  'The stack repeats a block built from multi head self attention and a position wise feed forward network, each wrapped in a residual connection with layer normalization. Positional encodings inject order information, since the attention itself is permutation invariant.',
  '3.2 Scaled dot product attention',
  'Queries and keys of dimension dk are dotted, scaled by 1 over sqrt(dk), passed through a softmax and multiplied by the values. The scaling keeps the softmax gradients healthy for the large key dimensions used in practice.',
  '4 Experiments',
  'On WMT 2014 English to German the big model reaches 28.4 BLEU, and 41.8 BLEU on English to French, training in under four days on eight GPUs.',
].join('\n\n')

const updatedDoc = await db.document.update({
  where: { id: doc.id },
  data: {
    content: paperText,
    filePath: `${doc.id}.pdf`,
    fileName: 'attention-is-all-you-need.pdf',
    fileSize: 238_000,
    pageCount: 4,
    source: 'arxiv.org/pdf/1706.03762',
  },
})

// ── highlights on that paper (the highlight → flashcard loop) ──────────
await db.highlight.deleteMany({ where: { userId: user.id } })
const hl = await db.highlight.createMany({
  data: [
    { userId: user.id, documentId: doc.id, color: 'yellow', position: 220, text: 'relies solely on attention mechanisms', note: 'the whole paper in six words' },
    { userId: user.id, documentId: doc.id, color: 'green', position: 640, text: 'Attention has always been part of the encoder decoder stack, but until now it sat between a recurrent backbone.' },
    { userId: user.id, documentId: doc.id, color: 'blue', position: 1080, text: 'The scaling keeps the softmax gradients healthy for the large key dimensions used in practice.' },
  ],
})
const highlights = await db.highlight.findMany({ where: { userId: user.id }, orderBy: { position: 'asc' } })

// ── flashcards: two due now, two scheduled, one resting ─────────────────
await db.reviewLog.deleteMany({ where: { userId: user.id } })
await db.flashcard.deleteMany({ where: { userId: user.id } })
const cards = await db.$transaction([
  db.flashcard.create({ data: { userId: user.id, documentId: doc.id, highlightId: highlights[0].id, front: 'What architecture component did the Transformer remove entirely?', back: 'Recurrence and convolutions: it relies solely on attention mechanisms.', ease: 2.5, interval: 0, repetitions: 0, dueAt: hoursAgo(2) } }),
  db.flashcard.create({ data: { userId: user.id, documentId: doc.id, highlightId: highlights[2].id, front: 'Why is the dot product scaled by 1/sqrt(dk)?', back: 'It keeps the softmax gradients healthy for large key dimensions.', ease: 2.36, interval: 0, repetitions: 1, lapses: 1, dueAt: hoursAgo(1) } }),
  db.flashcard.create({ data: { userId: user.id, documentId: doc.id, front: 'Why is self attention faster to train than recurrence?', back: 'All positions connect in a constant number of sequential steps, so the training step is far more parallel.', ease: 2.5, interval: 4, repetitions: 2, dueAt: daysAgo(-4) } }),
  db.flashcard.create({ data: { userId: user.id, documentId: doc.id, front: 'What injects word order into the Transformer?', back: 'Positional encodings, because attention itself is permutation invariant.', ease: 2.8, interval: 9, repetitions: 4, dueAt: daysAgo(-9) } }),
  db.flashcard.create({ data: { userId: user.id, documentId: doc.id, front: 'BLEU scores of the big Transformer on WMT14 en-de and en-fr?', back: '28.4 on English to German, 41.8 on English to French.', ease: 2.92, interval: 21, repetitions: 6, dueAt: daysAgo(-21) } }),
  db.flashcard.create({ data: { userId: user.id, front: 'What does the residual connection wrap in the encoder block?', back: 'Multi head self attention and the position wise feed forward network, each followed by layer normalization.', ease: 2.5, interval: 6, repetitions: 3, dueAt: daysAgo(-6) } }),
])

// review logs across the past week (feeds the analytics cards chart)
const reviews = []
for (let d = 6; d >= 1; d--) {
  const n = 3 + ((d * 7) % 5)
  for (let i = 0; i < n; i++) {
    reviews.push({ userId: user.id, flashcardId: cards[(d + i) % cards.length].id, grade: ['again', 'hard', 'good', 'good', 'easy'][(d + i) % 5], reviewedAt: dayAt(d, 8 + i) })
  }
}
for (let i = 0; i < 4; i++) {
  reviews.push({ userId: user.id, flashcardId: cards[i].id, grade: 'good', reviewedAt: hoursAgo(3 - i) })
}
await db.reviewLog.createMany({ data: reviews })

// ── mindmap for the same paper (horizontal tree, picker palette colors) ──
await db.mindMap.deleteMany({ where: { userId: user.id } })
const N = (id, label, x, y, parentId, color) => ({ id, label, x, y, parentId, color })
await db.mindMap.create({
  data: {
    userId: user.id,
    title: 'Attention Is All You Need',
    sourceDocId: doc.id,
    nodes: JSON.stringify([
      N('n1', 'Attention Is All You Need', 100, 258, null, 'teal'),
      N('n2', 'Encoder stack', 340, 130, 'n1', 'indigo'),
      N('n3', 'Scaled dot product', 580, 70, 'n2', 'zinc'),
      N('n4', 'Multi head attention', 580, 190, 'n2', 'zinc'),
      N('n5', 'Decoder stack', 340, 400, 'n1', 'violet'),
      N('n6', 'Masked self attention', 580, 340, 'n5', 'zinc'),
      N('n7', 'Cross attention', 580, 460, 'n5', 'zinc'),
      N('n8', 'Positional encoding', 340, 545, 'n1', 'amber'),
      N('n9', 'Sinusoidal', 580, 545, 'n8', 'zinc'),
      N('n10', 'Results', 340, 660, 'n1', 'emerald'),
      N('n11', '28.4 BLEU, en-de', 580, 620, 'n10', 'zinc'),
      N('n12', '41.8 BLEU, en-fr', 580, 700, 'n10', 'zinc'),
    ]),
  },
})

// ── plan tree year → quarter → month → week → day, linked to the goal ──
await db.plan.deleteMany({ where: { userId: user.id } })
const goal = await db.goal.findFirst({ where: { userId: user.id } })
const year = await db.plan.create({ data: { userId: user.id, timeframe: 'year', title: 'Become an ML/DL architect', goalId: goal?.id, startDate: dayAt(45, 9), endDate: dayAt(-320, 9) } })
const q = await db.plan.create({ data: { userId: user.id, timeframe: 'quarter', title: 'Q4: foundations', parentId: year.id } })
const m = await db.plan.create({ data: { userId: user.id, timeframe: 'month', title: 'November: attention deep dive', parentId: q.id } })
const w = await db.plan.create({ data: { userId: user.id, timeframe: 'week', title: 'Week 46: transformers from scratch', parentId: m.id } })
await db.plan.create({ data: { userId: user.id, timeframe: 'day', title: 'Today: finish section 3.2 notes', parentId: w.id } })

// tasks: some on the plan kanban, some done today/yesterday (analytics)
await db.task.updateMany({ where: { userId: user.id }, data: { planId: null } })
const kanbanTasks = [
  ['Summarize section 3.2 in my own words', 'todo', 'high'],
  ['Reimplement attention in a notebook', 'doing', 'high'],
  ['Compare against the convolution baseline', 'todo', 'med'],
]
await db.task.create({ data: { userId: user.id, title: kanbanTasks[0][0], status: kanbanTasks[0][1], priority: kanbanTasks[0][2], planId: w.id, estimate: 45, dueDate: dayAt(0, 12) } })
await db.task.create({ data: { userId: user.id, title: kanbanTasks[1][0], status: kanbanTasks[1][1], priority: kanbanTasks[1][2], planId: w.id, estimate: 90 } })
await db.task.create({ data: { userId: user.id, title: kanbanTasks[2][0], status: kanbanTasks[2][1], priority: kanbanTasks[2][2], planId: w.id, estimate: 60 } })
const doneTitles = ['Read section 3.1', 'List the papers citing this one', 'Set up the notebook skeleton', 'Skim the appendix tables', 'Collect evaluation metrics', 'Write the daily digest']
for (let i = 0; i < doneTitles.length; i++) {
  await db.task.create({ data: { userId: user.id, title: doneTitles[i], status: 'done', priority: 'med', estimate: 30, dueDate: dayAt(i % 3, 15), completedAt: dayAt(i % 3, 16) } })
}

// ── reading + focus sessions across the past week (analytics charts) ──
await db.readingSession.deleteMany({ where: { userId: user.id } })
await db.focusSession.deleteMany({ where: { userId: user.id } })
const doc2 = await db.document.findFirst({ where: { userId: user.id, title: 'The Almanack of Naval Ravikant' } })
const rs = []
for (let d = 6; d >= 0; d--) {
  rs.push({ userId: user.id, documentId: doc.id, minutes: 22 + ((d * 13) % 38), day: dayAt(d, 9) })
  if (d % 2 === 0) rs.push({ userId: user.id, documentId: doc2.id, minutes: 15 + ((d * 7) % 25), day: dayAt(d, 21) })
}
await db.readingSession.createMany({ data: rs })
const fs = []
for (let d = 6; d >= 0; d--) {
  const n = 1 + ((d * 5) % 3)
  for (let i = 0; i < n; i++) {
    const started = dayAt(d, 10 + i * 3)
    fs.push({ userId: user.id, minutes: 25, startedAt: started, endedAt: new Date(started.getTime() + 25 * 60_000) })
  }
}
await db.focusSession.createMany({ data: fs })

console.log('shot seed done:', {
  doc: updatedDoc.id,
  highlights: highlights.length,
  cards: cards.length,
  reviews: reviews.length,
  plan: year.title,
})
await db.$disconnect()
