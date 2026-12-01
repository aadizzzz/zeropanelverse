---
last_mapped_commit: f895789d7cb9933099556245086d4a11dd162d9e
last_mapped_at: 2026-12-01
---
<!-- refreshed: 2026-12-01 -->
# Testing Patterns

**Analysis Date:** 2026-12-01

## Test Framework

**Runner:**
- No automated unit, integration, or E2E test runner is installed or configured (`package.json` contains no `test` script and no `vitest`, `jest`, `mocha`, `playwright`, or `cypress` dependencies).
- Static verification relies on TypeScript (`5.9.3`), ESLint (`9.39.4` with `eslint-config-next` `16.2.6`), Next.js production builds (`next` `16.2.6`), and ad-hoc Node database inspection scripts in `scripts/`.

**Assertion Library:**
- None installed.

**Run Commands:**
```bash
npm run typecheck          # Type-check all TypeScript/TSX files (tsc --noEmit)
npm run lint               # Run ESLint flat config across repository (eslint .)
npm run build              # Compile production Next.js bundle & verify route types
node scripts/sync-db.mjs   # Verify Postgres connectivity & seed status (read-only)
```

## Existing Verification Scripts & Tooling

**Package Scripts (`package.json`):**
- `npm run typecheck` (`tsc --noEmit`): Passes cleanly with exit code `0` as of `2026-12-01`.
- `npm run lint` (`eslint .` using `eslint.config.mjs`): Currently exits with code `1` (`5` problems: `2` errors, `3` warnings):
  - Error `react-hooks/set-state-in-effect` at `src/components/NavSearchButton.tsx:11` (`setIsMac(...)` called synchronously in `useEffect`).
  - Error `react-hooks/set-state-in-effect` at `src/components/QuickSearchModal.tsx:79` (`setTitles([])` / `setUsers([])` / `setLoading(false)` called synchronously in `useEffect`).
  - Warning `@next/next/no-img-element` at `src/components/PosterArt.tsx:73` and `src/components/QuickSearchModal.tsx:373`.
  - Warning unused `eslint-disable-next-line no-var` directive at `src/lib/message-bus.ts:4`.
- `npm run build` (`next build`): Runs Next.js 16 production compilation and route/metadata validation.
- `npm run db:push` / `npm run db:generate` / `npm run db:studio`: Drizzle Kit schema push, migration generation, and studio commands configured in `drizzle.config.ts`.

**Repository Operational Scripts (`scripts/`):**
- `scripts/sync-db.mjs`: Reads `DATABASE_URL` from environment or `.env.local` (exits `0` cleanly when unset), upgrades `sslmode=require` to `sslmode=verify-full`, checks `SELECT count(*)::int AS count FROM titles;`, and verifies whether `jujutsu-kaisen-culling-game` exists.
- `scripts/verify-all.mjs`: Connects to Postgres using `.env.local` `DATABASE_URL` (`ssl: { rejectUnauthorized: false }`) and prints title counts by `format` plus top 6 `manhwa` and `manga` entries.
- `scripts/check-counts.mjs`: Prints `titles` row counts grouped by `format` and inspects `information_schema.columns` for `titles`.
- `scripts/seed-vast-catalog.mjs`: One-off AniList GraphQL catalog seeder (ingests 100 anime, 80 manga, 70 manhwa into `titles` via `ON CONFLICT (slug) DO UPDATE`).
- `scripts/download-posters.js`: Windows-specific script (`curl.exe`) downloading local fallback poster images into `public/posters/`.

**GRAVITAS Verification Scripts (`.agents/skills/gravitas/scripts/`):**
- `.agents/skills/gravitas/scripts/run-checks.sh`: Shell check runner (`set -euo pipefail`) that detects `package.json` / `tsconfig.json` and sequentially runs:
  1. `npx tsc --noEmit`
  2. `npm run lint` (if `"lint"` exists in `package.json`)
  3. `npm test` (if `"test"` exists in `package.json` — currently skipped)
  4. `npm run build` (if `"build"` exists in `package.json`)
  - Requires a Bash environment on Windows (Git Bash or WSL) and exits non-zero whenever `npm run lint` fails.
- `.agents/skills/gravitas/scripts/verify.sh`: Verification chain running `tsc --noEmit`, `npx eslint . --max-warnings 0`, and `vitest`/`jest` if present. Note two constraints in this repo: `detect_language()` returns `unknown` unless `typescript` is passed explicitly (`bash .agents/skills/gravitas/scripts/verify.sh typescript`) because `package.json` lacks `vitest`/`jest`/`mocha`, and `--max-warnings 0` treats the 3 existing ESLint warnings as failures.
- `.agents/skills/gravitas/scripts/verify.py` and `.agents/skills/gravitas/scripts/detect_project.py`: Python validator discovery helpers (`gravitas_verify`), falling back to `npx tsc --noEmit` when no test runner is declared.

## Test File Organization

**Location:**
- No test files (`*.test.ts`, `*.test.tsx`, `*.spec.ts`, `*.spec.tsx`) or `tests/` / `__tests__/` directories exist in `src/` or `scripts/`.

**Naming:**
- Not established yet. When adding unit/integration tests, co-locate `*.test.ts` beside pure modules (e.g., `src/lib/lens-shared.test.ts`) or place E2E specs in `tests/` so `.agents/skills/gravitas/scripts/detect_project.py` (`has_tests` check) detects them automatically.

**Structure:**
```text
src/
├── app/api/health/route.ts      # Live Postgres + Neon service readiness probe
├── app/api/neon/status/route.ts # Full Neon subsystem verification endpoint
scripts/
├── sync-db.mjs                  # Non-destructive Postgres connectivity & seed check
├── verify-all.mjs               # Catalog count & sample row check
└── check-counts.mjs             # Format count & schema column check
.agents/skills/gravitas/scripts/
├── run-checks.sh                # Standard typecheck -> lint -> build gate
└── verify.sh                    # Strict typecheck -> eslint (--max-warnings 0) gate
```

## Test Structure

**Suite Organization:**
- Not established (no test runner installed). Verification currently executes as sequential CLI checks and live HTTP endpoint probes rather than `describe`/`it` suites.

**Patterns:**
- Read-only Postgres verification scripts (`scripts/sync-db.mjs`) connect via `pg.Pool`, run parameterized or read-only `SELECT` checks, log structured status lines, call `await pool.end()`, and exit `1` on error.
- Live runtime health routes (`src/app/api/health/route.ts`, `src/app/api/neon/status/route.ts`) run parallel `Promise.all` probes across Postgres (`now()` + table counts), Auth session resolution, Realtime `realtime.seal(...)`, Object Storage `probeObjectStorage()`, AI Gateway `fetchGatewayCatalog()`, and Neon Functions `probeFunctionEndpoint(...)`.

## Mocking

**Framework:** Not configured.

**Patterns:**
- Production runtime guards use explicit environment checks (`hasNeonAuthConfig()`, `hasRealtimeConfig()`, `hasObjectStorageConfig()`, `hasAiGatewayConfig()`, `hasNeonFunctionsConfig()`) so unconfigured subsystems return graceful `503` or `{ configured: false }` responses without throwing.

**What to Mock:**
- When adding unit tests, mock external HTTP/SDK boundaries (`https://graphql.anilist.co` in `src/lib/anilist.ts`, `@neon/auth/next/server` in `src/lib/auth/server.ts`, `files-sdk` in `src/lib/storage.ts`, `@neon/ai-sdk-provider` in `src/lib/ai-gateway.ts`, and `next/headers` cookies).

**What NOT to Mock:**
- Do not mock pure domain calculations (`normalizeLens`, `canSee`, `hasOpenAccess`, `levelFit`, `powerTier` in `src/lib/lens-shared.ts`, `slugify` / `determineFormat` / `transformAniListToTitle` in `src/lib/anilist.ts`, `allowMessageSend` / `isSameOriginRequest` in `src/lib/messages-server.ts`, and `fetchWithRetry` backoff logic in `src/lib/net.ts`).

## Fixtures and Factories

**Test Data:**
- Domain seed fixtures already exist in `src/lib/seed-data.ts` (`seedTitles`, `seedPanels`), `src/lib/seed-franchise.ts` (`seedNodes`, `seedOpenPanels`), and `src/lib/db-init.ts` (`demoUsers`: `panelnewbie`, `midwatch_mira`, `archivist_k`).

**Location:**
- `src/lib/seed-data.ts` and `src/lib/seed-franchise.ts` (shared between DB initialization in `src/lib/db-init.ts` and offline catalog fallbacks).

## Coverage

**Requirements:** None enforced.

**View Coverage:**
- Not available (no coverage tool configured).

## Test Coverage Gaps

**High Priority — Authentication, Authorization & Spoiler Gating:**
- **What's not tested:** `signupAction`, `verifyEmailOtpAction`, `loginAction`, and pre-Neon `scrypt` password migration in `src/lib/actions.ts` and `src/lib/auth.ts`; `emailVerified === true` enforcement in `getCurrentUser()`; `canSee()`, `hasOpenAccess()`, `normalizeLens()`, and server-side withholding of Open Floor / veiled tiers in `src/lib/lens-shared.ts`, `src/app/title/[slug]/page.tsx`, and `src/app/panels/page.tsx`.
- **Files:** `src/lib/actions.ts`, `src/lib/auth.ts`, `src/lib/auth/server.ts`, `src/lib/lens-shared.ts`, `src/app/title/[slug]/page.tsx`, `src/app/panels/page.tsx`
- **Risk:** Regressions could expose heavy spoilers to Beginner safe-mode users, break OTP account verification, or lock out legacy password accounts.

**High Priority — Direct Messaging, Security Guards & Realtime Sealing:**
- **What's not tested:** Zod payload validation, `allowMessageSend()` burst rate limiting (`25` msgs / `10s`), `isSameOriginRequest()` origin/Sec-Fetch-Site CSRF protection, `escapeLikePattern()` wildcard escaping, `markConversationRead()`, SSE stream cleanup (`src/app/api/messages/stream/route.ts`), and `@neon/realtime-drizzle` `snake_case` column contract (`src/lib/realtime-queries.ts`).
- **Files:** `src/lib/messages-server.ts`, `src/lib/realtime-queries.ts`, `src/app/api/messages/route.ts`, `src/app/api/messages/live/route.ts`, `src/app/api/messages/stream/route.ts`
- **Risk:** Silent breakage in Neon Realtime query sealing (`assertResultNamesMatchSelection`), CSRF bypasses on mutating API routes, or unread count drift.

**Medium Priority — File Uploads, AI Gateway, AniList Ingestion & Drizzle Queries:**
- **What's not tested:** MIME validation and `2 MB` size enforcement in `src/app/api/uploads/avatar/route.ts` and `src/lib/storage.ts`; `fetchWithRetry` retry conditions (`src/lib/net.ts`); AI Gateway billing error mapping (`402`) and lens prompt injection (`src/app/api/ai/ask/route.ts`, `src/lib/ai-gateway.ts`); JWT verification in `src/functions/archive.ts`; Drizzle SQL subquery column disambiguation (`src/app/library/page.tsx`, `src/app/api/search/route.ts`).
- **Files:** `src/app/api/uploads/avatar/route.ts`, `src/lib/storage.ts`, `src/lib/net.ts`, `src/lib/ai-gateway.ts`, `src/lib/anilist.ts`, `src/functions/archive.ts`, `src/app/library/page.tsx`, `src/app/api/search/route.ts`
- **Risk:** Runtime PostgreSQL `42702` ambiguous column errors (`src/app/library/page.tsx:136,139`), broken avatar cleanup, or unhandled upstream timeouts.

**Low Priority — Client Interactive Components & Responsive Messenger Shell:**
- **What's not tested:** Optimistic send/retry UI and `visualViewport` mobile keyboard layout locking in `src/components/Messenger.tsx`, debounced modal search in `src/components/QuickSearchModal.tsx`, tab switching in `src/components/TierPanels.tsx`, and franchise tree expansion in `src/components/FranchiseTree.tsx`.
- **Files:** `src/components/Messenger.tsx`, `src/components/QuickSearchModal.tsx`, `src/components/TierPanels.tsx`, `src/components/FranchiseTree.tsx`, `src/components/PanelThread.tsx`
- **Risk:** Mobile layout regressions (`1023px` breakpoint), hydration/effect bugs (`react-hooks/set-state-in-effect`), or broken optimistic rollback on follow/message actions.

## Verification Workflows

**Current Pre-Merge / Post-Change Gate:**
1. Run static type checking: `npm run typecheck`
2. Run ESLint: `npm run lint` (or via Git Bash/WSL: `bash .agents/skills/gravitas/scripts/run-checks.sh`)
3. Run production build to catch RSC/Client boundary and route metadata errors: `npm run build`
4. Verify database connectivity when `.env.local` is configured: `node scripts/sync-db.mjs`
5. Smoke-check live subsystems when dev server is running (`npm run dev`):
   - `GET http://localhost:3000/api/health` — confirms Postgres `select 1`, seeding, and service env presence.
   - `GET http://localhost:3000/api/neon/status` — probes Postgres latency/counts, Auth session, Object Storage, AI Gateway catalog, Neon Functions (`/`, `/health`), and Realtime sealing.
   - `GET http://localhost:3000/api/ai/models` — confirms Neon AI Gateway model catalog and credit status.

**CI Pipeline Status:**
- No `.github/workflows/` CI pipeline is present; all checks are executed manually or via GRAVITAS verification scripts locally.

**Adding Automated Tests (Recommended Baseline):**
- Install `vitest` for fast unit tests on pure modules (`src/lib/lens-shared.ts`, `src/lib/net.ts`, `src/lib/anilist.ts`, `src/lib/messages-server.ts`) and wire `"test": "vitest run"` in `package.json` so `.agents/skills/gravitas/scripts/run-checks.sh` and `verify.sh` execute automated suites automatically.
- Add Playwright E2E specs under `tests/` to cover auth OTP flow, spoiler lens gating (`/title/[slug]`, `/panels`), and mobile/desktop `/messages` flows.

---

*Testing analysis: 2026-12-01*
