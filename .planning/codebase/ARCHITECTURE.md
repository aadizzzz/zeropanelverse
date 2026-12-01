---
last_mapped_commit: f895789d7cb9933099556245086d4a11dd162d9e
last_mapped_at: 2026-12-01
---
<!-- refreshed: 2026-12-01 -->
# Architecture

**Analysis Date:** 2026-12-01

## System Overview

ZeroPanelVerse is a full-stack **Next.js 16 (App Router) + React 19 + TypeScript** platform backed by **PostgreSQL (Drizzle ORM)** and the **Neon serverless suite** (`@neon/auth`, `@neon/realtime`, `@neon/ai-sdk-provider`, `files-sdk` object storage, and standalone Hono-based Neon Functions), augmented by live catalog ingestion from the **AniList GraphQL API**.

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                         Browser / Client Runtime                             │
│  React 19 Client Components (`src/components/*.tsx`)                         │
│  • `RealtimeRoot.tsx` (@neon/realtime-react WebSocket client)                │
│  • `NavSearchButton.tsx` + `QuickSearchModal.tsx` (Cmd/Ctrl+K, `/api/search`)│
│  • `LensBar.tsx`, `TierPanels.tsx`, `FranchiseTree.tsx` (Server Actions)     │
│  • `Messenger.tsx` + `MessengerParts.tsx` (useLiveQuery + VisualViewport)    │
│  • `NeonActivityCard.tsx` (`authClient.token()` -> Neon Function Bearer JWT) │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │ HTTPS / RSC / Server Actions / WebSocket
                                ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                  Next.js 16 App Router & Proxy Boundary                      │
│  • `src/proxy.ts` (`proxy` export -> `@neon/auth/next/server` middleware)    │
│  • App Router Pages (`src/app/**/page.tsx`, `src/app/layout.tsx`)            │
│  • REST Route Handlers (`src/app/api/**/route.ts`)                           │
│  • Server Actions (`src/lib/actions.ts`)                                     │
└──────────────┬───────────────────────────────────────┬───────────────────────┘
               │                                       │
               ▼                                       ▼
┌──────────────────────────────────────┐ ┌─────────────────────────────────────┐
│       Core Services & Data           │ │   External & Neon Cloud Services    │
│  • `src/db/index.ts` (`pg.Pool`)     │ │  • Neon Auth (`@neon/auth`)         │
│  • `src/db/schema.ts` (10 tables)    │ │  • Neon Realtime (`@neon/realtime`) │
│  • `src/lib/auth.ts` (user linking)  │ │  • Neon AI Gateway (`ai` + provider)│
│  • `src/lib/lens.ts` & `lens-shared` │ │  • Neon Object Storage (`files-sdk`)│
│  • `src/lib/messages-server.ts`      │ │  • Neon Functions (`src/functions/`)│
│  • `src/lib/db-init.ts` (auto-seed)  │ │  • AniList GraphQL (`anilist.ts`)   │
└──────────────────────────────────────┘ └─────────────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| Request Proxy | Enforces Neon Auth route protection for non-public paths (e.g., `/profile`) | `src/proxy.ts` |
| Root Shell | Loads session user + reading lens, injects JSON-LD, wraps `<RealtimeRoot>`, `<Nav>`, `<LensBar>`, footer | `src/app/layout.tsx` |
| Auth & Session Resolution | Resolves Neon Auth session to `public.users`, auto-provisions/links `neonAuthId`, signs avatar URLs | `src/lib/auth.ts`, `src/lib/auth/server.ts`, `src/lib/auth/client.ts` |
| Server Mutations | 16 `"use server"` actions for auth/OTP, lens cookie/profile, panels, votes, watchlist, follows, DMs, waitlist | `src/lib/actions.ts` |
| Reading Lens Engine | Computes `beginner`/`mediocre`/`elite` depth & `safe`/`mild`/`full` spoiler permissions (`canSee`, `hasOpenAccess`, `levelFit`) | `src/lib/lens.ts`, `src/lib/lens-shared.ts` |
| Relational Schema & Pool | IPv4-first singleton `pg.Pool` (`sslmode=verify-full`) and 10 Drizzle PostgreSQL tables | `src/db/index.ts`, `src/db/schema.ts` |
| Idempotent Auto-Seeder | Fast-path checks `titles`, seeds 25 base titles, demo users, franchise nodes, follows, and initial DMs | `src/lib/db-init.ts`, `src/lib/seed-data.ts`, `src/lib/seed-franchise.ts` |
| Direct Messaging Engine | Validation (`zod`), rate limiting (25 msgs/10s), same-origin checks, `pg_current_xact_id()` `txid`, SSE bus | `src/lib/messages-server.ts`, `src/lib/message-bus.ts` |
| Neon Service Bridges | Sealing live queries, AI model catalog/completion, S3 presigned avatars, edge function probing | `src/lib/realtime.ts`, `src/lib/realtime-queries.ts`, `src/lib/ai-gateway.ts`, `src/lib/storage.ts`, `src/lib/neon-functions.ts` |
| Catalog Augmentation | Queries `graphql.anilist.co`, synthesizes 3-tier guides, upserts `titles` and default `title_nodes` | `src/lib/anilist.ts` |
| Edge Neon Functions | Standalone Hono HTTP endpoints for DB health, JWT-verified user activity (`/me/activity`), and AI briefing | `src/functions/archive.ts`, `hello.ts` |

## Pattern Overview

**Overall:** Server-First Next.js App Router monolith with perspective-filtered SSR, Drizzle PostgreSQL persistence, and Neon serverless edge/realtime extensions.

**Key Characteristics:**
- **Server-Side Spoiler Redaction:** Every title guide, franchise node (`mildNote`, `heavyNote`, `powerNote`), and community panel is filtered on the server using `getLens()` and `canSee()` before serialization to Client Components (`src/app/title/[slug]/page.tsx`, `src/app/panels/page.tsx`). Beginners with `safe` spoiler mode never receive `open` room entries or `mild`/`heavy` guide fields in the RSC payload.
- **On-Demand Catalog Hydration:** Search and title pages (`/library`, `/api/search`, `/title/[slug]`) query local PostgreSQL first, then fall back to live `graphql.anilist.co` lookups (`searchAniList`, `fetchAniListByQuery`) and persist synthesized 3-tier records into `titles` + `title_nodes` via `cacheAniListTitle()` (`src/lib/anilist.ts`).
- **Dual-Path Real-Time Messaging:** Direct messaging combines **Neon Realtime** WebSocket sealed queries (`@neon/realtime` + `@neon/realtime-drizzle` + `useLiveQuery` with PostgreSQL `txid` reconciliation) as primary live transport, an in-process **SSE EventEmitter** stream (`/api/messages/stream`), and visibility-aware **HTTP polling** fallback (`Messenger.tsx`).
- **Force-Dynamic Server Rendering:** Every data-backed App Router page (`page.tsx`, `library`, `timeline`, `panels`, `title/[slug]`, `streaming`, `search`, `login`, `signup`, `profile`, `u/[username]`, `messages`, `not-found.tsx`) and dynamic API routes declare `export const dynamic = "force-dynamic"` so cookie-based `zpv_lens` and session state render per request without stale static caching.

## Layers

### 1. Edge / Request Interception Layer
- **Purpose:** Intercepts incoming page requests before route rendering to enforce Neon Auth session routing when configured.
- **Location:** `src/proxy.ts`
- **Contains:** Next.js 16 `proxy()` function wrapping cached `getAuth().middleware({ loginUrl: "/login", publicRoutes: [...] })`.
- **Depends on:** `@neon/auth/next/server` via `src/lib/auth/server.ts`.
- **Used by:** Next.js runtime on all paths matching `config.matcher` (excludes `_next/static`, `_next/image`, `favicon.ico`, and static extensions).

### 2. Presentation Layer (App Router Pages & UI Components)
- **Purpose:** Server Components perform authenticated queries, lens filtering, and JSON-LD generation; Client Components provide interactive filtering, modals, real-time chat, forms, and optimistic updates.
- **Location:** `src/app/**/page.tsx`, `src/components/*.tsx`, `src/app/globals.css`
- **Contains:** 12 App Router page routes, 4 error/loading/not-found boundaries, 4 metadata generators (`manifest.ts`, `robots.ts`, `sitemap.ts`, `opengraph-image.tsx`), and 25 UI components (17 `"use client"`, 8 Server/isomorphic).
- **Depends on:** `src/lib/auth.ts`, `src/lib/lens.ts`, `src/lib/actions.ts`, `src/lib/seo.ts`, `src/db/index.ts`.

### 3. Application / API & Mutation Layer
- **Purpose:** Exposes form/client mutations via Next.js Server Actions and JSON/SSE HTTP endpoints for search, messaging, real-time query sealing, avatar uploads, AI briefings, auth proxy, and telemetry.
- **Location:** `src/lib/actions.ts`, `src/app/api/**/route.ts`, `src/lib/messages-server.ts`, `src/lib/ai-gateway.ts`, `src/lib/storage.ts`
- **Depends on:** `src/db/index.ts`, `src/lib/auth.ts`, `src/lib/db-init.ts`, `@neon/auth`, `@neon/realtime`, `@neon/ai-sdk-provider`, `files-sdk`.

### 4. Data & Persistence Layer
- **Purpose:** Manages PostgreSQL connection pooling, schema definitions, automatic startup seeding, and standalone Neon Function DB access.
- **Location:** `src/db/index.ts`, `src/db/schema.ts`, `src/lib/db-init.ts`, `src/lib/seed-*.ts`, `src/functions/archive.ts`
- **Contains:** 10 PostgreSQL tables (`users`, `sessions`, `titles`, `title_nodes`, `panels`, `panel_votes`, `watchlist`, `stream_waitlist`, `follows`, `direct_messages`) and TypeScript domain types (`ExperienceLevel`, `SpoilerMode`, `SpoilerGrade`, `PanelRoom`, `TitleTiers`, `TierInfo`).

## App Router Routes, API Endpoints & Server Actions

### App Router Pages (`src/app/`)

| Route | File | Access / Auth Gate | Key Responsibilities |
|-------|------|--------------------|----------------------|
| `/` | `src/app/page.tsx` | Public | Hero showcase, live DB format stats, ticker, 3 audience track cards, JJK spotlight, 24 featured `TitleCard`s, latest 3 panels |
| `/library` | `src/app/library/page.tsx` | Public | Tabbed catalog (`all`, `titles`, `users`), format/genre/level/sort filters (`LibraryFilters`), AniList search augmentation, `UserSearchResultCard` |
| `/search` | `src/app/search/page.tsx` | Public | Server-side redirect preserving query params to `/library?...` |
| `/timeline` | `src/app/timeline/page.tsx` | Public | Level-based suggested route (`levelFit`), era-grouped CSS `.tree` chronology, `PowerSpark` SVG curves |
| `/panels` | `src/app/panels/page.tsx` | Public (filtered by lens) | Community feed filtered by room (`lounge`/`open`) and kind (`review`/`view`/`suggestion`); enforces `hasOpenAccess` & `SpoilerVeil` |
| `/title/[slug]` | `src/app/title/[slug]/page.tsx` | Public (lens-guarded) | Dynamic per-title `--accent` theme, `PosterArt`, `WatchlistControls`, `FranchiseTree`, `TierPanels`, `AskArchiveAI`, `PanelThread`, AniList auto-import |
| `/streaming` | `src/app/streaming/page.tsx` | Public | ZeroPanel Stream 4-phase roadmap, planned titles, `WaitlistForm`, latest regional signups |
| `/login` | `src/app/login/page.tsx` | Guest-only (redirects `/profile` if signed in) | Renders `AuthPanel` in `"login"` mode |
| `/signup` | `src/app/signup/page.tsx` | Guest-only (redirects `/profile` if signed in) | Live counts + `AuthPanel` in `"signup"` mode with OTP verification |
| `/profile` | `src/app/profile/page.tsx` | **Protected** (proxy + `getCurrentUser()` redirect) | Signed-in user dashboard: watchlist grouped by status, authored panels, `ProfileEditor` (avatar upload), `NeonActivityCard`, logout |
| `/u/[username]` | `src/app/u/[username]/page.tsx` | Public | Public curator profile with signed avatar, follower/following/entry counts, `ProfileHeaderActions`, `ProfileFeedTabs` |
| `/messages` | `src/app/messages/page.tsx` | Auth-gated UI (shows sign-in CTA when signed out) | Loads titles, inbox snapshot, optional `?with=` thread, seals Neon Realtime queries, mounts `Messenger` |

### API Endpoints (`src/app/api/**`) & Neon Functions (`src/functions/`)

| Endpoint | File | Methods | Auth & Security | Purpose |
|----------|------|---------|-----------------|---------|
| `/api/auth/[...path]` | `src/app/api/auth/[...path]/route.ts` | `GET`, `POST`, `PUT`, `DELETE`, `PATCH` | Delegates to Neon Auth | Catch-all handler forwarding to `getAuth().handler()` (returns `503` if unconfigured) |
| `/api/titles` | `src/app/api/titles/route.ts` | `GET` | Public | Filters `titles` by `q`, `format`, `genre`, `limit` (max 60) |
| `/api/search` | `src/app/api/search/route.ts` | `GET` | Optional `getCurrentUser()` | Unified search (`type=all\|titles\|users`), augments titles via `searchAniList` + `cacheAniListTitle`, returns user follow status |
| `/api/messages` | `src/app/api/messages/route.ts` | `GET`, `POST`, `PATCH` | `getCurrentUser()` (`401`); `POST`/`PATCH` require `isSameOriginRequest()` (`403`) | Fetches inbox/thread/partner batches/user search; creates DMs (`txid` + rate limit); marks thread read |
| `/api/messages/live` | `src/app/api/messages/live/route.ts` | `POST` | `isSameOriginRequest()` + `getCurrentUser()` (`401`) | Seals `buildInboxMessagesLiveQuery` or `buildThreadMessagesLiveQuery` via `@neon/realtime` |
| `/api/messages/stream` | `src/app/api/messages/stream/route.ts` | `GET` | `getCurrentUser()` (`401`) | SSE stream (`text/event-stream`) subscribed to `src/lib/message-bus.ts` with 15s keep-alive |
| `/api/uploads/avatar` | `src/app/api/uploads/avatar/route.ts` | `POST`, `DELETE` | `getCurrentUser()` (`401`) | Uploads/deletes user avatars (`<= 2 MB`, PNG/JPEG/WebP/GIF) in Neon Object Storage (`uploads` bucket) |
| `/api/avatars/[username]` | `src/app/api/avatars/[username]/route.ts` | `GET` | Public | Signs `avatarKey` (3600s TTL) and returns `302` redirect or JSON (`?format=json`) |
| `/api/ai/models` | `src/app/api/ai/models/route.ts` | `GET` | Public | Queries `NEON_AI_GATEWAY_BASE_URL/v1/models` via `fetchGatewayCatalog()` |
| `/api/ai/ask` | `src/app/api/ai/ask/route.ts` | `POST` | Public (lens-scoped) | Gathers title + top 6 chronology nodes + top 4 panels (filtered for beginner), calls `askTitleAI()` |
| `/api/health` | `src/app/api/health/route.ts` | `GET` | Public | Probes DB (`select 1`), runs `ensureSeeded()`, reports boolean status of Neon service env vars |
| `/api/neon/status` | `src/app/api/neon/status/route.ts` | `GET` | Public (`getCurrentUser()` optional) | Deep probe across Postgres latency/counts, Auth, Object Storage, AI Gateway, Hello & Archive Functions, Realtime seal |
| Neon Fn `hello` | `hello.ts` | `GET` | Public | Smoke-test edge response (`"Hello from Neon Functions"`) |
| Neon Fn `archive` | `src/functions/archive.ts` | `GET`, `POST`, `OPTIONS` | CORS `*`; `/me/activity` requires Neon Auth `Bearer` JWT (`jose` JWKS) | Hono app serving `/`, `/health`, `/me/activity` (user stats + panels), and `/ai/briefing` |

### Server Actions (`src/lib/actions.ts`)

| Action | Auth Required | Tables / Cookies Mutated | Side Effects |
|--------|---------------|--------------------------|--------------|
| `setLensAction(level, spoilers)` | Optional | `users` (if signed in), `zpv_lens` cookie (1 yr) | `revalidatePath("/", "layout")` |
| `signupAction(_prev, form)` | Guest | `neon_auth."user"`, `users` (if immediately verified) | Sends OTP or redirects `/profile` |
| `verifyEmailOtpAction(_prev, form)` | Email OTP | `users` (upserts `neonAuthId`, profile fields) | Redirects `/profile` |
| `resendVerificationOtpAction(email)` | Guest | Neon Auth email OTP | Sends 6-digit verification code |
| `loginAction(_prev, form)` | Credentials | `users.neonAuthId` (on legacy scrypt migration) | Redirects `/profile` |
| `logoutAction()` | Session | `sessions`, `zpv_session` cookie, Neon Auth session | Redirects `/` |
| `updateProfileAction(_prev, form)` | `getCurrentUser()` | `users` (`displayName`, `bio`, `avatarGlyph`, `experienceLevel`, `spoilerMode`), `zpv_lens` cookie | `revalidatePath("/", "layout")` |
| `createPanelAction(_prev, form)` | `getCurrentUser()` + non-beginner for `open` room | `panels` | `revalidatePath` on `/title/[slug]`, `/panels`, `/profile` |
| `deletePanelAction(panelId)` | `getCurrentUser()` + owner check | `panels` | `revalidatePath("/profile")` |
| `revealPanelAction(panelId)` | Public | None (reads `panels.headline`, `panels.body`) | Unmasks a single veiled post client-side |
| `votePanelAction(panelId, value)` | `getCurrentUser()` | `panel_votes` (insert/toggle/update) | Returns updated net `score` |
| `watchlistAction(titleId, status)` | `getCurrentUser()` | `watchlist` (insert/update/delete) | `revalidatePath("/profile")` |
| `joinWaitlistAction(_prev, form)` | Optional | `stream_waitlist` | Returns total waitlist count |
| `followUserAction(targetUserId)` | `getCurrentUser()` (`user.id !== targetUserId`) | `follows` (toggle) | `revalidatePath("/u/[username]", "page")` & `/library` |
| `sendMessageAction(receiverId, content, titleSlug?)` | `getCurrentUser()` | `direct_messages` via `createDirectMessage()` | Broadcasts to local SSE `messageEmitter` |
| `markMessagesReadAction(partnerId)` | `getCurrentUser()` | `direct_messages` (`read = true`) | Marks incoming unread messages read |

## Authentication, Authorization & Proxy Boundaries

### 1. Proxy Boundary (`src/proxy.ts`)
- Next.js 16 uses the `src/proxy.ts` convention (`export async function proxy(request: NextRequest)`).
- When `hasNeonAuthConfig()` is `false` (missing `NEON_AUTH_BASE_URL` or `<32`-char `NEON_AUTH_COOKIE_SECRET`), `proxy` falls through via `NextResponse.next()` so local/offline setups remain accessible.
- When configured, `getAuth().middleware({ loginUrl: "/login", publicRoutes: [...] })` permits: `/`, `/login`, `/signup`, `/library`, `/timeline`, `/panels`, `/streaming`, `/search`, `/title`, `/title/*`, `/u`, `/u/*`, `/messages`, `/api`, `/api/*`.
- `/profile` is deliberately omitted from `publicRoutes` so unauthenticated requests redirect to `/login` at the proxy edge, reinforced by `if (!user) redirect("/login")` inside `src/app/profile/page.tsx`.
- Note: `/messages` is in `publicRoutes` so unauthenticated visitors render a custom sign-in invitation card (`src/app/messages/page.tsx:35-82`) rather than an immediate redirect.

### 2. Sign-Up, Email OTP & Legacy Migration (`src/lib/actions.ts`, `src/components/AuthPanel.tsx`)
1. `signupAction` checks local `users` for username/email collisions, then calls `getAuth().signUp.email({ email, password, name: displayName })`.
2. If Neon Auth returns an unverified `USER_ALREADY_EXISTS` error (checked directly against `neon_auth."user"` via SQL in `src/lib/actions.ts:142-144`), it triggers `getEmailOtpApi().sendVerificationOtp(...)` and returns `requiresVerification: true` with `pendingProfile`.
3. `AuthPanel.tsx` swaps to `OtpVerificationCard`, submitting 6-digit codes to `verifyEmailOtpAction` (`getEmailOtpApi().verifyEmail`). Only after `emailVerified === true` is the `public.users` row inserted/updated (`passwordHash: "neon-auth-managed"`, `neonAuthId: verifiedUser.id`).
4. `loginAction` resolves username or email against `public.users`, calls `getAuth().signIn.email`. If a pre-Neon demo or legacy user lacks `neonAuthId` and passes `verifyPassword(password, account.passwordHash)` (`scryptSync` + `timingSafeEqual` in `src/lib/auth.ts`), it transparently signs them up in Neon Auth and links `neonAuthId`.
5. Note on legacy session infrastructure: `src/lib/auth.ts` still retains `SESSION_COOKIE = "zpv_session"`, `createSession()`, `hashPassword()`, and the `sessions` table in `src/db/schema.ts`, while `getCurrentUser()` exclusively queries `getAuth().getSession()`. `destroySession()` clears both Neon Auth and `zpv_session`.

### 3. Session Resolution & Resource Authorization
- `getCurrentUser()` (`src/lib/auth.ts:168`) is wrapped in React `cache()` per request:
  1. Guards `process.env.DATABASE_URL && hasNeonAuthConfig()`.
  2. Reads `getAuth().getSession()` and requires `neonUser.id && neonUser.email && neonUser.emailVerified === true`.
  3. Calls `resolveOrProvisionSessionUser()` to find by `neonAuthId` or lowercase `email`, backfill `neonAuthId`, or auto-insert a new `users` row, and attaches a 1-hour presigned `avatarUrl` via `getSignedStorageUrl(row.avatarKey)`.
- **Room & Role Gating:** `createPanelAction` blocks `beginner` users from posting to `room = "open"` (`src/lib/actions.ts:496-502`). `deletePanelAction` enforces ownership (`and(eq(panels.id, panelId), eq(panels.userId, user.id))`).
- **API Endpoint Protections:** `/api/messages`, `/api/messages/live`, `/api/messages/stream`, and `/api/uploads/avatar` require `getCurrentUser()` (`401`). Mutating messaging endpoints also enforce `isSameOriginRequest(req)` (`403` on cross-site `sec-fetch-site` or mismatched `origin` vs `host`/`x-forwarded-host`).
- **Neon Function JWT Auth:** `src/functions/archive.ts` `/me/activity` validates `Authorization: Bearer <token>` against `NEON_AUTH_JWKS_URL` using `jose`'s `createRemoteJWKSet` + `jwtVerify`, matching `sub`/`email` to `public.users`.

## Data Flow

### Primary Request Path (Title Detail & Reading Lens)

1. Request hits `src/proxy.ts` (`proxy`), which validates route access via `@neon/auth` if configured.
2. `src/app/layout.tsx` calls `getCurrentUser()` (`src/lib/auth.ts`) and `getLens(user)` (`src/lib/lens.ts`: uses profile `experienceLevel`/`spoilerMode` when signed in, else parses `zpv_lens` cookie; defaults to `beginner.safe`).
3. `src/app/title/[slug]/page.tsx` calls `ensureSeeded()` (`src/lib/db-init.ts`), queries `titles`, `title_nodes`, `panels` (with `panel_votes` score subquery), `watchlist`, and similar titles. If missing locally, calls `fetchAniListByQuery` + `cacheAniListTitle` (`src/lib/anilist.ts`).
4. Server redacts `title.tiers` via `guard()`, redacts `title_nodes` (`mildNote`, `heavyNote`, `powerNote`) via `canSee(lens, ...)`, omits `open` room panels when `!hasOpenAccess(lens)`, and clears `headline`/`body` on veiled panels (`veiled: true`).
5. Client renders themed CSS variables (`--accent`, `--accent-soft`), `PosterArt`, `FranchiseTree`, `TierPanels`, `AskArchiveAI`, and `PanelThread`. Clicking "Reveal this one" in `SpoilerVeil.tsx` invokes `revealPanelAction(panelId)` to fetch that single entry on demand.

### Direct Messaging & Live Sync Flow

1. `src/app/messages/page.tsx` authenticates via `getCurrentUser()`, loads `titles`, `loadInboxSnapshot(user.id)`, optional `loadThreadMessages(user.id, partner.id, true)` (which marks incoming messages read), and seals `buildInboxMessagesLiveQuery` + `buildThreadMessagesLiveQuery` via `getRealtime().seal(...)`.
2. `src/app/layout.tsx` mounts `<RealtimeRoot realtimeUrl={getRealtimeUrl()}>` (`@neon/realtime/client` + `drizzleParsers` + `RealtimeProvider`).
3. Inside `src/components/Messenger.tsx`, `<LiveInboxSubscriber>` and `<LiveThreadSubscriber>` subscribe via `useLiveQuery(...)` (`@neon/realtime-react`). Incoming rows update `conversations` in memory and auto-trigger `PATCH /api/messages` (`markConversationRead`) when visible.
4. Sending a message creates an optimistic `OptimisticMessageItem` (`deliveryStatus: "sending"`) and `POST`s to `/api/messages` -> `createDirectMessage()` (`src/lib/messages-server.ts`): validates with `zod`, checks `allowMessageSend()` burst limit (25 per 10s), inserts into `direct_messages` returning `pg_current_xact_id()::text` as `txid`, and broadcasts to local SSE subscribers via `broadcastMessage()` (`src/lib/message-bus.ts`).
5. Client awaits confirmation via `awaitTxId(txid, 6000)` before clearing the optimistic pending entry. If Realtime status is not `"live"`, `Messenger.tsx` falls back to visibility-aware polling (3.5s active thread / 6.5s inbox).

**State Management:**
- **Server-authoritative URL & DB state:** Search/filters (`/library`, `/timeline`, `/panels`) live in URL `searchParams`; `LibraryFilters.tsx` pushes URL updates via `useRouter()`.
- **Cookie + DB dual persistence for Lens:** `setLensAction()` writes both `users` columns (if signed in) and the `zpv_lens` cookie (`{level}.{spoilers}`, 1-year `maxAge`), then triggers `revalidatePath("/", "layout")` and `router.refresh()`.
- **Client UI ephemeral state:** `QuickSearchModal` open/debounced results (200ms), `Messenger` thread/inbox caches (`threadMessagesCacheRef`, `sealedThreadCacheRef`), optimistic message queue (`pendingMessages`), and mobile `VisualViewport` box.

## Responsive & UI Layout Architecture

ZeroPanelVerse uses **Tailwind CSS v4** (`@import "tailwindcss";` in `src/app/globals.css`) with a mobile-first breakpoint scale plus targeted `max-lg:` / `@media (max-width: 1023px)` rules for Messenger:
- **Mobile (`< 640px`)**: Base classes, single-column or 2-column compact card grids, `16px` mobile inputs in Messenger to avoid iOS Safari auto-zoom.
- **Large Phone / Small Tablet (`sm: >= 640px`)**: Horizontal gutters expand (`px-4 sm:px-6`), 2–4 column grids engage, desktop identity labels appear in `Nav.tsx`.
- **Tablet (`md: >= 768px`)**: Primary navigation switches from collapsible `<details>` drawer to horizontal bar (`Nav.tsx`, `NavLinks.tsx`), footer expands to `md:grid-cols-4` (`src/app/layout.tsx`).
- **Laptop / Desktop (`lg: >= 1024px`)**: Split-column page layouts (`TitlePage`, `ProfilePage`, `LoginPage`, `SignupPage`, `StreamingPage`), two-pane `Messenger` (`320px` inbox + flex chat pane), and `LensBar` inline hint text (`hidden lg:block`).
- **Wide Desktop (`xl: >= 1280px`)**: 5-column poster grids in `/library` and `/profile`, 3-column timeline route cards in `/timeline`.

### Shell & Global Chrome (`src/app/layout.tsx`, `Nav.tsx`, `LensBar.tsx`, `QuickSearchModal.tsx`)

- **Viewport (`src/app/layout.tsx:22-27`)**: Configures `width: "device-width"`, `initialScale: 1`, `viewportFit: "cover"`, and `interactiveWidget: "resizes-content"` so mobile soft keyboards resize layout content cleanly.
- **`src/components/Nav.tsx` & `src/components/NavLinks.tsx`**:
  - Sticky `top-0 z-50 glass` header (`max-w-7xl px-4 py-3 sm:px-6`).
  - **Mobile (`<768px`)**: `<NavLinks />` hides horizontal links (`hidden md:flex`), while `<details className="group border-t border-line md:hidden">` renders an expandable "Navigation Menu" containing `<NavLinks vertical />` and mobile Sign out button. User profile button hides `displayName` + level below `sm:` (`hidden sm:block`), and header `Exit` button is `hidden sm:block`.
  - **Tablet/Laptop (`>=768px`)**: `<details>` hides (`md:hidden`) and `<NavLinks />` renders inline horizontal links (`Home`, `Library`, `Timeline`, `Panels`, `Messages`, `Streaming`).
  - **`src/components/NavSearchButton.tsx`**: Always visible in header; hides `<kbd>` shortcut hint (`⌘K` / `Ctrl+K`) below `sm:` (`hidden sm:inline-block`).
- **`src/components/LensBar.tsx`**:
  - Tagged with `data-lens-bar`. Renders a single horizontal scrollable strip (`overflow-x-auto scrollbar-none whitespace-nowrap`) across mobile and tablet so audience level (`Beginner`, `Mediocre`, `Elite`) and spoiler mode (`Hidden`, `Mild only`, `Show all`) controls never wrap awkwardly.
  - Explanatory hint copy on the right is hidden below laptop (`hidden lg:block`).
- **`src/components/QuickSearchModal.tsx`**:
  - Fixed viewport overlay (`fixed inset-0 z-[100] flex items-start justify-center p-4 sm:p-6 md:p-14`) with `bg-black/80 backdrop-blur-md`.
  - Modal container (`max-w-3xl max-h-[85vh]`) locks `document.body.style.overflow = "hidden"` when open; tab bar filters `all` / `users` / `titles`; user results shift from 1-column mobile to `sm:grid-cols-2`.

### Messenger Responsive Architecture (`src/components/Messenger.tsx`, `MessengerParts.tsx`, `src/app/globals.css`)

- **Global Footer Suppression (`src/app/globals.css:344-346`)**: `body:has([data-messenger-root]) footer { display: none !important; }` removes the site footer whenever `/messages` mounts.
- **Desktop/Laptop (`lg: >= 1024px`)**: Renders a side-by-side split pane (`lg:grid lg:grid-cols-[320px_1fr] lg:h-[calc(100dvh-130px)] lg:min-h-[520px] lg:max-h-[820px] lg:rounded-xl lg:border`). Both inbox sidebar (`<aside>`) and chat window (`<main>`) are visible simultaneously.
- **Mobile & Tablet (`< 1024px`, `max-lg:`)**:
  - Operates as a single-pane master/detail view toggled by `isChatOpenOnMobile = activePartner !== null`.
  - When inbox is active (`!isChatOpenOnMobile`): `<aside>` is `flex` (`w-full`), `<main>` is `hidden lg:flex`.
  - When a conversation is open (`isChatOpenOnMobile`): `<aside>` is `hidden lg:flex`, `<main>` is `flex`, and `Messenger.tsx` attaches `data-chat-active="true"` plus `messenger-chat-active` classes to `html`/`body`.
  - `@media (max-width: 1023px)` in `src/app/globals.css:348-373` locks `overflow: hidden` and `overscroll-behavior: none`, hides `nav`, `header`, `[data-lens-bar]`, and `footer`, and forces `[data-messenger-root] input, textarea { font-size: 16px !important }` to prevent mobile browser zoom.
  - `Messenger.tsx:990-1033` subscribes to `window.visualViewport` (`resize` and `scroll`) to dynamically position the fixed chat shell (`top`, `height`) above virtual keyboards, paired with `pb-[max(0.625rem,env(safe-area-inset-bottom,0.625rem))]` on the composer bar (`line 1575`) and a `lg:hidden` "← Inbox" back button (`line 1338`).
  - `MessengerParts.tsx` constrains bubble widths (`max-w-[86%] sm:max-w-[74%]`) and scales avatar/padding tokens at `sm:`.

### Page, Profile & Social Breakpoint Grid Patterns

| Route / Component | Mobile (`< 640px`) | Tablet (`sm:`/`md:`) | Laptop / Wide (`lg:`/`xl:`) | Source |
|-------------------|--------------------|----------------------|-----------------------------|--------|
| Home Hero Stats & Grid | 2-col stats (`grid-cols-2`), 2-col cards | `sm:grid-cols-4` stats, `sm:grid-cols-3` cards | `lg:grid-cols-3` tracks/panels, `lg:grid-cols-4` featured cards, `lg:grid-cols-2` theme split | `src/app/page.tsx` |
| Library Catalog & Filters | 1-col users, 2-col titles, stacked filters | `sm:grid-cols-2` users, `sm:grid-cols-3` titles, `sm:grid-cols-4` selects | `lg:grid-cols-3` users, `lg:grid-cols-4` -> `xl:grid-cols-5` titles | `src/app/library/page.tsx`, `LibraryFilters.tsx` |
| Timeline Route | 1-col route list | `md:grid-cols-2` route grid | `xl:grid-cols-3` route grid | `src/app/timeline/page.tsx` |
| Title Detail Page | Stacked poster + stats + body + sidebar | `sm:grid-cols-4` stat strip, `sm:flex` mood dots | `lg:grid-cols-[300px_1fr]` hero, `lg:grid-cols-[1fr_340px]` body+sidebar, `lg:grid-cols-[1.3fr_1fr]` inside `TierPanels` | `src/app/title/[slug]/page.tsx`, `TierPanels.tsx` |
| Auth Pages (`/login`, `/signup`) | Single column form (`hidden` hero on login; stacked order on signup) | `sm:grid-cols-2`/`sm:grid-cols-3` fields inside `AuthPanel` | `lg:grid-cols-2` split screen (`lg:order-1`/`lg:order-2` on signup) | `src/app/login/page.tsx`, `src/app/signup/page.tsx`, `AuthPanel.tsx` |
| Private Profile (`/profile`) | Stacked identity banner, 2-col watchlist | `sm:flex-row` avatar/bio, `sm:grid-cols-4` watchlist | `lg:flex-row` banner + `lg:w-80` stats, `lg:grid-cols-[1fr_360px]` main+sidebar, `xl:grid-cols-5` watchlist | `src/app/profile/page.tsx`, `ProfileEditor.tsx` |
| Public Social Profile (`/u/[username]`) | Stacked banner + action buttons, scrollable tab bar | `sm:flex-row` banner, `sm:grid-cols-2` watchlist tab | `max-w-6xl` single main feed column with horizontal `ProfileFeedTabs` (`overflow-x-auto`) | `src/app/u/[username]/page.tsx`, `ProfileFeedTabs.tsx`, `ProfileFollowButton.tsx` |
| Community Panels (`/panels`) | 1-col room/kind selectors, hidden side glyph | `sm:grid-cols-3` rooms, `sm:grid-cols-4` kinds, `sm:block w-24` side glyph, `sm:flex-row` cards | `max-w-6xl` feed; `PanelThread` `sm:grid-cols-[1fr_140px_130px_130px]` composer | `src/app/panels/page.tsx`, `PanelThread.tsx` |

## Key Abstractions

- **Reading Lens (`Lens`):** `{ level: ExperienceLevel, spoilers: SpoilerMode }` normalized in `src/lib/lens-shared.ts` via `normalizeLens()`, enforcing business rules (`elite` -> always `full`; `beginner` -> `safe` or `full` only; `mediocre` -> `safe`, `mild`, or `full`).
- **Title Tiers (`TitleTiers`):** JSONB column on `titles` (`src/db/schema.ts:35-63`) storing three parallel editorial views (`beginner`, `mediocre`, `elite`) per title, with tier-specific optional fields (`reasonsToWatch`, `characterFocus`, `pacingNotes`, `thematicThesis`, `sakugaAndPaneling`, `uncensoredLore`).
- **Franchise Tree (`titleNodes` + `FranchiseTree.tsx`):** Self-referencing adjacency list (`nodeKey` / `parentKey`) supporting sorting by `releaseOrder`, `chronoOrder`, or `rating`, plus relative `powerLevel` (1–100) visualization.
- **Sealed Live Queries (`src/lib/realtime-queries.ts`):** Builds `db.select(...)` definitions shared between SSR sealing (`src/app/messages/page.tsx`), API sealing (`src/app/api/messages/live/route.ts`), and client `useLiveQuery` hooks (`src/components/MessengerParts.tsx`).

## Entry Points

- **Application Shell:** `src/app/layout.tsx` (wraps every page with auth, lens, realtime context, nav, lens bar, and footer).
- **Proxy Gate:** `src/proxy.ts` (`proxy` function + `config.matcher`).
- **Database Pool & Schema:** `src/db/index.ts`, `src/db/schema.ts`.
- **Database Auto-Seeder:** `ensureSeeded()` in `src/lib/db-init.ts` (invoked by pages, Server Actions, `/api/health`, `/api/titles`, `/api/search`, `/api/ai/ask`).
- **Standalone Neon Functions:** `src/functions/archive.ts` (Hono default export), `hello.ts`.
- **CLI / Ops Scripts:** `scripts/sync-db.mjs`, `scripts/check-counts.mjs`, `scripts/verify-all.mjs`, `scripts/seed-vast-catalog.mjs`, `scripts/download-posters.js`.

## Architectural Constraints

- **Drizzle Raw SQL Column Qualification (`.agents/rules/database-drizzle.md`):** Raw `sql\`...\`` correlated subqueries joining tables that share column names (like `id`) must explicitly qualify table names (`users.id`, `f.following_id`, `p.user_id`) rather than interpolating `${users.id}` to prevent PostgreSQL `ERROR 42702: column reference "id" is ambiguous`.
- **Snake-Case Selection for `@neon/realtime-drizzle` (`src/lib/realtime-queries.ts:8-12`):** `assertResultNamesMatchSelection` requires live-query `.select({...})` keys to match exact PostgreSQL column names (`sender_id`, `receiver_id`, `title_slug`, `created_at`) rather than camelCase Drizzle schema keys.
- **IPv4-First DNS Resolution:** `src/db/index.ts`, `src/lib/ai-gateway.ts`, and `src/lib/neon-functions.ts` all call `setDefaultResultOrder("ipv4first")` to avoid IPv6 connection hangs against Neon endpoints on Windows/Node runtimes.
- **SSL Verification Upgrade:** Both `src/db/index.ts` and `drizzle.config.ts` (and `src/functions/archive.ts`) rewrite `sslmode=require` to `sslmode=verify-full` for `pg` v8/v9 compatibility.
- **In-Process Singletons:** `pool` (`globalThis.__neonPgPool` in `src/db/index.ts`), `messageEmitter` (`globalThis.__messageEventEmitter` in `src/lib/message-bus.ts`), `__dmRateBuckets` (`src/lib/messages-server.ts`), and `isAlreadySeeded` (`src/lib/db-init.ts`) rely on single-process `globalThis` state; SSE streams and in-memory rate limits do not span multiple serverless instances (Neon Realtime is authoritative across instances).

## Anti-Patterns

### Silent Static Mock Fallbacks on Dynamic Queries

**What happens:** Several routes wrap live PostgreSQL queries in `try/catch` blocks that silently substitute hardcoded arrays (`anime: 116`, hardcoded `demoUsers` including creator handles `aadizzzz` / `aadizz`, or `seedTitles`) on database failure: `src/app/page.tsx:94-121`, `src/app/library/page.tsx:266-352`, `src/app/api/search/route.ts:192-286`, `src/app/u/[username]/page.tsx:161-237`, `src/app/timeline/page.tsx:103-115`, `src/app/panels/page.tsx:125-177`, `src/app/streaming/page.tsx:95-106`.
**Why it's wrong:** Violates `.agents/rules/database-drizzle.md` ("Avoid Silent Fallbacks for Dynamic/User Queries"): masks real PostgreSQL errors, prevents newly registered users or live records from showing up, and causes state divergence between routes.
**Do this instead:** Log detailed errors with `console.error` and render an explicit degraded/error state or empty live result (as done in `src/app/profile/page.tsx:71-73` and `src/app/api/messages/route.ts:84-90`).

### Unqualified Interpolations & Mixed Auth Primitives

**What happens:**
1. `src/app/library/page.tsx:136,139` interpolates `${panels.userId} = ${users.id}` and `${follows.followingId} = ${users.id}` inside raw `sql\`...\`` expressions, and `src/app/title/[slug]/page.tsx:185` interpolates `${panels.id}`, whereas `src/app/library/page.tsx:160-165` uses explicit `users.id` qualifiers.
2. `src/lib/auth.ts` and `src/db/schema.ts` still carry unused legacy `zpv_session` / `sessions` table helpers (`createSession`) alongside `@neon/auth`.
3. `src/app/profile/page.tsx:193` passes `item.posterUrl` to `<PosterArt>` even though the query at lines `36-48` omits `posterUrl: titles.posterUrl`.
**Why it's wrong:** Interpolated Drizzle columns in raw subqueries risk ambiguous column errors when tables share names; unused session helpers create confusion about which session store is authoritative; omitted columns silently degrade poster loading to local `/posters/{slug}.jpg` files.
**Do this instead:** Qualify raw SQL identifiers explicitly per `.agents/rules/database-drizzle.md`, select `posterUrl: titles.posterUrl` in `src/app/profile/page.tsx`, and retire or isolate legacy `sessions` helpers once scrypt migration is complete.

### Raw Keyboard Emojis Instead of Scalable Icons

**What happens:** UI controls across `src/components/Nav.tsx`, `NavSearchButton.tsx`, `QuickSearchModal.tsx`, `LibraryFilters.tsx`, `ProfileFeedTabs.tsx`, `ProfileFollowButton.tsx`, `UserSearchResultCard.tsx`, `TierPanels.tsx`, `Messenger.tsx`, `src/app/global-error.tsx`, `src/app/messages/page.tsx`, `src/app/page.tsx`, and `src/app/title/[slug]/page.tsx` render OS-dependent Unicode emojis (`✈️`, `🔍`, `🎬`, `👥`, `📝`, `📑`, `✨`, `⚠️`, etc.) inline in buttons and badges.
**Why it's wrong:** Breaks the strict monochrome print/ink design system defined in `src/app/globals.css`, renders inconsistently across Windows/macOS/Android/iOS, and lacks uniform stroke sizing and theme `currentColor` inheritance.
**Do this instead:** Replace UI emojis with monochrome inline SVGs or a dedicated SVG icon component/library inheriting `currentColor` (matching the pattern used for the send arrow SVG in `src/components/Messenger.tsx:1640`).

## Error Handling

**Strategy:** Layered boundary handling with Next.js error segments, typed `{ ok, error }` Server Action states, and explicit HTTP status JSON responses in API routes.

**Patterns:**
- **Global & Route Error Boundaries:** `src/app/error.tsx` catches segment RSC errors with a database connection checklist (`DATABASE_URL` detection) and `reset()` retry; `src/app/global-error.tsx` guards root layout crashes; `src/app/loading.tsx` provides 10-card skeleton grids; `src/app/not-found.tsx` handles `notFound()` calls from `title/[slug]` and `u/[username]`.
- **Server Actions:** Return `ActionState` (`{ ok: boolean; error?: string; message?: string; requiresVerification?: boolean; ... }`) consumed via React 19 `useActionState` (`AuthPanel.tsx`, `PanelThread.tsx`, `ProfileEditor.tsx`, `WaitlistForm.tsx`).
- **API Routes:** Return `NextResponse.json({ ok: false, error }, { status })` (`400`, `401`, `403`, `404`, `429`, `500`, `502`, `503`), with `Cache-Control: no-store` on `/api/messages*`.
- **AI Gateway Billing Classification:** `src/lib/ai-gateway.ts:218-238` and `src/functions/archive.ts:230-242` map `paid_plan_required` / `insufficient_quota` / `402` / `403` errors to structured `402` responses with a Neon billing `recoveryUrl`.

## Cross-Cutting Concerns

- **Logging:** Standard `console.error` / `console.warn` across API routes, DB pool error listeners (`src/db/index.ts:39-41`), and client error boundary (`src/app/error.tsx:15`). No external error-tracking SDK is installed.
- **Validation:** `zod` schemas in `src/lib/messages-server.ts` (`sendMessageSchema`) and `src/app/api/messages/route.ts` (`markReadSchema`); manual string/regex/length validation in `src/lib/actions.ts`, `src/app/api/ai/ask/route.ts`, and `src/app/api/uploads/avatar/route.ts`.
- **SEO & Structured Data:** Centralized in `src/lib/seo.ts`, injecting Schema.org JSON-LD (`Organization` + `WebSite` with `SearchAction` in `src/app/layout.tsx`, `BreadcrumbList` across catalog/community pages, `TVSeries`/`Book` in `src/app/title/[slug]/page.tsx`, `ProfilePage`/`Person` in `src/app/u/[username]/page.tsx`), plus dynamic `/sitemap.xml` (`src/app/sitemap.ts`), `/robots.txt` (`src/app/robots.ts`), `/manifest.webmanifest` (`src/app/manifest.ts`), and `/opengraph-image` (`src/app/opengraph-image.tsx`).
- **Dynamic Per-Title Theming:** Title pages and cards bind `--accent` and `--accent-soft` inline CSS custom properties alongside `.tex-*` utility classes (`src/app/globals.css:109-225`) over a monochrome `#060607` (`--color-ink`) / `#f3f3ef` (`--color-paper`) palette.

---

*Architecture analysis: 2026-12-01*
