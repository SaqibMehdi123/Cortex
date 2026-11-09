<div align="center">

# Cortex

**Knowledge work, without the chaos.**

![Next.js 16](https://img.shields.io/badge/Next.js%2016-000000?style=flat&logo=next.js&logoColor=white)
![React 19](https://img.shields.io/badge/React%2019-20232A?style=flat&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind%20CSS%204-06B6D4?style=flat&logo=tailwindcss&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=flat&logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat&logo=postgresql&logoColor=white)
![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-000000?style=flat&logo=shadcnui&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-green?style=flat)
![CI](https://img.shields.io/badge/CI-typecheck%20·%20lint%20·%20build%20·%20e2e-blue?style=flat)

[Live demo](https://cortex.scrutinies.dev) &nbsp;|&nbsp; [Docs](docs/FEATURES.md) &nbsp;|&nbsp; [Report a bug](https://github.com/SaqibMehdi123/Cortex/issues)

</div>

Cortex is a personal knowledge and productivity workspace: reader, flashcards, mindmaps, plans, goals, an AI radar over live sources, and a career module with an apply agent. It is built around one idea, that the parts should feed each other: what you read becomes highlights, highlights become flashcards, documents become mindmaps, plans point at goals whose progress is computed, not typed in. The apply agent closes the career loop: it reads your CV, shortlists real openings, and drafts the applications for your approval.

![Cortex landing page](docs/screenshots/landing.png)

## Contents

- [Why Cortex](#why-cortex) · [Features](#features) · [Architecture](#architecture) · [Tech stack](#tech-stack) · [Quick start](#quick-start) · [Configuration](#configuration) · [Optional integrations](#optional-integrations)
- [Security and privacy](#security-and-privacy) · [Mobile and dark mode](#mobile-and-dark-mode) · [Project status and roadmap](#project-status-and-roadmap) · [Contributing](#contributing) · [License](#license) · [Contact](#contact)

## Why Cortex

Knowledge work falls apart across tools: papers in one app, notes in another, plans in a spreadsheet, applications in an inbox. The cost is not the switching, it is the lost connections, because the paper you read never becomes the flashcard you review and the plan you make never points at the goal it serves. Cortex is one workspace built around those connections.

## Features

| Feature | What it does | Highlights |
| --- | --- | --- |
| Dashboard | Daily briefing, next best task, timeline, goals, deadlines | The briefing also ships as a morning email |
| Reader | pdf.js canvas rendering, resume everywhere, fullscreen, text mode | Works on phones with no native PDF viewer |
| Ask the document | Chat that answers strictly from the document's text | Numbered citation chips jump to the exact page |
| Flashcards | Highlights become cards, reviewed with SM-2 | Cards keep a link to the source passage |
| Mindmaps | Document, topic or notes become an editable labeled tree | Drag, recolor, subtree delete, auto-layout, PNG/Markdown export |
| Plans & Goals | Nesting from year down to day, outline + Kanban | Goal progress is computed from milestones, never entered |
| Radar | Live news RSS, arXiv and Hugging Face papers | AI breakdowns: what is new, key results, why it matters |
| Career | Live ATS boards, scholarships, pipeline Kanban | Every card links to the real posting |
| Apply agent | CV profile, shortlisting, batched questions, drafts | Direct ATS submission is opt-in and fully logged |
| Analytics | Reading, tasks, focus, reviews, goal velocity | Computed from real sessions, not self-reported |
| Pro plan | Core workspace free forever, metered AI limits on Pro | Polar (USD) + Safepay (PKR) + Lemon Squeezy, geo-routed |

The three loops worth understanding, in detail:

### Reading, verified by citations

**Problem:** AI answers about a paper are worthless if you cannot verify them against the source.

The reader renders PDFs with pdf.js on a `<canvas>`, so page geometry is identical on every device. The chat answers strictly from the document's extracted text, and every claim carries a numbered citation chip: click it and the PDF flips to the exact page. Select any passage, tap *Flashcard*, and the highlight becomes an SM-2-scheduled card that remembers where it came from.

![Ask AI with citations](docs/screenshots/reader-chat.png)

### Flashcards on SM-2

**Problem:** rereading feels productive and isn't. Memory needs retrieval practice, and making cards by hand is enough friction that nobody does it.

Each card gets an ease factor and an interval, due cards queue up daily, and honest grading ("again" through "easy") reschedules them. The scheduler is the proven Anki algorithm (`src/lib/sm2.ts`), not a homegrown scoring scheme.

![Flashcards](docs/screenshots/flashcards.png)

### The apply agent

**Problem:** every ATS asks the same questions in a different order, and good intentions die somewhere around form number six.

1. **Knows you**: upload your CV, it parses skills, experience, education and work authorization into a profile you confirm.
2. **Shortlists**: every Discover listing gets a match percentage, a plain-language "why", and your dealbreakers filtered out.
3. **Asks**: it works out what is missing for a complete application and asks once, in grouped batches.
4. **Drafts**: tailored answers per form field plus a cover letter; Greenhouse and Lever boards can be submitted directly (strictly opt-in, rate-capped, logged).
5. **Learns**: outcomes feed back into the shortlist, and overnight progress lands in the morning briefing.

Everything else is in [docs/FEATURES.md](docs/FEATURES.md), compressed here:

<details>
<summary><strong>Dashboard, library and reader</strong></summary>

**Problem:** opening a laptop should answer *"what should I do right now?"* in seconds, and PDFs on mobile are broken.

Briefing chips, the single next best task, a task timeline, goals with computed progress and deadlines. Import by file, URL (an arXiv link is fetched and stored properly) or pasted text; the exact page is saved locally instantly and to the database debounced, so resume works on the same device and across devices.

![Dashboard](docs/screenshots/dashboard.png)
![Library](docs/screenshots/library.png)

</details>

<details>
<summary><strong>Mindmaps, plans and goals</strong></summary>

**Problem:** after twenty pages you have the pieces but not the shape of the argument, and plans drift when they point at nothing.

Mindmaps: any document, topic or notes become an editable labeled tree. Drag, recolor, rename inline, delete a node with its whole subtree, auto-layout, export to PNG or Markdown; one map per document, regenerating returns the existing map. Plans nest from year to day with an outline view and Kanban, and a linked goal's progress ring is computed from its milestones and tasks, never entered.

![Mindmaps](docs/screenshots/mindmaps.png)
![Plans](docs/screenshots/plans.png)

</details>

<details>
<summary><strong>Radar, career and analytics</strong></summary>

**Problem:** the field moves faster than tab-hoarding can track, a job search is a pipeline rather than a bookmark folder, and self-reported progress is a wish.

Radar pulls live RSS (OpenAI, DeepMind, Hugging Face, Microsoft Research, NVIDIA, TechCrunch AI, TLDR AI, Import AI, Ahead of AI) plus arXiv and Hugging Face papers with AI breakdowns. Career pulls real ATS boards (Greenhouse/Lever: Anthropic, Mistral, Databricks, Together, Scale, Figure, Imbue; RemoteOK, Remotive; Pakistani employers on Workable/JazzHR/Zoho/WP) into a Pipeline Kanban with a scholarships tab. Analytics charts reading time, tasks, focus hours, cards reviewed and goal velocity, all computed from real sessions.

![News and papers](docs/screenshots/news.png)
![Career](docs/screenshots/career.png)
![Analytics](docs/screenshots/analytics.png)

</details>

<details>
<summary><strong>Pro plan, and the rest of the loop</strong></summary>

The core workspace (tasks, plans, kanban, pomodoro, reminders, goals, notes, feeds, briefings) is permanently free and unlimited; only metered AI-cost drivers have free limits and Pro lifts them. Checkout geo-routes between Polar (Merchant of Record, USD), Safepay (local PKR) and Lemon Squeezy with signed webhooks; with no provider configured the pricing page shows "launching soon". Around the core: quick capture from anywhere, a `Ctrl/Cmd+K` command bar, the copilot dock, a Pomodoro that logs focus, an in-app bell, full JSON export, per-document Markdown and PDF, and dark mode.

</details>

## Architecture

One Next.js app serves the UI and the API, so there is no separate backend to deploy or keep in sync. Every table carries an owner id and Prisma scopes every query by the session; the middleware gates every page and route (36 API route groups, 115 route handlers at the time of writing).

```mermaid
flowchart LR
    A[Browser / PWA client] --> B[Next.js 16 App Router]
    B --> C[API route handlers]
    C --> D[(Prisma + PostgreSQL)]
    C --> E[AI: Gemini / Groq / OpenAI / OpenRouter]
    C --> F[PDF storage: R2 / Vercel Blob / disk]
    B --> G[Mail: Resend / SendGrid / SMTP / Brevo]
    C --> H[Payments: Polar / Lemon Squeezy / Safepay]
    I[Cron: briefing + feed sync] --> C
```

```
src/
├── app/
│   ├── page.tsx            # public landing page (/, server-rendered)
│   ├── pricing/            # Pro plan checkout (Polar / Lemon Squeezy / Safepay)
│   ├── login|signup|verify|forgot-password/   # the auth surfaces
│   ├── app/                # the workspace itself (client app under /app)
│   └── api/                # 36 route groups, 115 route handlers
├── middleware.ts           # session gate for every page and API route
├── components/
│   ├── views/              # one file per screen (dashboard, library, plans, ...)
│   ├── ui/                 # shadcn/ui primitives
│   ├── app-shell.tsx       # sidebar, mobile tabs, floating actions, layout
│   ├── pdf-viewer.tsx      # pdf.js canvas renderer (zoom, nav, fullscreen)
│   └── copilot-dock.tsx    # + agent-cards.tsx, the apply-agent chat cards
└── lib/
    ├── db.ts / auth.ts     # Prisma client; sessions, cookies, PBKDF2 hashing
    ├── rate-limit.ts       # two-layer rate limiter (memory + Postgres)
    ├── entitlements.ts     # free/Pro plan resolution + metered AI limits
    ├── ai.ts               # OpenAI-compatible client with retry + failover
    ├── safe-url.ts         # SSRF guard for user-supplied URLs
    ├── mailer.ts           # Resend → SendGrid → SMTP → Brevo chain
    ├── storage.ts          # R2 / Vercel Blob / disk pick-a-backend
    ├── agent/              # apply agent: CV parse, shortlist, drafts, ATS
    ├── sm2.ts / feeds.ts   # spaced-repetition scheduler; real RSS sources
    └── store.ts            # client UI state (zustand)
```

## Tech stack

| Layer | Technology | Why |
| --- | --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript | One app for UI and API |
| Data | Prisma + PostgreSQL (Neon in production) | Serverless-proof persistence; owner id on every table |
| UI | Tailwind CSS 4 + shadcn/ui | A quiet monochrome design system on accessible primitives |
| AI | One OpenAI-compatible client (`src/lib/ai.ts`) | Gemini, Groq, OpenAI or OpenRouter behind one env switch, with retries and failover |
| Storage | Cloudflare R2 / Vercel Blob / disk | Picked automatically from what is configured |
| Mail | Resend → SendGrid → SMTP → Brevo | The chain walks in order, so codes survive a provider outage |
| Payments | Polar, Lemon Squeezy, Safepay | Merchant-of-record USD checkout plus local PKR payments |
| PDF & feeds | pdf.js on `<canvas>`, rss-parser + pdf-parse | Consistent PDF geometry everywhere; real RSS aggregation |
| Review | SM-2 scheduler (`src/lib/sm2.ts`) | The proven Anki algorithm |
| Abuse control | Two-layer rate limiter (`src/lib/rate-limit.ts`) | In-process window plus a durable Postgres counter shared across instances |
| Extras | Recharts, @dnd-kit, Font Awesome | Charts, drag-and-drop, icons: without hand-rolling any of them |

## Quick start

You need Node.js 20+ (or Bun: there is a `bun.lock` in the repo) and a PostgreSQL database. The zero-setup path is a free [Neon](https://neon.tech) project (no Docker, no local server); for a fully offline one, `bun run scripts/pg-embed/start.ts` starts a throwaway Postgres on `127.0.0.1:5433`.

```bash
git clone https://github.com/SaqibMehdi123/Cortex.git
cd Cortex

npm install            # or: bun install

cp .env.example .env   # then fill DATABASE_URL
npx prisma db push

npm run dev            # or: bun run dev
```

Open http://localhost:3000. You land on the signup page: create an account and the workspace is yours alone, empty on purpose (no demo content). Want to look around first? Click **Try the demo** for a pre-filled workspace, or seed your own with `bun scripts/demo-seed.ts`. In production the build syncs additive schema changes automatically via `scripts/db-push.mjs`, so deploys stay one step.

## Configuration

Everything below is read from `.env`; see `.env.example` for the commented walkthrough. **Required** means the app cannot start or do its main job without it; **Optional** means a feature degrades gracefully instead.

| Variable | Required? | Purpose and what happens without it |
| --- | --- | --- |
| `DATABASE_URL` | Required | PostgreSQL connection string (Neon pooled URL in production). Nothing runs without it |
| `AUTH_SECRET` | Required in production | Signs session cookies (`openssl rand -hex 32`). Dev works without it |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `AI_MODEL` | Optional | Every AI feature. Without it those surfaces explain themselves and everything plain-HTTP still works |
| `CRON_SECRET` | Optional | Hardens the two scheduled jobs (morning briefing, feed sync). Without it the signed Vercel cron header is a weaker fallback |
| `RESEND_API_KEY` / `RESEND_FROM`, `SENDGRID_API_KEY` / `SENDGRID_SENDER_EMAIL`, `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS`, `BREVO_API_KEY` / `BREVO_SENDER_EMAIL`, `MAIL_FROM` / `MAIL_REPLY_TO` | Optional | The mail chain (verification codes, resets, briefing), tried in that order. With none configured, codes show in the UI and server log, labelled as a dev fallback (`AUTH_DEV_CODE_FALLBACK=true`, dev only) |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Optional | Cloudflare R2 PDF storage (recommended: 10 GB free, zero egress). Without all four, the next backend takes over |
| `BLOB_READ_WRITE_TOKEN` | Optional | Vercel Blob PDF storage (auto-injected when a Blob store is connected on Vercel); otherwise PDFs land on local disk |
| `POLAR_ACCESS_TOKEN`, `POLAR_PRODUCT_ID_MONTHLY`, `POLAR_PRODUCT_ID_ANNUAL`, `POLAR_MODE`, `POLAR_WEBHOOK_SECRET` | Optional | Primary checkout (USD, Merchant of Record). Without any billing provider the pricing page shows "launching soon" |
| `LEMONSQUEEZY_API_KEY`, `LEMONSQUEEZY_STORE_ID`, `LEMONSQUEEZY_VARIANT_ID`, `LEMONSQUEEZY_ANNUAL_VARIANT_ID`, `LEMONSQUEEZY_WEBHOOK_SECRET` | Optional | Fallback checkout |
| `SAFEPAY_SECRET_KEY`, `SAFEPAY_MODE`, `SAFEPAY_WEBHOOK_SECRET` | Optional | Local PKR payments (cards, JazzCash, Easypaisa) |
| `BILLING_TEST_MODE` | Optional, dev only | Fake checkout URL for local UI testing |
| `OPERATOR_ALERT_EMAIL` | Optional | Where error alerts go. Any unhandled server or browser error emails this address through the mail chain, throttled to one email per unique error per 10 minutes and 20/day. Without it, errors land in the server logs only |
| `DEMO_MODE` | Optional | Set `false` to hide the "Try the demo" buttons and refuse the demo endpoint (self-hosters who do not want the shared demo account). The account itself only exists after seeding (`bun scripts/demo-seed.ts`, then re-seeded nightly) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Optional | Gmail import and Calendar sync via your own Google project (walkthrough in `.env.example`) |

## Optional integrations

- Email (verification codes, resets, morning briefing): [EMAIL-SETUP.md](docs/EMAIL-SETUP.md)
- AI key (Gemini recommended, free tier): [GEMINI-SETUP.md](docs/GEMINI-SETUP.md)
- Cloudflare R2 storage: [docs/R2-SETUP.md](docs/R2-SETUP.md)
- Polar billing: [POLAR-SETUP.md](docs/POLAR-SETUP.md) · Lemon Squeezy: [LEMON-SQUEEZY-SETUP.md](docs/LEMON-SQUEEZY-SETUP.md)
- Deployment (VPS, Vercel + Neon + R2, containers): [DEPLOYMENT.md](docs/DEPLOYMENT.md)
- Nightly database backups to R2: [BACKUPS.md](docs/BACKUPS.md)
- Turning payments on (provider accounts → env → first real charge): [BILLING-GO-LIVE.md](docs/BILLING-GO-LIVE.md)
- Operator error alerts: no doc needed, set `OPERATOR_ALERT_EMAIL` and the site emails you when it breaks

**Google integrations** (Gmail import, Calendar sync) deliberately run through your own OAuth credentials:

1. Create a project at the [Google Cloud Console](https://console.cloud.google.com), enable the **Gmail API** and **Calendar API**
2. Create OAuth credentials (web application) with the redirect URI `http://localhost:3000/api/auth/google/callback`
3. Fill in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REDIRECT_URI` in `.env`

## Security and privacy

- Every account is a fully isolated workspace: each table carries an owner id and every query is scoped by the signed-in session; deleting an account cascades its data.
- Sessions are signed `httpOnly`, `SameSite=Lax` cookies, `Secure` in production, with a 30 idle-minute auto sign-out. Passwords use salted PBKDF2; signup and reset go through emailed 6-digit codes (10-minute expiry, attempt-locked).
- Rate limiting on every auth surface, with a durable cross-instance counter and an IP-level login ceiling (100 attempts / 5 min); login responses are timing-equalized and never reveal whether an email is registered.
- User-supplied URLs are fetched through an SSRF guard that blocks private and internal addresses; payloads are validated and length-capped; ownership is re-checked server-side on every mutation.
- Payment webhooks verify provider signatures; crons authenticate with `CRON_SECRET`; operator diagnostics expose booleans only.
- Dependencies are audited and pinned; the whole surface passed a full security audit (account takeover, SSRF, IDOR, headers, crypto) in October 2026.

The long version lives in [SECURITY.md](docs/SECURITY.md).

## Mobile and dark mode

The workspace reflows for phones: bottom tab bar, a floating action stack that follows you into the reader, and a PDF canvas that fills the screen down to the tab bar. Dark mode is the same quiet palette rebuilt for the dark, not an inverted afterthought.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/dashboard-dark.png" width="420" alt="Cortex dark mode dashboard" /><br /><sub>Dark mode</sub></td>
    <td align="center"><img src="docs/screenshots/mobile-reader.png" width="230" alt="Cortex reader on mobile" /><br /><sub>Mobile reader</sub></td>
  </tr>
</table>

## Project status and roadmap

Working and used daily:

- [x] PDF import (file, URL, text) and the reader with resume, fullscreen and Ask-AI citations
- [x] Highlight-to-flashcard with SM-2 scheduling
- [x] Mindmaps with per-document dedup, subtree deletion and PNG/Markdown export
- [x] Plans, goals and milestones with computed progress
- [x] Live news and papers, career Discover and Pipeline with scholarships
- [x] Apply agent: CV to shortlist to drafts to approved submissions
- [x] Pro billing with metered AI limits and signed webhooks
- [x] Morning briefing email and in-app notifications
- [x] Analytics, export, dark mode, a first-class mobile layout
- [x] Quality gate on every push: typecheck, lint, production build and a Playwright smoke suite (signup → verify → login, demo, flashcard review, mindmap edits, reader) running in CI
- [x] Nightly `pg_dump` backups to R2 with restore docs, on top of Neon point-in-time recovery
- [x] Operator error alerts (server + browser) through the existing mail chain, throttled
- [x] One-click demo workspace with sample content, reset nightly

Known rough edges, in the order they get attention:

- [ ] The AI features need one OpenAI-compatible key (news, jobs and scholarships are plain HTTP and work regardless)
- [ ] Calendar push is one-way
- [ ] The career module's email classification is only as good as its parsing

## Contributing

Small and honest rules, so a PR is never a surprise:

- **Bugs**: open an issue with what you did, what you expected, what happened, and the browser/OS. A screenshot helps.
- **Feature ideas**: open an issue first and make the case; the app has a strong opinion about scope (one workspace, features that feed each other), and a discussion beats a rejected PR.
- **PRs**: one concern per PR, small enough to review in one sitting. Run `node scripts/typecheck.mjs`, `npm run lint` and `npx playwright test` locally, CI runs the same three. Keep the code's habits: owner id on every table, session-scoped queries, graceful degradation when an optional integration is missing, and no em/en dashes anywhere in user-facing copy.
- Everything you need to run the stack is in Quick start and Configuration above.

## License

MIT, see [LICENSE](LICENSE). Fork it, self-host it, learn from it, build on it.

## Contact

Built by [Saqib Mehdi](https://github.com/SaqibMehdi123). Write to [support@scrutinies.dev](mailto:support@scrutinies.dev) or open an issue.

If something here sounds useful, fork it, break it, and tell me what you find.
