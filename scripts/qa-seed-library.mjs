// Adds documents + shelves to the QA database so the Library view can be
// screenshotted with real content (shelf row, cover stacks, arrows).
// Run: DATABASE_URL=postgresql://cortex:cortex@localhost:54329/cortex node scripts/qa-seed-library.mjs
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

const user = await db.user.findUnique({ where: { email: 'qa@cortex.test' } })
if (!user) { console.error('run scripts/qa-seed.mjs first'); process.exit(1) }

// idempotent: wipe this user's library, then re-create
await db.document.deleteMany({ where: { userId: user.id } })
await db.shelf.deleteMany({ where: { userId: user.id } })

const shelfNames = ['Attention & transformers', 'RL reading group', 'Startup ops', 'Thesis sources', 'Later', 'Papers to cite']
const shelves = []
for (let i = 0; i < shelfNames.length; i++) {
  shelves.push(await db.shelf.create({ data: { userId: user.id, name: shelfNames[i], position: i } }))
}

const daysAgo = (d) => new Date(Date.now() - d * 86_400_000)
const DOCS = [
  ['Attention Is All You Need', 'Vaswani et al.', 'paper', 'reading', 42, 0],
  ['Sparse Autoencoders at Scale', 'Anthropic', 'paper', 'queued', 0, 1],
  ['The Almanack of Naval Ravikant', 'Eric Jorgenson', 'book', 'reading', 68, 2],
  ['Deep Work', 'Cal Newport', 'book', 'finished', 100, 3],
  ['Inference cost curves explained', null, 'article', 'reading', 15, 1],
  ['What RAG gets wrong', 'Sebastian Raschka', 'article', 'paused', 55, 4],
  ['Scaling Laws for Precision', null, 'paper', 'queued', 0, 5],
  ['Curriculum RL for Tool Use', null, 'paper', 'reading', 23, 1],
  ['Small models, big evals', 'TLDR AI', 'newsletter', 'finished', 100, 5],
  ['AlphaFold meets genomics', 'DeepMind', 'article', 'queued', 0, 3],
]
for (const [title, author, type, status, progress, shelfIdx] of DOCS) {
  await db.document.create({
    data: {
      userId: user.id,
      title, author, type, status, progress,
      shelfId: shelves[shelfIdx].id,
      lastReadAt: daysAgo(Math.random() * 6),
      updatedAt: daysAgo(Math.random() * 10),
      tags: 'qa',
    },
  })
}

console.log('seeded', shelves.length, 'shelves and', DOCS.length, 'documents for', user.email)
await db.$disconnect()
