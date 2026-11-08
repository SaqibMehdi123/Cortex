// Extra QA seed: more shelves (to force the shelf row to overflow → arrows),
// one goal with milestones, and today-tasks for the dashboard timeline.
// Run: DATABASE_URL=postgresql://cortex:cortex@localhost:54329/cortex node scripts/qa-seed-extra.mjs
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()
const user = await db.user.findUnique({ where: { email: 'qa@cortex.test' } })
if (!user) { console.error('run qa-seed.mjs first'); process.exit(1) }

const more = ['Interview prep', 'Writing practice', 'Course notes']
const base = await db.shelf.count({ where: { userId: user.id } })
for (let i = 0; i < more.length; i++) {
  await db.shelf.create({ data: { userId: user.id, name: more[i], position: base + i } })
}

await db.milestone.deleteMany({ where: { userId: user.id } })
await db.task.deleteMany({ where: { userId: user.id } })

const goal = await db.goal.create({
  data: {
    userId: user.id,
    title: 'Read 12 ML papers this year',
    category: 'learning',
    deadline: new Date(Date.now() + 90 * 86_400_000),
    color: 'indigo',
  },
})
for (const t of ['Finish attention survey', 'Replicate one paper', 'Write monthly digest']) {
  await db.milestone.create({ data: { userId: user.id, goalId: goal.id, title: t } })
}

const today = (h) => { const d = new Date(); d.setHours(h, 0, 0, 0); return d }
for (const [title, h, pri, est] of [['Skim attention survey §3', 9, 'high', 45], ['Annotate 2 highlights', 11, 'med', 30], ['Outline digest post', 14, 'low', 60]]) {
  await db.task.create({ data: { userId: user.id, title, status: 'todo', priority: pri, estimate: est, dueDate: today(h) } })
}

console.log('extra seed done: 9 shelves total, 1 goal + 3 milestones, 3 tasks today')
await db.$disconnect()
