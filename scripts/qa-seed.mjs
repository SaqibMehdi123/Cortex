// Seeds the QA database with a test account + one screenful of content per
// intelligence tab, and stamps the *FetchAt fields so the app does not fire
// real network auto-fetches during screenshots.
// Run: DATABASE_URL=postgresql://cortex:cortex@localhost:54329/cortex node scripts/qa-seed.mjs
import { webcrypto as crypto } from 'node:crypto'
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()
const enc = new TextEncoder()
const b64url = (b) => Buffer.from(b).toString('base64url')

async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const km = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 210000 }, km, 256)
  return `pbkdf2$210000$${b64url(salt)}$${b64url(bits)}`
}

const now = Date.now()
const daysAgo = (d) => new Date(now - d * 86_400_000)

const hash = await hashPassword('qa123456')
const user = await db.user.upsert({
  where: { email: 'qa@cortex.test' },
  update: { passwordHash: hash, emailVerified: true },
  create: { email: 'qa@cortex.test', name: 'QA Tester', passwordHash: hash, emailVerified: true },
})

// idempotent: wipe this user's seeded content, then re-create
await db.newsArticle.deleteMany({ where: { userId: user.id } })
await db.paper.deleteMany({ where: { userId: user.id } })
await db.jobListing.deleteMany({ where: { userId: user.id } })
await db.scholarship.deleteMany({ where: { userId: user.id } })
await db.opportunity.deleteMany({ where: { userId: user.id } })

const NEWS = [
  ['OpenAI ships GPT-5.2 with a native memory graph', 'openai.com', 'company', 0],
  ['Anthropic research: sparse autoencoders at scale', 'anthropic.com', 'research', 0],
  ['Hugging Face release note: transformers v4.51', 'huggingface.co', 'company', 1],
  ['TLDR AI: the week in small models', 'tldr.tech', 'newsletter', 1],
  ['DeepMind blog:AlphaFold meets genomics', 'deepmind.google', 'research', 2],
  ['Import AI 320: evals, agents, and policy', 'jack-clark.net', 'newsletter', 2],
  ['Ahead of AI: what RAG gets wrong', 'sebastianraschka.com', 'blog', 3],
  ['NVIDIA blog: inference cost curves', 'nvidia.com', 'company', 4],
  ['TechCrunch: seed rounds in AI tooling', 'techcrunch.com', 'blog', 5],
  ['Old story to test the read fade', 'openai.com', 'company', 8],
]
await db.newsArticle.createMany({
  data: NEWS.map(([title, host, category, ago], i) => ({
    userId: user.id,
    title,
    source: host.split('.')[0].replace(/^./, (c) => c.toUpperCase()),
    url: `https://${host}/post-${i}`,
    summary: 'Two-line digest generated for the QA screenshot.',
    category,
    publishedAt: daysAgo(ago),
    read: i === 9,
    saved: i === 1,
  })),
})

const PAPERS = [
  ['Scaling Laws for Precision', '2505.10001', 98],
  ['Attention Is All You Need, Revisited', '2505.10002', 61],
  ['Sparse Mixture-of-Experts at the Edge', '2505.10003', 44],
  ['Curriculum RL for Tool Use', '2505.10004', 30],
  ['Long-Context KV Compression', '2505.10005', 12],
  ['A Survey of Agentic Evals', '2505.10006', 7],
]
await db.paper.createMany({
  data: PAPERS.map(([title, arxivId, upvotes], i) => ({
    userId: user.id,
    arxivId,
    title,
    authors: 'A. Author, B. Author',
    abstract: 'Abstract snippet for the QA screenshot.',
    url: `https://arxiv.org/abs/${arxivId}`,
    pdfUrl: `https://arxiv.org/pdf/${arxivId}`,
    source: i % 2 ? 'arxiv' : 'huggingface',
    upvotes,
    publishedAt: daysAgo(i % 3),
  })),
})

const JOBS = [
  ['Stripe', 'Software Engineer, Payments', 'engineering', 'job', 'LinkedIn', 'Karachi'],
  ['Anthropic', 'Research Engineer', 'research', 'job', 'Greenhouse', 'Remote'],
  ['Google', 'STEP Intern', 'engineering', 'internship', 'LinkedIn', 'London'],
  ['Meta', 'Research Scientist, FAIR', 'research', 'research', 'Careers', 'NYC'],
  ['Databricks', 'Data Engineer', 'data', 'job', 'Lever', 'Remote'],
  ['Figma', 'Product Engineer', 'engineering', 'job', 'Greenhouse', 'SF'],
  ['OpenAI', 'Residency', 'research', 'internship', 'Careers', 'SF'],
  ['Linear', 'Product Engineer', 'product', 'job', 'Lever', 'Remote'],
  ['Tesla', 'AI Intern', 'data', 'internship', 'LinkedIn', 'Austin'],
  ['Scale', 'Operations', 'ops', 'job', 'LinkedIn', 'Remote'],
]
await db.jobListing.createMany({
  data: JOBS.map(([company, role, roleFamily, type, source, location], i) => ({
    userId: user.id,
    company,
    role,
    roleFamily,
    type,
    location,
    source,
    url: `https://${source.toLowerCase()}.example/${i}`,
    matchScore: [82, 76, 71, 65, 58, 55, 50, 44, 38, 20][i],
  })),
})

const SCHOS = [
  ['DAAD EPOS Masters Scholarship', 'DAAD', 'masters', 'scholarship', 'Germany', 'Fully funded'],
  ['Rhodes Scholarship 2026', 'Rhodes Trust', 'masters', 'scholarship', 'UK', 'Fully funded'],
  ['ETH Excellence PhD Fellowship', 'ETH Zürich', 'phd', 'scholarship', 'Switzerland', 'Full stipend'],
  ['MITACS Globalink Research Exchange', 'Mitacs', 'other', 'exchange', 'Canada', 'Funded'],
  ['HEC Overseas PhD Program', 'HEC', 'phd', 'scholarship', 'Pakistan', 'Partially funded'],
  ['Yenching Academy Fellowship', 'Peking U', 'masters', 'fellowship', 'China', 'Fully funded'],
]
await db.scholarship.createMany({
  data: SCHOS.map(([title, provider, level, kind, country, funding], i) => ({
    userId: user.id,
    title,
    provider,
    url: `https://scholarships.example/${i}`,
    level,
    kind,
    country,
    funding,
    summary: 'Funded program summary for the QA screenshot.',
    source: 'scholarshipscorner',
    saved: i === 0,
  })),
})

await db.opportunity.createMany({
  data: [
    { userId: user.id, company: 'Stripe', role: 'Software Engineer, Payments', type: 'job', status: 'applied', source: 'manual', url: 'https://stripe.example/1', updatedAt: daysAgo(9) },
    { userId: user.id, company: 'Google', role: 'STEP Intern', type: 'internship', status: 'saved', source: 'manual', url: 'https://google.example/1', deadline: new Date(now + 4 * 86_400_000) },
    { userId: user.id, company: 'Anthropic', role: 'Research Engineer', type: 'job', status: 'saved', source: 'manual', url: 'https://anthropic.example/1' },
  ],
})

// fresh timestamps → useAutoSync stays quiet during screenshots
await db.user.update({
  where: { id: user.id },
  data: {
    lastNewsFetchAt: new Date(),
    lastPapersFetchAt: new Date(),
    lastJobsFetchAt: new Date(),
    lastScholarshipsFetchAt: new Date(),
  },
})

console.log('seeded user', user.email, '— password qa123456')
await db.$disconnect()
