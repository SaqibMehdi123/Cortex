# Backups

Two independent layers. Either one alone is a reasonable answer to "was today's data backed up?", together they are a real one.

## Layer 1: Neon point-in-time recovery

The production database runs on Neon, which keeps continuous WAL backups and can restore to any second within the retention window of the plan (see the Neon console → Backups). This protects against a bad migration, a fat-fingered `db push`, or an application bug that writes wrong data.

**Check it once:** Neon console → your project → Backups → "Restore" → pick a point a few hours old, confirm the preview lists the expected tables. Do not complete the restore, just confirm the window exists.

## Layer 2: The nightly logical dump to R2

A GitHub Actions schedule (`.github/workflows/backup.yml`) runs `pg_dump` once a day at 04:20 UTC and uploads a gzipped SQL dump to the same R2 bucket the app already uses for PDFs, under `backups/YYYY-MM-DD.sql.gz`.

### One-time setup (about 5 minutes)

1. Repo → Settings → Secrets and variables → Actions → New repository secret, five times:

   | Secret | Value |
   | --- | --- |
   | `DATABASE_URL` | The Neon **direct** (non-pooled, no `pgbouncer=true`) connection string |
   | `R2_ACCOUNT_ID` | Cloudflare account id (dashboard home) |
   | `R2_ACCESS_KEY_ID` | The R2 token's access key, same one the app uses (docs/R2-SETUP.md) |
   | `R2_SECRET_ACCESS_KEY` | The matching secret key |
   | `R2_BUCKET` | The bucket name, same as the app's `R2_BUCKET` |
   | `CRON_SECRET` | Optional, same value as Vercel's `CRON_SECRET`; lets the job re-seed the shared demo workspace after the dump (Vercel's Hobby plan runs at most 2 cron jobs and the app defines 3) |

2. Repo → Actions → "Nightly DB backup" → Run workflow (manual dispatch) once to prove the plumbing works.
3. R2 console → your bucket → Settings → Object lifecycle rules → add a rule for the `backups/` prefix: expire objects after **30 days**. R2 storage is free up to 10 GB, and 30 daily dumps of a text-heavy database stay comfortably inside that.

### Restoring from a dump

```bash
gunzip -c backups/2026-11-09.sql.gz | psql "$DATABASE_URL"
```

`--clean --if-exists` is baked into the dump, so restoring into a database that already has the schema drops and recreates each table. Restore into a **fresh database or a Neon branch first** and point a staging deploy at it; never restore over production in place.

The dumps contain user data (emails, password hashes, session material). The bucket is private and the R2 token in repo secrets is the same one the app uses; if it ever rotates, update both `.env` and the GitHub secret.

## Verifying it worked

- Actions tab shows the "Nightly DB backup" workflow green each day.
- R2 console → bucket → `backups/` prefix, newest object should be today.
- If the dump ever runs at 0 bytes, pg_dump failed silently against a pooled URL: check that the secret is the direct connection string.
