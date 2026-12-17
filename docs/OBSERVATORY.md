# Community Safety Observatory

US hate-crime observatory built on SentinelOSINT (MIT, © Ayush Tripathi —
see `LICENSE`, preserved unchanged). Development branch:
`community-safety-mvp`. Do not commit to `main`.

## Architecture (Option A: static snapshot, Next.js only)

- `scripts/ingest_fbi_hate_crime.py` (Python stdlib only) downloads primary
  sources, aggregates, validates, and writes
  `apps/web/data/hate-crime-snapshot.json` with full provenance
  (source, URL, retrieval timestamp, SHA-256, methodology, limitations).
- `apps/web` (Next.js) renders the snapshot. No database, no live API, no
  synthetic fallback: if sources are unavailable at ingest time the script
  fails and writes nothing; the site keeps showing the dated snapshot.
- `apps/api` (upstream FastAPI) is deferred until human-review layers need
  writes. Its unsafe defaults were flipped: public demo writes off, no
  wildcard CORS by default.

## Data

| Source | What | Notes |
|---|---|---|
| FBI Crime Data Explorer | Hate-crime incident file (`hate_crime.zip`), 2020–2025 | One row per reported incident. 2025 reconciles to FBI release of 2026-08-14: 10,881 incidents, 13,026 offenses, 16,791 agencies, 95.3% population coverage. |
| FBI UCR | State agency participation file | Coverage context only; not hate-crime-specific. |
| U.S. Census Bureau | NST-EST2025 population estimates | July 1 estimates, 2020–2025 vintage; rate denominators. |
| us-atlas | State geometry | Derived from Census cartographic boundary files. |

Key rules enforced in code and copy:

- Anti-Islamic (Muslim) (FBI religion bias) and Anti-Arab (FBI
  race/ethnicity/ancestry bias) are separate, never combined or inferred.
- Bias counts count each recorded motivation (up to five per offense
  type), so they can sum above incident totals — labeled everywhere.
- National total = 50 states + DC + federal/territory reports, shown
  reconciled. DC is included and labeled as a district.
- No state rankings/league tables (FBI advises against ranking); the table
  is alphabetical, rates ship with participation context.
- Victim/offense totals use FBI victim-level counting and are **not**
  recomputed from the flattened incident file; only the FBI-published
  2025 offense total is shown, with provenance.
- Discrimination complaints, documented Islamophobia, and institution
  attacks are future separate layers — never merged into crime totals.
  No mosque security details; no private-person surveillance of any kind.

## Local setup

```bash
# 1. (Re)build the data snapshot — needs network access to FBI/Census
python3 scripts/ingest_fbi_hate_crime.py
python3 scripts/test_snapshot.py        # validation + rate-math tests

# 2. Run the dashboard
cd apps/web
npm install
npm run dev        # http://localhost:3000
npm run lint       # tsc --noEmit
npm run build      # production build (fully static)
```

No environment variables are required. Never put secrets in
`NEXT_PUBLIC_*` variables.

## Deployment: protected Vercel Hobby preview

Initial release must be a **protected preview only** — never an
unprotected production deployment.

1. Import `farazzy4u/sentinel-osint` into Vercel as **one** project.
2. Root Directory: `apps/web`. Framework preset: Next.js.
   Production branch: do not point it at `main` for the preview phase;
   deploy the `community-safety-mvp` branch as a preview.
3. Project → Settings → Deployment Protection → enable **Vercel
   Authentication** and set scope to **All Deployments** (covers preview
   and production URLs; free on Hobby). Password Protection is not
   available on Hobby.
4. Verify protection before sharing: open the deployment URL in a
   private/incognito window signed out of Vercel — it must demand
   authentication. Also check any production domain assigned to the
   project the same way.
5. No env vars needed. If any are added later, keep secrets server-only.
6. Reviewers need Vercel accounts with access to the project (Hobby
   collaborator/shareable-link limits apply — check current limits in
   project settings).

## Known limitations / outstanding

- Years covered: 2020–2025 (single Census vintage). 2019 and earlier not
  yet ingested.
- CDE data update as agencies resubmit: e.g. the incident file's 2024
  total (11,932) already exceeds the static 2024 release (11,679).
  Snapshot retrieval date and hashes are recorded; re-run ingestion to
  refresh, and expect totals to move.
- State participation % is UCR-program-wide, not hate-crime-specific
  coverage; FBI hate-crime population coverage (95.3%, 2025) is national
  only in the published release.
- Offense-type counts count distinct types listed per incident in the
  flattened file, not FBI victim-level offense totals.
- Anti-Muslim module currently shows the FBI layer only. Curated layers
  (discrimination, documented Islamophobia, institution attacks) need a
  human-review workflow and correction process before launch.
- No frontend unit tests yet; data validation tests live in
  `scripts/test_snapshot.py`.
- `apps/api` remains upstream demo code (deferred); do not deploy it as
  part of the Observatory preview.
