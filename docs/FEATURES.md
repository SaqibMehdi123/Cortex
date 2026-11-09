# Features in detail

The long version of every feature, kept out of the README so the front page scans fast. Each section starts with the problem it solves, then how it is built. Screenshots live in [docs/screenshots/](screenshots/).

## The daily dashboard

**Problem:** opening a laptop should answer *"what should I do right now?"* in seconds, not after clicking through five apps.

The dashboard opens with a briefing: flashcards due, unread stories, today's tasks. Then the day itself: a timeline of scheduled tasks, the single **next best task** picked from what is due, active goals with computed progress, a news digest, and everything due within seven days. It reads the rest of the workspace so you do not have to.

The same briefing goes out as a **morning email**: deadlines, reminders, and what the apply agent did overnight, for the days you never open the app. The Settings screen has a read-only row for the morning email that shows when the provider last accepted a send, so delivery gaps are a visible fact instead of a mystery. In-app notifications (the bell) cover reminders and everything due today.

![Dashboard](screenshots/dashboard.png)

## Reading: library and reader

**Problem:** PDFs on mobile are broken (browsers have no native viewer), and reading position never follows you between devices.

The library holds everything you read, organized into shelves with cover stacks and a continue-reading banner. Import happens three ways: pick a local file, paste a URL (an arXiv link like `arxiv.org/pdf/1706.03762` is fetched as a binary and stored properly), or paste raw text.

The reader renders PDFs with pdf.js on a `<canvas>`: pixels, not iframes, so page geometry is identical on every device, including phones where the canvas stretches to fill the screen.

- **Resume everywhere.** The exact page is saved to `localStorage` instantly (same-device resume) and to the database debounced (cross-device resume). Reopening a book puts you back on the page, not at the top.
- **Immersive fullscreen.** One click hides the app chrome; the in-canvas toolbar keeps zoom, page navigation and the AI toggle. Esc minimizes the chat first, then exits fullscreen.
- **Text mode.** For anything with extracted text, the same document can be read as a clean typographic column with scroll-based progress: useful for articles and pasted content.

![Library](screenshots/library.png)

![Reader](screenshots/reader.png)

## Ask the document

**Problem:** AI answers about a paper are worthless if you cannot verify them against the source.

The reader carries a chat panel that answers strictly from the document's extracted text. Every claim gets a numbered citation chip; clicking one jumps the PDF to the exact page the answer came from: the viewer flips to `original` mode and scrolls there. The same chat stays available in fullscreen as a floating popup, so fact-checking never breaks the reading flow.

Documents also get an AI summary with key takeaways, generated from the extracted text.

![Ask AI with citations](screenshots/reader-chat.png)

## Highlights become flashcards

**Problem:** rereading feels productive and isn't. Memory needs retrieval practice, and making cards by hand is enough friction that nobody does it.

Select any passage in the reader, pick a highlight color, and tap *Flashcard*: the AI writes the question and answer from the selected text. Review uses **SM-2**, the spaced-repetition algorithm behind Anki: each card gets an ease factor and an interval, due cards queue up daily, and honest grading ("again" through "easy") reschedules them. Cards keep a link back to the document and highlight they came from.

![Flashcards](screenshots/flashcards.png)

## Mindmaps

**Problem:** after twenty pages you have the pieces but not the shape of the argument.

Any document, topic, or your collected notes can be turned into a mindmap: the AI returns a labeled tree, which is laid out automatically as a horizontal tree on an editable canvas. Editing is fully manual-friendly: drag nodes, recolor branches, rename inline in a dedicated editor, and delete a node with its whole subtree (an X badge sits on the selected node, Delete/Backspace works too). Auto-layout tidies the tree at any time, and maps export to PNG or Markdown. Mindmaps can also absorb highlights and document references as linked nodes.

One map per document: regenerating a map for a document that already has one returns the existing map instead of silently creating a duplicate (enforced in the database by a `sourceDocId` link, so rapid double-clicks cannot create copies).

![Mindmaps](screenshots/mindmaps.png)

## Plans and goals

**Problem:** plans drift when they point at nothing, and progress that is typed in by hand is a wish, not a measurement.

Plans nest from year down to day with an outline view and a Kanban board, plus starter templates. A plan can be linked to a goal ("linear algebra in October" points at "ML/DL architect role by 2027"), and the goal's progress ring is *computed* from its milestones and the tasks underneath them, never entered manually.

The dashboard timeline and the plans week strip keep the near term visible: three day states (selected, today, past), and dragging a task onto a day reschedules it.

![Plans](screenshots/plans.png)

## Radar: news and papers

**Problem:** the field moves faster than tab-hoarding can track, and a feed you can't trust is noise.

Radar aggregates real sources, no seed data. News pulls live RSS from OpenAI, Google DeepMind, Hugging Face, Microsoft Research, NVIDIA, TechCrunch AI, TLDR AI, Import AI and Ahead of AI, with source and time filters and a saved list. Papers fetch from arXiv and the Hugging Face daily list; for any paper, the AI writes a structured breakdown: the problem it solves, what is actually new, key results, and why it matters.

![News and papers](screenshots/news.png)

## Career

**Problem:** a job search is a pipeline, not a bookmark folder, and good roles are scattered across dozens of ATS boards nobody checks daily.

Three tabs. *Discover* pulls live jobs, internships and research positions from official company boards (Anthropic, Mistral AI, Databricks, Together AI, Scale AI, Figure AI, Imbue via the Greenhouse/Lever public APIs), the RemoteOK and Remotive APIs, and Pakistani employers on Workable/JazzHR/Zoho/WP boards plus rotating LinkedIn searches: every card links straight to the real posting, filterable by type, source and role family. A *Scholarships* tab aggregates masters/PhD funding feeds the same way.

Anything interesting is saved into the *Pipeline* Kanban (saved, applied, interview, offer) in one click, and pasting a job email lets the AI extract company, role and deadline into a structured entry. Gmail import runs through real Google OAuth: your email goes through your own Google project.

![Career discover](screenshots/career.png)

## The apply agent

**Problem:** applying is the worst part of a job search. Every ATS asks the same questions in a different order, and good intentions die somewhere around form number six.

The apply agent lives in Career and closes the loop from *discovered job* to *submitted application*, with you approving every step:

1. **Knows you**: upload your CV in the chat and it parses out skills, experience, education, links and work authorization into a structured profile you confirm.
2. **Shortlists**: every job on the Discover board gets scored against your profile: a match percentage, a plain-language "why", and your dealbreakers filtered out.
3. **Asks**: for a job you pick, it works out exactly what is missing for a complete application and asks the questions in grouped batches, once, not per form.
4. **Drafts**: it assembles the package: tailored answers for every form field, plus a cover letter. Greenhouse and Lever boards can be submitted directly (strictly opt-in, rate-capped, and every submission is logged); everything else gets a copy-paste-ready package.
5. **Learns**: outcomes (interview, offer, rejection, silence) feed back into the shortlist, and the agent reports its overnight progress in the morning briefing.

## Pro plan

**Problem:** infrastructure costs money, but the core of a productivity tool should not be hostage to a subscription.

The core workspace (tasks, plans, kanban, pomodoro, reminders, goals, notes, feeds, briefings) is **permanently free and unlimited**. Only metered AI-cost drivers have free limits (copilot messages per day, document summaries, AI flashcards and mindmaps per month); **Pro** lifts them.

Checkout runs through [Polar](https://polar.sh) (Merchant of Record, USD, tax handled) with [Safepay](https://getsafepay.com) for local PKR payments in Pakistan and Lemon Squeezy as fallback: geo-routed automatically, verified by signed webhooks, with branded email receipts. Self-hosting with no provider configured is fine: the pricing page simply shows "launching soon".

## Analytics

**Problem:** without honest feedback, you optimize what feels productive instead of what is.

Analytics charts reading time, tasks completed, focus hours, cards reviewed and goal velocity (milestones completed per week) over the week or month: all computed from real sessions. Opening a book logs reading time, the Pomodoro timer logs focus, reviews log cards.

![Analytics](screenshots/analytics.png)

## The rest of the loop

- **Quick capture** from anywhere: the plus button on every screen takes a note, task or link before the thought evaporates; items land in the inbox for triage.
- **Command bar** (`Ctrl/Cmd+K`) to jump to any document, view or action.
- **Copilot dock** with suggested questions on every screen; inside a book, the Copilot icon becomes the reader's own chat.
- **Focus timer**: a Pomodoro that logs sessions against tasks, with an always-on-top pop-out for a second monitor, feeding the focus chart.
- **Notifications**: an in-app bell for reminders and same-day dues, alongside the morning email.
- **Export**: full JSON, per-document Markdown and PDF.
- **Dark mode**: the same quiet palette, rebuilt for the dark, not an inverted afterthought.

![Dark mode](screenshots/dashboard-dark.png)
