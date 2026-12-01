---
last_mapped_commit: f895789d7cb9933099556245086d4a11dd162d9e
last_mapped_at: 2026-12-01
---
<!-- refreshed: 2026-12-01 -->
# Coding Conventions

**Analysis Date:** 2026-12-01

## Naming Patterns

**Files:**
- App Router entry files follow Next.js 16 conventions under `src/app/`: `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `global-error.tsx`, `not-found.tsx`, `route.ts`, `manifest.ts`, `robots.ts`, `sitemap.ts`, `opengraph-image.tsx`, `icon.svg`.
- React UI components use `PascalCase.tsx` in `src/components/` (`TitleCard.tsx`, `PosterArt.tsx`, `Messenger.tsx`, `MessengerParts.tsx`, `TierPanels.tsx`, `AskArchiveAI.tsx`, `QuickSearchModal.tsx`).
- Shared modules and domain helpers use `kebab-case.ts` in `src/lib/` (`db-init.ts`, `lens-shared.ts`, `messages-server.ts`, `message-bus.ts`, `realtime-queries.ts`, `neon-functions.ts`, `ai-gateway.ts`, `seed-data.ts`).
- Database modules live in `src/db/` (`index.ts`, `schema.ts`).
- Standalone Neon Functions live at `hello.ts` and `src/functions/archive.ts`.
- Operational CLI scripts live in `scripts/` using `kebab-case.mjs` or `kebab-case.js` (`sync-db.mjs`, `verify-all.mjs`, `check-counts.mjs`, `seed-vast-catalog.mjs`, `download-posters.js`).

**Functions:**
- Use `PascalCase` named exports for reusable Server and Client components (`export function TitleCard`, `export function LensBar`, `export function Messenger`), and `export default async function` (or sync `export default function`) for App Router `page.tsx`, `layout.tsx`, and error/loading boundaries (`HomePage`, `TitlePage`, `ErrorBoundary`, `GlobalError`, `NotFound`).
- Suffix all Server Actions with `Action` in `src/lib/actions.ts` (`setLensAction`, `signupAction`, `verifyEmailOtpAction`, `loginAction`, `logoutAction`, `updateProfileAction`, `createPanelAction`, `votePanelAction`, `watchlistAction`, `followUserAction`, `sendMessageAction`, `markMessagesReadAction`).
- Export uppercase HTTP method handlers (`GET`, `POST`, `PATCH`, `DELETE`, `PUT`) in `src/app/api/**/route.ts`.
- Use `camelCase` verb-first names for helpers and data loaders (`getCurrentUser`, `getLens`, `normalizeLens`, `loadInboxSnapshot`, `loadThreadMessages`, `createDirectMessage`, `fetchWithRetry`, `hasNeonAuthConfig`, `hasRealtimeConfig`, `hasObjectStorageConfig`, `hasAiGatewayConfig`).

**Variables & Constants:**
- Use `camelCase` for local variables and component props (`titleConditions`, `matchedTitles`, `activePartner`, `pendingMessages`).
- Use `UPPER_SNAKE_CASE` for module-level configuration constants and lookup maps (`LEVELS`, `SPOILER_MODES`, `LEVEL_LABELS`, `LEVEL_NAMES`, `SPOILER_NAMES`, `LENS_COOKIE`, `SESSION_COOKIE`, `NO_STORE_HEADERS`, `DEFAULT_AI_MODEL`, `AVATAR_BUCKET`, `MAX_AVATAR_BYTES`, `THREAD_MESSAGE_LIMIT`, `INBOX_MESSAGE_LIMIT`).
- Prefix `globalThis` singleton caches with double underscores (`globalThis.__neonPgPool` in `src/db/index.ts`, `globalThis.__dmRateBuckets` in `src/lib/messages-server.ts`, `globalThis.__messageEventEmitter` in `src/lib/message-bus.ts`).

**Types & Schemas:**
- Use `PascalCase` for `type` and `interface` definitions (`ActionState`, `SessionUser`, `ExperienceLevel`, `TitleFormat`, `PanelKind`, `PanelRoom`, `SpoilerMode`, `SpoilerGrade`, `PartnerSummary`, `ThreadMessageDto`, `LiveDirectMessageRow`).
- Name Drizzle inferred table row types with `typeof <table>.$inferSelect` (`User`, `TitleRow`, `PanelRow`, `TitleNodeRow`, `FollowRow`, `DirectMessageRow` in `src/db/schema.ts`).
- Name Drizzle schema tables in `camelCase` plural (`users`, `sessions`, `titles`, `titleNodes`, `panels`, `panelVotes`, `watchlist`, `streamWaitlist`, `follows`, `directMessages`) mapped to `snake_case` SQL tables and columns.
- Suffix Zod validation schemas with `Schema` (`sendMessageSchema` in `src/lib/messages-server.ts`, `markReadSchema` in `src/app/api/messages/route.ts`).

## Code Style

**Formatting:**
- No `.prettierrc*`, `.editorconfig`, or `biome.json` is configured; formatting follows consistent manual style: 2-space indentation, double quotes `"..."`, semicolons `;`, and trailing commas in multiline structures.
- TypeScript compiler in `tsconfig.json` enforces `"strict": true`, `"allowJs": false`, `"noEmit": true`, `"isolatedModules": true`, `"target": "ES2017"`, and `"jsx": "react-jsx"`.

**Linting:**
- Configured via ESLint 9 flat config in `eslint.config.mjs` spreading `eslint-config-next/core-web-vitals` with `globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"])`.
- Enforces React 19 hook rules (`react-hooks/set-state-in-effect`: never call `setState` synchronously inside `useEffect` bodies) and Next.js image optimization (`@next/next/no-img-element`).
- Suppress `@next/next/no-img-element` explicitly with `// eslint-disable-next-line @next/next/no-img-element` when rendering dynamic signed avatar URLs (`src/components/Nav.tsx`, `src/components/Messenger.tsx`, `src/components/MessengerParts.tsx`, `src/components/ProfileEditor.tsx`, `src/app/profile/page.tsx`, `src/app/u/[username]/page.tsx`).

## Import Organization

**Order:**
1. Directive (`"use server";` or `"use client";`) when required
2. Node built-ins using explicit `node:` protocol (`node:crypto`, `node:dns`, `node:events`)
3. External framework/library packages (`next/...`, `react`, `drizzle-orm`, `zod`, `@neon/*`, `hono`, `files-sdk`, `ai`)
4. Internal `@/*` path-aliased modules (`@/db`, `@/db/schema`, `@/lib/*`, `@/components/*`)
5. CSS side-effect imports (`import "./globals.css";` in `src/app/layout.tsx`)

**Path Aliases:**
- `@/*` resolves to `./src/*` (`tsconfig.json`). Always use `@/` imports across `src/` instead of relative `../` traversal.
- Use `import type` for type-only imports (`import type { Metadata } from "next";`, `import { type SQL } from "drizzle-orm";`).

## Server Action & Route Handler Patterns

**Server Actions (`src/lib/actions.ts`):**
- Keep Server Actions consolidated in `src/lib/actions.ts` under a top-level `"use server";` directive.
- Form-bound actions use the React 19 `useActionState` signature `(_prev: ActionState, form: FormData): Promise<ActionState>` and parse fields with the `str(form, key)` trimming helper:
  ```ts
  export type ActionState = {
    ok: boolean;
    error?: string;
    message?: string;
    // optional flow fields...
  };

  export async function updateProfileAction(
    _prev: ActionState,
    form: FormData,
  ): Promise<ActionState> {
    const user = await getCurrentUser();
    if (!user) return { ok: false, error: "You need to be signed in." };
    // validate, mutate via Drizzle, call revalidatePath("/", "layout")
    return { ok: true, message: "Panel profile updated." };
  }
  ```
- Client components wire form actions with `useActionState(action, EMPTY)` (`src/components/AuthPanel.tsx`, `src/components/PanelThread.tsx`, `src/components/ProfileEditor.tsx`, `src/components/WaitlistForm.tsx`), and wire button/toggle actions with `useTransition` + `router.refresh()` (`src/components/LensBar.tsx`, `src/components/WatchlistControls.tsx`, `src/components/SpoilerVeil.tsx`, `src/components/UserSearchResultCard.tsx`, `src/components/ProfileFollowButton.tsx`, `src/components/TierPanels.tsx`, `src/components/FranchiseTree.tsx`).
- Call `await ensureSeeded()` at entry points where cold DB initialization may occur (`signupAction`, `verifyEmailOtpAction`, `loginAction`, `joinWaitlistAction`).
- Call `revalidatePath(...)` before returning success, or call `redirect(...)` at the end of auth flows (`signupAction`, `verifyEmailOtpAction`, `loginAction`, `logoutAction`).

**Route Handlers (`src/app/api/**/route.ts`):**
- Export `export const dynamic = "force-dynamic";` on endpoints backed by live DB queries, sessions, or streams (`src/app/api/health/route.ts`, `src/app/api/search/route.ts`, `src/app/api/titles/route.ts`, `src/app/api/messages/route.ts`, `src/app/api/messages/live/route.ts`, `src/app/api/messages/stream/route.ts`).
- Await `context.params` in dynamic route handlers using Next.js 16 Promise params (`{ params }: { params: Promise<{ username: string }> }` in `src/app/api/avatars/[username]/route.ts`, `{ params: Promise<{ path: string[] }> }` in `src/app/api/auth/[...path]/route.ts`).
- Guard mutating JSON routes (`POST`, `PATCH`) with `isSameOriginRequest(req)` (`src/lib/messages-server.ts`) returning `403` on cross-site requests (`src/app/api/messages/route.ts`, `src/app/api/messages/live/route.ts`).
- Guard authenticated routes with `const user = await getCurrentUser(); if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });`.
- Guard Neon-backed routes with config predicates (`hasNeonAuthConfig()`, `hasRealtimeConfig()`, `hasObjectStorageConfig()`, `hasAiGatewayConfig()`) returning HTTP `503` when env configuration is absent.
- Parse request bodies safely (`await req.json().catch(() => null)`), validate with `zod` `.safeParse(...)` (`src/lib/messages-server.ts`, `src/app/api/messages/route.ts`) or explicit type/length checks (`src/app/api/ai/ask/route.ts`, `src/app/api/uploads/avatar/route.ts`), and attach `Cache-Control: no-store` (`NO_STORE_HEADERS`) to messaging responses.
- Return `Response.json(...)` or `NextResponse.json(...)` with consistent `{ ok: boolean, ... }` payloads.

**Neon Function Handlers (`src/functions/archive.ts`):**
- Build standalone HTTP endpoints with `Hono`, configure `cors(...)`, register `attachDatabasePool(pool)` from `@neon/functions`, and verify `Bearer` JWTs with `jose` (`createRemoteJWKSet` + `jwtVerify`).

## Drizzle Query Patterns

**Pool & TLS Normalization (`src/db/index.ts`):**
- Call `setDefaultResultOrder("ipv4first")` before creating `pg.Pool` (`src/db/index.ts`, `src/lib/ai-gateway.ts`, `src/lib/neon-functions.ts`).
- Strip surrounding quotes and upgrade `sslmode=require` to `sslmode=verify-full` (`normalizeNeonDatabaseUrl` in `src/db/index.ts`, `drizzle.config.ts`, `src/functions/archive.ts`, `scripts/sync-db.mjs`).
- Cache the `pg.Pool` on `globalThis.__neonPgPool` in non-production with `max: 5`, `connectionTimeoutMillis: 10000`, `idleTimeoutMillis: 15000`, `allowExitOnIdle: true`, and attach `pool.on("error", ...)` to survive Neon scale-to-zero idle disconnects.

**Subquery Column Disambiguation (Project Rule `.agents/rules/database-drizzle.md`):**
- Always qualify table names or aliases explicitly inside raw `sql\`...\`` correlated subqueries and joins rather than interpolating Drizzle column objects across tables that share column names (`id`, `user_id`):
  ```ts
  // CORRECT (from src/app/api/search/route.ts and src/app/library/page.tsx):
  followersCount: sql<number>`(select count(*)::int from follows f where f.following_id = users.id)`,
  reviewsCount: sql<number>`(select count(*)::int from panels p where p.user_id = users.id)`,
  ```
- Avoid unaliased Drizzle column interpolation inside subqueries like `src/app/library/page.tsx` lines 136–139 (`orderBy` with `${panels.userId} = ${users.id}`), which violates `.agents/rules/database-drizzle.md` and risks `ERROR 42702: column reference "id" is ambiguous`.

**Dynamic Query Construction & Realtime Compatibility:**
- Accumulate `SQL[]` filter predicates and pass `conditions.length > 0 ? and(...conditions) : undefined` to `.where(...)` (`src/app/library/page.tsx`, `src/app/panels/page.tsx`, `src/app/api/titles/route.ts`).
- Batch independent queries with `Promise.all([...])` across pages and loaders (`src/app/page.tsx`, `src/app/library/page.tsx`, `src/app/profile/page.tsx`, `src/app/u/[username]/page.tsx`, `src/app/messages/page.tsx`, `src/lib/messages-server.ts`).
- Escape `%`, `\`, and `_` via `escapeLikePattern` before `ilike(...)` searches (`src/lib/messages-server.ts` lines 122–124).
- When defining live queries in `src/lib/realtime-queries.ts` for `@neon/realtime-drizzle`'s `realtime.seal()`, alias `.select({...})` keys to exact PostgreSQL `snake_case` column names (`sender_id`, `receiver_id`, `title_slug`, `created_at`) to satisfy `assertResultNamesMatchSelection`.
- **Avoid Silent Static Fallbacks (`.agents/rules/database-drizzle.md`):** Do not mask dynamic/user database query failures by returning hardcoded demo arrays in `catch` blocks. Log failures with `console.error` and return an explicit error state or empty live result. (Legacy catalog pages in `src/app/page.tsx`, `src/app/library/page.tsx`, `src/app/u/[username]/page.tsx`, `src/app/title/[slug]/page.tsx`, `src/app/panels/page.tsx`, `src/app/timeline/page.tsx`, `src/app/streaming/page.tsx`, and `src/app/api/search/route.ts` still retain demo fallbacks—do not introduce new ones.)

## Error Handling

**App-Level Boundaries:**
- `src/app/error.tsx` (`"use client"`) catches Server Component rendering errors, logs via `console.error`, detects DB connectivity messages (`DATABASE_URL`, `connect`, `timeout`), and provides a `reset()` recovery button.
- `src/app/global-error.tsx` (`"use client"`) wraps root layout failures with a self-contained `<html><body>` error UI.
- `src/app/not-found.tsx` handles `notFound()` invocations from dynamic routes (`src/app/title/[slug]/page.tsx`, `src/app/u/[username]/page.tsx`).

**Return Shapes & Resilience:**
- Return discriminated unions or `{ ok, error, ... }` objects instead of throwing expected validation/auth/upstream errors to clients (`ActionState` in `src/lib/actions.ts`, `CreateMessageResult` in `src/lib/messages-server.ts`, `AskTitleAIResult` in `src/lib/ai-gateway.ts`).
- Wrap outbound `fetch` calls to Neon AI Gateway and Neon Functions with `fetchWithRetry` (`src/lib/net.ts`), retrying transient network errors (`ENOTFOUND`, `EAI_AGAIN`, `ECONNRESET`, `ETIMEDOUT`, `fetch failed`) up to 3 attempts with linear `300 * (i + 1)` ms delay.
- Enforce explicit timeouts on external APIs (`AbortController` 7000ms timeout in `src/lib/anilist.ts`; `AbortSignal.timeout(8000)` in `src/lib/neon-functions.ts`).

## Logging

**Framework:** Native `console` (`console.error`, `console.warn`, `console.log`).

**Patterns:**
- Use `console.error` for unexpected failures in route handlers (`src/app/api/messages/route.ts`, `src/app/api/messages/live/route.ts`, `src/app/api/uploads/avatar/route.ts`, `src/app/api/ai/ask/route.ts`), pool error listeners (`[pg pool]`), and ingestion failures (`src/lib/anilist.ts`).
- Use `console.warn` for non-fatal degraded states such as AniList augmentation failures or seed notices (`src/lib/db-init.ts`, `src/lib/anilist.ts`, `src/app/api/search/route.ts`).
- Never log secrets, tokens, or raw connection strings.

## Comments

**When to Comment:**
- Document non-obvious invariants, security constraints (e.g., server-side spoiler withholding in `src/app/title/[slug]/page.tsx` and `src/app/panels/page.tsx`), library quirks (e.g., `@neon/realtime-drizzle` column naming in `src/lib/realtime-queries.ts`), and section dividers inside long JSX files (`{/* ---------------- hero ---------------- */}`).

**JSDoc/TSDoc:**
- Use concise `/** ... */` docstrings on exported domain helpers, schema types, and server functions (`src/db/schema.ts`, `src/lib/actions.ts`, `src/lib/lens-shared.ts`, `src/lib/messages-server.ts`, `src/lib/seo.ts`, `src/lib/anilist.ts`, `src/components/SpoilerVeil.tsx`, `src/components/PowerSpark.tsx`).

## Styling, Typography & Tailwind v4 Theme Tokens

**Tailwind v4 Setup (`src/app/globals.css`, `postcss.config.mjs`):**
- Uses `@import "tailwindcss";` and `@tailwindcss/postcss` with no `tailwind.config.*` file.
- Define all core design tokens inside `@theme` in `src/app/globals.css`:
  - Surface & border tokens: `--color-ink: #060607`, `--color-ink-soft: #0c0c0e`, `--color-ink-raise: #121215`, `--color-line: #232327`.
  - Foreground tokens: `--color-paper: #f3f3ef`, `--color-mute: #8a8a90`, `--color-dim: #b6b6bb`.
  - Font tokens: `--font-display`, `--font-body`, `--font-mono`.
- Default `:root` palette sets monochrome fallbacks (`--accent: #f3f3ef;`, `--accent-soft: #6b6b70;`, `--mood: "Monochrome";`).

**Per-Title Dynamic Accent System:**
- Override `--accent` and `--accent-soft` inline on title views, cards, and user panel cards (`style={{ ["--accent" as string]: title.accent, ["--accent-soft" as string]: title.accentSoft }}` in `src/app/title/[slug]/page.tsx`, `src/components/TitleCard.tsx`, `src/components/PosterArt.tsx`).
- Apply dynamic accents using `.accent-text`, `.accent-bg`, `.accent-border` (mixed at 45% opacity via `color-mix(in srgb, var(--accent) 45%, transparent)`), `.panel-hover:hover`, and procedural `.tex-*` overlays.

**Surface, Texture & Control Classes (`src/app/globals.css`):**
- Surfaces: `.panel` (1px `--color-line` border + subtle top-to-bottom white gradient over `--color-ink-soft`), `.panel-hover` (4px lift + accent glow), `.glass` (`rgba(10, 10, 12, 0.72)` + `backdrop-filter: blur(14px) saturate(140%)`), `.field` (dark form input/select styling).
- Textures: `.grain::after` (inline SVG `feTurbulence` fractal noise with `mix-blend-mode: overlay`) plus 13 `.tex-*` classes (`.tex-halftone`, `.tex-rubble`, `.tex-rain`, `.tex-ink`, `.tex-mist`, `.tex-grid`, `.tex-splatter`, `.tex-scan`, `.tex-lattice`, `.tex-etch`, `.tex-wash`, `.tex-water`, `.tex-grain`).
- Animations: `.rise` (`riseIn`), `.ticker` (`tickerScroll`), `.pulse-line` (`pulseLine`), `.flicker` (`flicker`).
- Chronology connectors: `.tree`, `.tree ul`, `.tree li` custom CSS border-left/top lines.

**Font & Typographic Scale Conventions:**
- Uses system/CSS-defined font stacks in `src/app/globals.css` (no `next/font` imports):
  - Display (`.display`): `"Archivo Black", "Haettenschweiler", "Impact", "Arial Narrow", sans-serif` — uppercase, `line-height: 0.92`, `letter-spacing: 0.01em`. Used for headings, brand mark (`0P`), stat numerals, and large card glyphs.
  - Body (`body`): `ui-sans-serif, system-ui, "Segoe UI", Helvetica, Arial, sans-serif` — antialiased; prose uses `text-[12.5px]` to `text-[15px]` with `leading-relaxed` and `text-dim`.
  - Monospace (`.mono`): `ui-monospace, "SF Mono", Menlo, Consolas, monospace` — uppercase, `letter-spacing: 0.16em`. Used for all micro-labels, pills, nav links, timestamps, and buttons (`text-[8px]`–`text-[11px]`).
- Audience level color accents: emerald (`beginner`), sky or amber (`mediocre`), amber or violet (`elite`) in `src/components/MessengerParts.tsx`, `src/components/TierPanels.tsx`, `src/components/UserSearchResultCard.tsx`, and `src/app/title/[slug]/page.tsx`; monochrome border variants in `src/components/PanelThread.tsx`.

## Icon Conventions

**No Icon Component Library:**
- Do not add `lucide-react`, `heroicons`, or SVG icon sprite packages (`package.json` contains zero icon dependencies).

**Permitted Icon Patterns:**
- **Inline `<svg>`**: Use strictly for data charts, custom brand marks, and bespoke controls (`src/components/PowerSpark.tsx` sparklines, `src/components/FranchiseTree.tsx` `PowerCurve` chart, `src/components/Messenger.tsx` send plane `<svg viewBox="0 0 24 24">`, and `src/app/icon.svg`).
- **Unicode & ASCII Symbols**: Use `→`, `←`, `▲`, `▼`, `✕`, `✓`, `✦`, `—`, `·`, `⌘K` for directional cues, voting arrows, and keyboard shortcuts (`src/components/PanelThread.tsx`, `src/components/NavSearchButton.tsx`, `src/components/QuickSearchModal.tsx`).
- **Emoji Badges**: Use semantic Unicode emoji inline inside labels and icon buttons (`🔍` for search, `✈️` for direct messages in `src/components/Nav.tsx` and `src/components/UserSearchResultCard.tsx`, `🎬`/`👥`/`💬`/`🔒`/`💡`/`🎭`/`📐`/`⚠️`/`📝`/`📑` in `src/components/QuickSearchModal.tsx`, `src/components/TierPanels.tsx`, `src/components/ProfileFeedTabs.tsx`).
- **CSS Geometric Indicators**: Use `h-1.5 w-1.5 rounded-full ... animate-pulse` dots for live status and `h-px w-10 bg-paper/40` hairlines for section kickers.

## Mobile, Tablet & Desktop Layout Patterns

**Viewport & Safe Areas (`src/app/layout.tsx`):**
- Export Next.js `viewport: Viewport` with `width: "device-width"`, `initialScale: 1`, `viewportFit: "cover"`, and `interactiveWidget: "resizes-content"` so on-screen mobile keyboards resize the layout cleanly.

**Responsive Grid & Container Breakpoints:**
- Wrap standard pages in `mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16` (`src/app/library/page.tsx`, `src/app/timeline/page.tsx`, `src/app/profile/page.tsx`, `src/app/title/[slug]/page.tsx`) or `max-w-6xl` (`src/app/panels/page.tsx`, `src/app/u/[username]/page.tsx`, `src/components/Messenger.tsx`).
- Scale catalog grids progressively from 2 columns on mobile: `grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5` (`src/app/library/page.tsx`) or `grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4` (`src/app/page.tsx`).
- Split main content and fixed sidebars at `lg` (`1024px+`): `lg:grid-cols-[1fr_340px]` (`src/app/title/[slug]/page.tsx`) and `lg:grid-cols-[1fr_360px]` (`src/app/profile/page.tsx`).
- Split 2-column auth layouts at `lg` with `hidden ... lg:block` on decorative panels (`src/app/login/page.tsx`) or `order-2 lg:order-1` / `order-1 lg:order-2` ordering (`src/app/signup/page.tsx`).
- Use `gap-px border border-line bg-line` stat grids (`grid-cols-2 sm:grid-cols-4` in `src/app/page.tsx`, `grid-cols-3` in `src/app/profile/page.tsx`).

**Navigation & Scrollable Bars:**
- Desktop nav (`hidden items-center gap-1 md:flex` in `src/components/NavLinks.tsx`) switches below `768px` (`md`) to a native CSS-driven `<details className="group border-t border-line md:hidden">` drawer in `src/components/Nav.tsx`.
- Keep horizontal filter/tab strips single-line and swipeable on mobile with `overflow-x-auto scrollbar-none whitespace-nowrap` and `shrink-0` items (`src/components/LensBar.tsx`, `src/components/LibraryFilters.tsx`, `src/components/ProfileFeedTabs.tsx`).

**Messenger Full-Viewport App Shell (`src/app/globals.css`, `src/components/Messenger.tsx`):**
- Hide global `footer` whenever `[data-messenger-root]` is present (`body:has([data-messenger-root]) footer { display: none !important; }`).
- Below `1024px` (`@media (max-width: 1023px)` and Tailwind `max-lg:` / `lg:`):
  - When a conversation is open (`data-chat-active="true"` + `messenger-chat-active` class on `html`/`body`), hide `nav`, `header`, `[data-lens-bar]`, and `footer`, and lock background scrolling (`overflow: hidden !important; overscroll-behavior: none !important;`).
  - Sync the fixed mobile chat shell (`max-lg:fixed max-lg:inset-x-0 max-lg:top-0 max-lg:h-[100dvh]`) to `window.visualViewport` `offsetTop` and `height`, with `pb-[max(0.625rem,env(safe-area-inset-bottom,0.625rem))]` on the composer bar.
  - Force `font-size: 16px !important` (`text-[16px] sm:text-xs` / `sm:text-sm`) on `[data-messenger-root]` `input` and `textarea` elements below `1024px` to prevent iOS Safari focus zoom.
  - Toggle between sidebar inbox (`isChatOpenOnMobile ? "hidden lg:flex" : "flex"`) and thread pane (`!isChatOpenOnMobile ? "hidden lg:flex" : "flex"`), rendering the unified `lg:grid lg:grid-cols-[320px_1fr]` split on `1024px+` desktop.

## Function Design

**Size & Parameters:**
- Keep utility helpers in `src/lib/` focused and under ~50 lines (`normalizeLens`, `fetchWithRetry`, `escapeLikePattern`, `allowMessageSend`, `isSameOriginRequest`).
- Accept a single typed options object for multi-parameter helpers (`AskTitleAIInput` in `src/lib/ai-gateway.ts`, `searchAniList` params in `src/lib/anilist.ts`) and typed destructured prop objects on React components.

**Return Values:**
- Return explicit `null` when optional lookup or config checks miss (`getCurrentUser`, `loadPartnerByIdentifier`, `getSignedStorageUrl`, `getRealtimeUrl`).

## Module Design

**Exports:**
- Prefer named exports across `src/components/*`, `src/lib/*`, and `src/db/*`. Reserve `export default` for Next.js App Router conventions (`page.tsx`, `layout.tsx`, `error.tsx`, `not-found.tsx`) and Hono app exports (`src/functions/archive.ts`, `hello.ts`).

**Barrel Files:**
- Barrel `index.ts` re-exports are not used for components or `src/lib/`; only `src/db/index.ts` exposes the `db` and `pool` singletons alongside schema types imported directly from `@/db/schema`.

---

*Convention analysis: 2026-12-01*
