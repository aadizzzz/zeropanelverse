---
last_mapped_commit: f895789d7cb9933099556245086d4a11dd162d9e
last_mapped_at: 2026-12-01
---
<!-- refreshed: 2026-12-01 -->
# External Integrations

**Analysis Date:** 2026-12-01

## APIs & External Services

**Neon AI Gateway (LLM Routing & Lens-Aware Briefings):**
- Provides unified LLM model discovery and text completion routed by audience experience lens (`beginner`, `mediocre`, `elite`) in `src/lib/ai-gateway.ts` and `src/functions/archive.ts`.
  - SDK/Client: `@neon/ai-sdk-provider` (`createNeon`, `neon`) + `ai` (`generateText`), wrapped with retry helper `fetchWithRetry` (`src/lib/net.ts`) and IPv4-first DNS ordering (`setDefaultResultOrder("ipv4first")`).
  - Endpoints & Routes:
    - Model catalog fetch (`GET ${NEON_AI_GATEWAY_BASE_URL}/v1/models` with Bearer token) exposed via `GET /api/ai/models` (`src/app/api/ai/models/route.ts`) and checked in `GET /api/neon/status` (`src/app/api/neon/status/route.ts`).
    - Prompt completion (`default` model `openai/gpt-4o-mini`, grounded in PostgreSQL `titles`, `title_nodes`, and spoiler-filtered `panels`) exposed via `POST /api/ai/ask` (`src/app/api/ai/ask/route.ts`) and consumed by `AskArchiveAI` (`src/components/AskArchiveAI.tsx`) on `src/app/title/[slug]/page.tsx`.
    - Secondary function endpoint `POST /ai/briefing` in `src/functions/archive.ts` (`neon(modelId)`).
  - Error/Quota Handling: Detects `402`/`403` (`paid_plan_required`, `insufficient_quota`, `credits`) and surfaces a Neon Organization Billing Console recovery link (`src/lib/ai-gateway.ts`, `src/components/AskArchiveAI.tsx`).
  - Auth: `NEON_AI_GATEWAY_BASE_URL`, `NEON_AI_GATEWAY_TOKEN`.

**Neon Functions (Edge/Serverless Hono Microservice):**
- Hosts standalone TypeScript HTTP functions declared in `neon.ts`: `hello` (`./hello.ts`) and `archive` (`./src/functions/archive.ts`).
  - SDK/Client: `@neon/functions` (`attachDatabasePool`), `@neon/env` (`functionBaseUrl`), `hono`, `jose`, plus browser `fetch` in `src/components/NeonActivityCard.tsx` and server probes in `src/lib/neon-functions.ts`.
  - Archive Function Routes (`src/functions/archive.ts`, CORS `origin: "*"`):
    - `GET /` — Returns `titles` count and DB timestamp.
    - `GET /health` — Returns `titles`, `panels`, and `users` counts.
    - `GET /me/activity` — Requires `Authorization: Bearer <jwt>` minted by `authClient.token()`, verified against Neon Auth JWKS; returns user stats (`panels_count`, `watchlist_count`, `following_count`, `followers_count`, `unread_messages`) and recent panels for `src/components/NeonActivityCard.tsx` on `src/app/profile/page.tsx`.
    - `POST /ai/briefing` — Executes AI Gateway completion against `public.titles` context.
  - Auth: `NEON_BRANCH_ID`, `NEON_FUNCTION_HOST_SUFFIX` (URL resolution via `functionBaseUrl`); `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL` (JWT verification); `DATABASE_URL` (Postgres queries).

**AniList GraphQL API & External Media CDNs:**
- Dynamically augments the local PostgreSQL catalog with 100,000+ anime, manga, and manhwa entries and cover artwork (`https://graphql.anilist.co`).
  - Client: Native `fetch` POST GraphQL client (`queryAniList`, `searchAniList`, `fetchAniListByQuery`, `cacheAniListTitle`) with a 7-second `AbortController` timeout in `src/lib/anilist.ts`, plus bulk seeder `scripts/seed-vast-catalog.mjs`.
  - Auth: None (public AniList GraphQL endpoint).
  - Integration Points:
    - Live search fallback/augmentation in `GET /api/search` (`src/app/api/search/route.ts`) when local DB matches `< limit`.
    - Catalog search augmentation on `src/app/library/page.tsx` when query `q` returns `< 24` local rows.
    - On-demand title lookup & persistence in `src/app/title/[slug]/page.tsx` (`generateMetadata` and `TitlePage`) when a slug is missing from local `titles` and `seedTitles`.
    - Upserts resolved entries into `titles` and creates a canonical entry in `title_nodes` with synthesized beginner/mediocre/elite tier guides (`synthesizeTiers`).
- **External Cover & Poster Media:**
  - `PosterArt` (`src/components/PosterArt.tsx`) and `QuickSearchModal` (`src/components/QuickSearchModal.tsx`) load external `posterUrl` values (e.g., AniList CDN URLs stored in `titles.poster_url`) directly via `<img>` and fall back on error to local `/posters/${slug}.jpg` or generative CSS/glyph art.
  - `scripts/download-posters.js` fetches static fallback posters into `public/posters/*.jpg` from `cdn.myanimelist.net` and `upload.wikimedia.org`.

**Search Engine & Structured Data Integration:**
- Publishes Google Search Console verification metadata (`NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` in `src/app/layout.tsx`, `src/lib/seo.ts`), Schema.org JSON-LD graphs (`WebSite`, `Organization`, `TVSeries`, `Book`, `ProfilePage`, `BreadcrumbList`), `/robots.txt` (`src/app/robots.ts`), `/sitemap.xml` (`src/app/sitemap.ts`), `/manifest.webmanifest` (`src/app/manifest.ts`), and `/opengraph-image` (`src/app/opengraph-image.tsx`).

## Data Storage

**Databases:**
- **Neon Postgres / PostgreSQL**
  - Connection: `DATABASE_URL` (runtime pool in `src/db/index.ts`, `src/functions/archive.ts`, `src/lib/realtime.ts`, `scripts/sync-db.mjs`) and `DATABASE_URL_UNPOOLED` (schema push/migrations in `drizzle.config.ts`). Note `scripts/seed-vast-catalog.mjs`, `scripts/verify-all.mjs`, and `scripts/check-counts.mjs` parse `DATABASE_URL` directly from `.env.local` using `fs.readFileSync`.
  - Client: `pg` `Pool` (`max: 5`, `connectionTimeoutMillis: 10000`, `idleTimeoutMillis: 15000`, `allowExitOnIdle: true`) wrapped by `drizzle-orm/node-postgres` in `src/db/index.ts`, normalizing `sslmode=require` to `sslmode=verify-full`.
  - Schema (`src/db/schema.ts`): `users` (stores `neonAuthId`, `avatarKey`, `experienceLevel`, `spoilerMode`), `sessions`, `titles`, `title_nodes`, `panels`, `panel_votes`, `watchlist`, `stream_waitlist`, `follows`, `direct_messages`.
  - Cross-schema read: `signupAction` (`src/lib/actions.ts`) queries `neon_auth."user"` directly to check `emailVerified` status on duplicate-email signups.
  - Auto-seeding: `ensureSeeded()` (`src/lib/db-init.ts`) seeds initial catalog, timeline nodes, panels, demo users, follows, and sample DMs if `titles` is empty.

**File Storage:**
- **Neon Object Storage (S3-compatible private bucket `uploads`)**
  - Bucket declared in `neon.ts` (`buckets: { uploads: { access: "private" } }`).
  - Client: `files-sdk` (`Files` with `files-sdk/neon` adapter in `src/lib/storage.ts`, backed by `@aws-sdk/client-s3`, `@aws-sdk/s3-presigned-post`, `@aws-sdk/s3-request-presigner`).
  - Auth/Env Vars: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`.
  - Implementation:
    - `POST /api/uploads/avatar` & `DELETE /api/uploads/avatar` (`src/app/api/uploads/avatar/route.ts`): validates authenticated user, MIME (`image/png`, `image/jpeg`, `image/webp`, `image/gif`), and size (`<= 2 MB`), uploads under `avatars/user-${userId}-...`, updates `users.avatar_key`, and deletes replaced objects.
    - Signed Read URLs (`3600`s TTL): generated via `getSignedStorageUrl()` (`src/lib/storage.ts`) inside `getCurrentUser()` (`src/lib/auth.ts`), `src/app/u/[username]/page.tsx`, and `GET /api/avatars/[username]` (`src/app/api/avatars/[username]/route.ts`, returning JSON or `302` redirect).
    - Health probe: `probeObjectStorage()` lists `"avatars/"` for `GET /api/neon/status` (`src/app/api/neon/status/route.ts`).

**Caching & Realtime Transport:**
- **Caching:** No external cache (Redis/Memcached). Uses React per-request `cache()` for `getCurrentUser` (`src/lib/auth.ts`), process-level singletons (`globalThis.__neonPgPool`, `cachedAuth`, `cachedGateway`, `uploadsBucket`, `realtimeSingleton`, `seedPromise`), and PostgreSQL persistence for cached AniList titles (`cacheAniListTitle` in `src/lib/anilist.ts`).
- **Neon Realtime (WebSocket Live Queries):**
  - Enabled in `neon.ts` (`preview: { realtime: true }`).
  - Server setup (`src/lib/realtime.ts`): `createRealtime({ secret: NEON_REALTIME_SECRET, db: getRealtimeDatabaseName(), adapter: drizzleAdapter() })`.
  - Live query builders (`src/lib/realtime-queries.ts`): `buildThreadMessagesLiveQuery`, `buildInboxMessagesLiveQuery`, `buildTitlePanelsLiveQuery` (using exact snake_case PostgreSQL column aliases required by `@neon/realtime-drizzle`).
  - Query sealing & txid read-your-writes consistency:
    - SSR sealing in `src/app/messages/page.tsx` and on-demand sealing via `POST /api/messages/live` (`src/app/api/messages/live/route.ts`).
    - Message mutations (`createDirectMessage`, `markConversationRead` in `src/lib/messages-server.ts`) return `pg_current_xact_id()::text` so `Messenger` (`src/components/Messenger.tsx`, `src/components/MessengerParts.tsx`) can call `awaitTxId` before reconciling optimistic messages.
  - Client transport: `RealtimeRoot` (`src/components/RealtimeRoot.tsx`, mounted in `src/app/layout.tsx`) connects `createRealtimeClient` using `NEON_REALTIME_URL` / `NEXT_PUBLIC_NEON_REALTIME_URL` and `drizzleParsers`; `LiveInboxSubscriber` and `LiveThreadSubscriber` (`src/components/MessengerParts.tsx`) subscribe via `useLiveQuery`.
  - Fallbacks: `Messenger.tsx` falls back to REST polling (`/api/messages` every 3.5s for threads, 6.5s for inbox) when Realtime is unconfigured or not `"live"`. An auxiliary in-memory `EventEmitter` SSE endpoint (`GET /api/messages/stream` in `src/app/api/messages/stream/route.ts` backed by `src/lib/message-bus.ts`) also exists on the server, though no client component currently connects to it via `EventSource`.

## Authentication & Identity

**Auth Provider:**
- **Neon Auth (Managed Better Auth)**
  - Enabled in `neon.ts` (`auth: true`).
  - Client/Server SDKs: `createAuthClient()` from `@neon/auth/next` (`src/lib/auth/client.ts`) and `createNeonAuth()` from `@neon/auth/next/server` (`src/lib/auth/server.ts`).
  - Required env vars: `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` (minimum 32 chars enforced in `src/lib/auth/server.ts`), and `NEON_AUTH_JWKS_URL` (used for Function JWT verification).
  - **Proxy & Auth Route Handler:**
    - `src/proxy.ts` invokes `getAuth().middleware({ loginUrl: "/login", publicRoutes: [...] })` for non-static routes when Neon Auth env vars are configured.
    - `src/app/api/auth/[...path]/route.ts` forwards `GET`, `POST`, `PUT`, `DELETE`, and `PATCH` requests to `getAuth().handler()`.
  - **Signup, Email OTP & Legacy Migration (`src/lib/actions.ts`, `src/components/AuthPanel.tsx`):**
    - `signupAction` registers via `getAuth().signUp.email()` and blocks provisioning `public.users` until email OTP verification succeeds (`verifyEmailOtpAction` / `resendVerificationOtpAction` via `getAuth().emailOtp`).
    - `loginAction` authenticates via `getAuth().signIn.email()`, enforces `emailVerified === true`, and transparently provisions pre-existing scrypt-hashed demo/legacy users (`verifyPassword` in `src/lib/auth.ts`) into Neon Auth on valid login.
    - `getCurrentUser()` (`src/lib/auth.ts`) validates the Neon Auth session, enforces `emailVerified === true`, lazily creates/links the `public.users` row via `resolveOrProvisionSessionUser`, and attaches a presigned `avatarUrl`. (Legacy cookie-based `createSession`/`sessions` table with `zpv_session` remains in `src/lib/auth.ts` and `src/db/schema.ts`; `destroySession()` calls `getAuth().signOut()` and clears `zpv_session`.)

**Authentication & Authorization Boundaries:**
- **Public Read Routes:** `/`, `/library`, `/timeline`, `/panels`, `/streaming`, `/search`, `/title/[slug]`, `/u/[username]`, `/api/health`, `/api/neon/status`, `/api/titles`, `/api/search`, `/api/ai/models`, `/api/ai/ask`, `/api/avatars/[username]`, and `/api/auth/[...path]`.
- **Authenticated App Pages:** `src/app/profile/page.tsx` redirects unauthenticated visitors to `/login`; `src/app/messages/page.tsx` gates the Messenger UI behind a login prompt when `!user`; `src/app/login/page.tsx` and `src/app/signup/page.tsx` redirect signed-in users to `/profile`.
- **Authenticated APIs & Mutating Controls:**
  - `GET/POST/PATCH /api/messages` (`src/app/api/messages/route.ts`), `POST /api/messages/live` (`src/app/api/messages/live/route.ts`), `GET /api/messages/stream` (`src/app/api/messages/stream/route.ts`), and `POST/DELETE /api/uploads/avatar` (`src/app/api/uploads/avatar/route.ts`) require `getCurrentUser()` (`401` otherwise).
  - Mutating JSON endpoints (`/api/messages` `POST`/`PATCH`, `/api/messages/live` `POST`) enforce `isSameOriginRequest` CSRF validation (`sec-fetch-site` and `origin` vs `host`/`x-forwarded-host`) in `src/lib/messages-server.ts`, plus a per-user in-memory DM rate limit (`25` messages / `10s` via `allowMessageSend`).
  - Server Actions (`updateProfileAction`, `createPanelAction`, `deletePanelAction`, `votePanelAction`, `watchlistAction`, `followUserAction`, `sendMessageAction`, `markMessagesReadAction` in `src/lib/actions.ts`) require `getCurrentUser()`; `createPanelAction` additionally blocks `beginner` users from posting to the `open` floor room.
- **Cross-Origin JWT Boundary (Neon Functions):** `NeonActivityCard` (`src/components/NeonActivityCard.tsx`) mints a Neon Auth JWT via `authClient.token()` and sends it as a Bearer token to `archive` Function `/me/activity`, where `src/functions/archive.ts` verifies signature and issuer against `NEON_AUTH_JWKS_URL` using `jose`.

## Monitoring & Observability

**Error Tracking:**
- None (no Sentry, Datadog, or OpenTelemetry SDK configured). React render errors are caught by `src/app/error.tsx` and `src/app/global-error.tsx`.

**Health Checks & Logs:**
- Server/client diagnostics log via `console.error` and `console.warn`.
- `GET /api/health` (`src/app/api/health/route.ts`) verifies `SELECT 1`, seeding status, and boolean presence of all 6 Neon services (`postgres`, `auth`, `aiGateway`, `objectStorage`, `functions`, `realtime`).
- `GET /api/neon/status` (`src/app/api/neon/status/route.ts`) runs live probes against Postgres (`titles`, `panels`, `users`, `direct_messages` counts + latency), Auth config/session, Neon Object Storage (`probeObjectStorage`), Neon AI Gateway (`fetchGatewayCatalog`), Neon Functions (`hello` `/`, `archive` `/health`), and Neon Realtime (`realtime.seal`).

## CI/CD & Deployment

**Hosting:**
- Next.js SSR application configured for Vercel (`VERCEL_URL` handling in `src/lib/seo.ts`, `force-dynamic` routes) paired with Neon managed cloud services (`neon.ts`, including 7-day auto-expire TTL on non-default Neon preview branches).

**CI Pipeline:**
- None detected (no `.github/workflows` or CI pipeline config files exist in the repository).

## Environment Configuration

**Required & Optional Env Vars (names from `.env.example` and code references):**
- **PostgreSQL / Drizzle:**
  - `DATABASE_URL` — Consumed in `src/db/index.ts`, `src/lib/auth.ts`, `src/lib/db-init.ts`, `src/lib/realtime.ts`, `src/functions/archive.ts`, `src/app/api/health/route.ts`, `drizzle.config.ts`, `scripts/sync-db.mjs`, and parsed from `.env.local` by `scripts/seed-vast-catalog.mjs`, `scripts/verify-all.mjs`, `scripts/check-counts.mjs`.
  - `DATABASE_URL_UNPOOLED` — Consumed in `drizzle.config.ts` for schema push/migrations.
- **Neon Auth:**
  - `NEON_AUTH_BASE_URL` — Consumed in `src/lib/auth/server.ts`, `src/functions/archive.ts`, `src/app/api/health/route.ts`, `src/app/api/neon/status/route.ts`.
  - `NEON_AUTH_JWKS_URL` — Consumed in `src/functions/archive.ts`, `src/app/api/neon/status/route.ts`.
  - `NEON_AUTH_COOKIE_SECRET` — Consumed in `src/lib/auth/server.ts` (`>= 32` characters required).
- **Neon AI Gateway:**
  - `NEON_AI_GATEWAY_BASE_URL` — Consumed in `src/lib/ai-gateway.ts`, `src/app/api/health/route.ts` (and implicitly by `@neon/ai-sdk-provider`).
  - `NEON_AI_GATEWAY_TOKEN` — Consumed in `src/lib/ai-gateway.ts` (and implicitly by `@neon/ai-sdk-provider`).
- **Neon Object Storage (S3):**
  - `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3` — Checked in `src/lib/storage.ts` and `src/app/api/health/route.ts`; read alongside `AWS_REGION` by `files-sdk/neon` and AWS S3 SDKs.
- **Neon Branch & Functions:**
  - `NEON_BRANCH` — Consumed in `src/app/api/health/route.ts`, `src/app/api/neon/status/route.ts`, `src/functions/archive.ts`.
  - `NEON_BRANCH_ID`, `NEON_FUNCTION_HOST_SUFFIX` — Checked in `src/lib/neon-functions.ts` (`functionBaseUrl` via `@neon/env`) and `src/app/api/health/route.ts`.
- **Neon Realtime:**
  - `NEON_REALTIME_URL` — Consumed in `src/lib/realtime.ts` and `src/app/api/health/route.ts`.
  - `NEXT_PUBLIC_NEON_REALTIME_URL` — Fallback client/server WebSocket URL consumed in `src/lib/realtime.ts` and passed to `RealtimeRoot` in `src/app/layout.tsx`.
  - `NEON_REALTIME_SECRET` — Consumed in `src/lib/realtime.ts` to seal live queries.
- **SEO & Platform Runtime:**
  - `NEXT_PUBLIC_SITE_URL` — Canonical site origin in `src/lib/seo.ts`.
  - `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` — Search Console verification tag in `src/lib/seo.ts` / `src/app/layout.tsx`.
  - `VERCEL_URL` — Fallback deployment host in `src/lib/seo.ts`.
  - `NODE_ENV` — Controls `pg` pool caching (`src/db/index.ts`), cookie `secure` flag (`src/lib/auth.ts`), and Realtime `debugMode` (`src/lib/realtime.ts`).

**Secrets Location:**
- Local `.env.local` and `.neon` files exist in the repo root and are excluded from git via `.gitignore`; template keys live in `.env.example`.

## Webhooks & Callbacks

**Incoming:**
- `/api/auth/[...path]` (`src/app/api/auth/[...path]/route.ts`) — Catch-all Managed Better Auth handler receiving Neon Auth session, sign-in/sign-up, OTP, and callback requests.

**Outgoing:**
- None (no outbound webhook emitters; all external communication is synchronous request/response or WebSocket query subscription).

---

*Integration audit: 2026-12-01*
