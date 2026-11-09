# Security and privacy

This is the long version. The README carries a short summary; the full picture lives here.

## Per-user isolation

Every account is a fully isolated workspace. Documents, highlights, goals, tasks, plans, notes, the news feed, saved papers, flashcards, the career pipeline, mindmaps, focus sessions, even the fetched job listings: each table carries an owner id and every query is scoped by the signed-in session. Fetching news or papers as a new user builds *your* feed from the same live sources without touching anyone else's read or saved state. Deleting an account cascades its data.

## Sessions

- Signed, `httpOnly`, `SameSite=Lax` cookies, signed with `AUTH_SECRET` and marked `Secure` in production.
- 30 day max age, plus an in-app idle watchdog that signs you out after 30 idle minutes (with a warning banner before it fires).
- Every request re-verifies the token signature server-side; there is no client-trusted state.

## Accounts

- Passwords: salted PBKDF2 hashing.
- Signup requires a 6-digit emailed code: 10-minute expiry, attempt-locked (wrong codes are counted atomically so races cannot buy extra guesses), one code per minute.
- Password reset goes through the same coded flow.
- With no mail provider configured, the code appears in the UI and server log, clearly labelled as a dev fallback (`AUTH_DEV_CODE_FALLBACK`). Never enable that on a server other people can reach.

## Brute force and enumeration

- Rate limiting on every auth surface. Two layers: an in-process sliding window and a durable Postgres counter shared across instances (the fix for distributed password spraying on serverless, where in-memory limits are useless).
- An IP-level login ceiling (100 attempts / 5 minutes) sits above the per-account limits.
- Login responses are timing-equalized and never reveal whether an email is registered.

## SSRF guard

Every user-supplied URL (document import by URL, blob relay) is fetched through a guard (`src/lib/safe-url.ts`) that blocks private and internal addresses, so the server cannot be talked into fetching intranet or cloud-metadata endpoints.

## Input validation and ownership

- Request payloads are validated and length-capped before they reach the database.
- Ownership is re-checked server-side on every mutation; ids from the client are never trusted.

## Webhooks and scheduled jobs

- Payment webhooks (Polar, Lemon Squeezy, Safepay) verify provider signatures before touching state.
- Scheduled jobs (`/api/cron/*`) authenticate with `CRON_SECRET`.
- Operator diagnostics (`/api/ops/health`) expose booleans only, never secrets.

## Supply chain and audit

- Dependencies are pinned, with deliberate `overrides` where a transitive package needed locking.
- The whole surface passed a full security audit (account takeover, SSRF, IDOR, security headers, crypto) in October 2026.

## Reporting a vulnerability

Please open a GitHub issue or reach the contact in the README. Responsible disclosure welcome.
