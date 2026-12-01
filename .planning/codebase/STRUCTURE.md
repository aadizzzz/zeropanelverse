---
last_mapped_commit: f895789d7cb9933099556245086d4a11dd162d9e
last_mapped_at: 2026-12-01
---
# Codebase Structure

**Analysis Date:** 2026-12-01

## Directory Layout

```text
zeropanelverse-main/
├── .agents/                        # Agent rules & installed Neon/Gravitas skills
│   ├── rules/
│   │   └── database-drizzle.md     # Drizzle SQL qualification & fallback rules
│   └── skills/                     # Project skills (gravitas, neon, neon-auth, neon-realtime, etc.)
├── .planning/                      # GSD planning & codebase documentation
│   └── codebase/
│       ├── ARCHITECTURE.md         # Architecture, auth flow, data flow & responsive layout
│       └── STRUCTURE.md            # Directory layout, routing map & UI/emoji/SVG inventory
├── public/                         # Static public assets served at /
│   ├── favicon.ico                 # Legacy browser favicon
│   ├── images/
│   │   ├── hero-ink.jpg            # Monochrome background texture for hero/login/signup
│   │   └── streaming-ink.jpg       # Streaming roadmap hero backdrop
│   └── posters/                    # 24 local fallback poster images (`<slug>.jpg`)
├── scripts/                        # Standalone Node/Postgres operational & seeding scripts
│   ├── check-counts.mjs            # Inspects title format counts & column names via pg
│   ├── download-posters.js         # Downloads 24 poster JPEGs into `public/posters/`
│   ├── seed-vast-catalog.mjs       # Bulk catalog ingestion script into PostgreSQL
│   ├── sync-db.mjs                 # Verifies DB connectivity and title count
│   └── verify-all.mjs              # Queries DB format counts and sample manhwa/manga rows
├── src/
│   ├── proxy.ts                    # Next.js 16 proxy middleware (Neon Auth route gate)
│   ├── app/                        # Next.js App Router pages, API routes, error/SEO files
│   │   ├── api/                    # REST & SSE API route handlers (12 routes)
│   │   ├── library/                # Catalog & panelist search page
│   │   ├── login/                  # Sign-in page
│   │   ├── messages/               # Real-time Direct Messenger page
│   │   ├── panels/                 # Global community feed (Lounge & Open Floor)
│   │   ├── profile/                # Authenticated personal dashboard & avatar editor
│   │   ├── search/                 # Query-preserving redirect to `/library`
│   │   ├── signup/                 # Registration & 6-digit email OTP verification page
│   │   ├── streaming/              # Streaming player roadmap & waitlist page
│   │   ├── timeline/               # Global era chronology tree & power sparklines
│   │   ├── title/[slug]/           # Dynamic title detail, FranchiseTree, AI & PanelThread
│   │   ├── u/[username]/           # Dynamic public curator profile & social tabs
│   │   ├── error.tsx               # Segment error boundary
│   │   ├── favicon.ico             # App Router icon asset
│   │   ├── global-error.tsx        # Root layout fallback error boundary
│   │   ├── globals.css             # Tailwind v4 `@theme`, monochrome tokens, textures & mobile chat CSS
│   │   ├── icon.svg                # `0P` SVG app icon
│   │   ├── layout.tsx              # Root server layout (`Nav`, `LensBar`, `RealtimeRoot`, footer)
│   │   ├── loading.tsx             # Global Suspense skeleton grid
│   │   ├── manifest.ts             # Web App Manifest (`/manifest.webmanifest`)
│   │   ├── not-found.tsx           # Monochrome 404 panel
│   │   ├── opengraph-image.tsx     # Dynamic 1200x630 PNG OG generator (`/opengraph-image`)
│   │   ├── page.tsx                # Homepage showcase
│   │   ├── robots.ts               # Crawler directives (`/robots.txt`)
│   │   └── sitemap.ts              # Dynamic XML sitemap (`/sitemap.xml`)
│   ├── components/                 # 25 React UI & client interactive components
│   ├── db/                         # PostgreSQL pool & Drizzle schema
│   │   ├── index.ts                # IPv4-first `pg.Pool` + Drizzle ORM instance
│   │   └── schema.ts               # 10 tables & domain TypeScript types
│   ├── functions/                  # Standalone Neon Functions (Hono)
│   │   └── archive.ts              # Hono API (`/`, `/health`, `/me/activity`, `/ai/briefing`)
│   └── lib/                        # Core server logic, auth, Neon SDK adapters, seed datasets
│       ├── auth/                   # Neon Auth server & browser client wrappers
│       │   ├── client.ts           # `"use client"` `createAuthClient()`
│       │   └── server.ts           # `createNeonAuth()`, `hasNeonAuthConfig()`, `getEmailOtpApi()`
│       ├── actions.ts              # 16 Server Actions
│       ├── ai-gateway.ts           # `@neon/ai-sdk-provider` catalog & `askTitleAI()`
│       ├── anilist.ts              # AniList GraphQL search & PostgreSQL upsert caching
│       ├── auth.ts                 # `getCurrentUser()`, auto-provisioning, scrypt helpers
│       ├── db-init.ts              # Idempotent `ensureSeeded()` (base, franchise, social)
│       ├── lens-shared.ts          # Client/server pure lens helpers & spoiler rules
│       ├── lens.ts                 # Server cookie/user `getLens()` resolver
│       ├── message-bus.ts          # Global `EventEmitter` pub/sub for SSE DMs
│       ├── messages-server.ts      # DM queries, validation, rate limiter, same-origin check
│       ├── neon-functions.ts       # URL builders & health prober for Neon Functions
│       ├── net.ts                  # `fetchWithRetry()` for transient DNS/socket errors
│       ├── realtime-queries.ts     # Shared snake_case Drizzle queries for Realtime sealing
│       ├── realtime.ts             # `@neon/realtime/server` + `drizzleAdapter()` singleton
│       ├── seed-data.ts            # 25 curated titles & 13 starter Lounge panels
│       ├── seed-franchise.ts       # Franchise tree map + Open Floor starter panels
│       ├── seed-nodes-a.ts         # Franchise tree nodes (part A)
│       ├── seed-nodes-b.ts         # Franchise tree nodes (part B)
│       ├── seo.ts                  # Schema.org JSON-LD generators & SEO constants
│       └── storage.ts              # `files-sdk` (`neon({ bucket: "uploads" })`) avatar storage
├── .env.example                    # Template environment variables (existence noted only)
├── .env.local                      # Local secrets file (gitignored; never read)
├── .gitignore                      # Ignores `.next`, `.env*.local`, `.env`, `.neon`, `node_modules`
├── .neon                           # Local Neon CLI project link metadata (gitignored; never read)
├── drizzle.config.ts               # Drizzle Kit PostgreSQL migration/push config
├── eslint.config.mjs               # Flat ESLint 9 config (`eslint-config-next/core-web-vitals`)
├── hello.ts                        # Minimal Neon Function (`hello` endpoint in `neon.ts`)
├── neon.ts                         # `@neon/config/v1` declarative Neon services & branch policy
├── next.config.ts                  # Empty `NextConfig`
├── package.json                    # Scripts & dependencies (Next 16.2.6, React 19.2.6, Tailwind 4)
├── postcss.config.mjs              # `@tailwindcss/postcss`
├── README.md                       # Setup, scripts, demo credentials, SEO guide
├── skills-lock.json                # Installed agent skills lockfile
└── tsconfig.json                   # TypeScript config (`@/*` -> `./src/*`, `strict: true`)
```

## Directory Purposes

**`src/app/`:**
- Purpose: Next.js 16 App Router pages, layouts, error/loading boundaries, metadata routes, and REST/SSE API handlers.
- Contains: Server Components by default, `"use client"` error boundaries, `route.ts` API handlers.
- Key files: `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `src/app/title/[slug]/page.tsx`, `src/app/messages/page.tsx`.

**`src/app/api/`:**
- Purpose: HTTP endpoints for Neon Auth catch-all, search, titles catalog, DMs (REST, Realtime sealing, SSE), avatar upload/signing, Neon AI Gateway, and service diagnostics.
- Contains: 12 `route.ts` modules.
- Key files: `src/app/api/auth/[...path]/route.ts`, `src/app/api/messages/route.ts`, `src/app/api/messages/live/route.ts`, `src/app/api/search/route.ts`, `src/app/api/neon/status/route.ts`.

**`src/components/`:**
- Purpose: Modular UI panels, interactive filters, search modal, franchise tree visualization, auth forms, profile editors, and real-time messenger UI.
- Contains: 25 `.tsx` files (17 `"use client"`, 8 Server/isomorphic).
- Key files: `src/components/Nav.tsx`, `src/components/LensBar.tsx`, `src/components/QuickSearchModal.tsx`, `src/components/Messenger.tsx`, `src/components/TierPanels.tsx`, `src/components/FranchiseTree.tsx`.

**`src/db/`:**
- Purpose: PostgreSQL client configuration and Drizzle ORM schema definitions.
- Contains: Connection pool singleton (`src/db/index.ts`) and 10 relational tables (`src/db/schema.ts`).

**`src/functions/`:**
- Purpose: Standalone edge/serverless Hono functions deployed via `@neon/config` (`neon.ts`).
- Contains: `src/functions/archive.ts` (alongside root `hello.ts`).

**`src/lib/`:**
- Purpose: Business logic, Server Actions, auth/session linking, lens calculation, Neon SDK integrations, AniList ingestion, SEO schemas, and seed fixtures.
- Contains: 21 TypeScript modules organized flatly plus `src/lib/auth/`.

**`scripts/`:**
- Purpose: Manual maintenance and verification scripts executed directly via Node (note: several read `.env.local` directly via `fs.readFileSync`).
- Contains: `check-counts.mjs`, `download-posters.js`, `seed-vast-catalog.mjs`, `sync-db.mjs`, `verify-all.mjs`.

**`public/`:**
- Purpose: Unprocessed static media assets (`hero-ink.jpg`, `streaming-ink.jpg`, `favicon.ico`, and 24 fallback poster images in `public/posters/`).

## Key File Locations

**Entry Points:**
- `src/proxy.ts`: Request-level Neon Auth gate (`proxy` export).
- `src/app/layout.tsx`: Root Server Component shell (`RealtimeRoot` + `Nav` + `LensBar` + `footer`).
- `src/app/page.tsx`: Landing page (`/`).
- `src/functions/archive.ts`: Standalone Hono Neon Function (`archive`).
- `hello.ts`: Minimal Neon Function (`hello`).

**Configuration:**
- `package.json`: Dependency manifest and npm scripts (`dev`, `build`, `start`, `lint`, `typecheck`, `db:generate`, `db:push`, `db:studio`).
- `next.config.ts`: Next.js configuration.
- `neon.ts`: Declarative Neon services (`preview.realtime`, `auth`, `aiGateway`, `functions`, `buckets.uploads`, branch TTL policy).
- `drizzle.config.ts`: Drizzle Kit PostgreSQL schema & unpooled connection settings.
- `tsconfig.json`: Strict TypeScript config with `@/*` -> `./src/*` path alias.
- `eslint.config.mjs`: ESLint 9 flat config (`eslint-config-next/core-web-vitals`).
- `postcss.config.mjs`: PostCSS config enabling `@tailwindcss/postcss`.

**Core Logic:**
- `src/db/schema.ts`: Complete relational model (`users`, `sessions`, `titles`, `title_nodes`, `panels`, `panel_votes`, `watchlist`, `stream_waitlist`, `follows`, `direct_messages`).
- `src/lib/actions.ts`: All 16 Next.js `"use server"` actions.
- `src/lib/auth.ts` & `src/lib/auth/server.ts`: Neon Auth verification, `users` auto-provisioning, and legacy scrypt helpers.
- `src/lib/lens.ts` & `src/lib/lens-shared.ts`: Audience level & spoiler visibility matrix.
- `src/lib/messages-server.ts` & `src/lib/realtime-queries.ts`: Direct message persistence, rate limits, and Realtime sealed queries.
- `src/lib/anilist.ts`: AniList GraphQL integration and tier synthesis.

**Diagnostics & Ops:**
- `src/app/api/health/route.ts`: Lightweight DB + env-presence health endpoint.
- `src/app/api/neon/status/route.ts`: Comprehensive probe of Postgres, Auth, Object Storage, AI Gateway, Functions, and Realtime.

## Complete Routing Map

### App Router Pages & Metadata Routes

| URL Pattern | File | Type | Auth Gate | Notes |
|-------------|------|------|-----------|-------|
| `/` | `src/app/page.tsx` | SSR (`force-dynamic`) | Public | Hero, format counts, JJK spotlight, 24 featured cards, 3 latest panels |
| `/library` | `src/app/library/page.tsx` | SSR (`force-dynamic`) | Public | `?q=`, `?tab=all\|titles\|users`, `?format=`, `?genre=`, `?level=`, `?sort=` |
| `/search` | `src/app/search/page.tsx` | SSR (`force-dynamic`) | Public | Redirects to `/library` preserving search params |
| `/timeline` | `src/app/timeline/page.tsx` | SSR (`force-dynamic`) | Public | `?path=beginner\|mediocre\|elite`, `?format=` |
| `/panels` | `src/app/panels/page.tsx` | SSR (`force-dynamic`) | Public (lens-filtered) | `?kind=`, `?room=lounge\|open` |
| `/title/[slug]` | `src/app/title/[slug]/page.tsx` | SSR (`force-dynamic`) | Public (lens-guarded) | Dynamic metadata + Schema.org + AniList auto-ingest fallback |
| `/streaming` | `src/app/streaming/page.tsx` | SSR (`force-dynamic`) | Public | Player roadmap + `WaitlistForm` |
| `/login` | `src/app/login/page.tsx` | SSR (`force-dynamic`) | Guest only | Redirects `/profile` if authenticated |
| `/signup` | `src/app/signup/page.tsx` | SSR (`force-dynamic`) | Guest only | Redirects `/profile` if authenticated |
| `/profile` | `src/app/profile/page.tsx` | SSR (`force-dynamic`) | Protected | Gated by `src/proxy.ts` + server `redirect("/login")` |
| `/u/[username]` | `src/app/u/[username]/page.tsx` | SSR (`force-dynamic`) | Public | Social profile, follow/DM actions, `ProfileFeedTabs` |
| `/messages` | `src/app/messages/page.tsx` | SSR (`force-dynamic`) | Auth-gated UI | `?with=<username>`; renders `Messenger` when signed in |
| `/manifest.webmanifest` | `src/app/manifest.ts` | Metadata Route | Public | PWA manifest |
| `/robots.txt` | `src/app/robots.ts` | Metadata Route | Public | Crawler rules (disallows `/api/`, `/login`, `/signup`, `/profile`, `/messages`) |
| `/sitemap.xml` | `src/app/sitemap.ts` | Metadata Route | Public | Dynamic URLs from `titles` and `users` tables |
| `/opengraph-image` | `src/app/opengraph-image.tsx` | OG Image (`nodejs`) | Public | 1200x630 PNG social card |

### API Routes & Neon Functions

| Endpoint | File | Methods | Auth |
|----------|------|---------|------|
| `/api/auth/[...path]` | `src/app/api/auth/[...path]/route.ts` | `GET`, `POST`, `PUT`, `DELETE`, `PATCH` | Neon Auth proxy |
| `/api/titles` | `src/app/api/titles/route.ts` | `GET` | Public |
| `/api/search` | `src/app/api/search/route.ts` | `GET` | Optional session (for `isFollowing`) |
| `/api/messages` | `src/app/api/messages/route.ts` | `GET`, `POST`, `PATCH` | Session (`POST`/`PATCH` + same-origin) |
| `/api/messages/live` | `src/app/api/messages/live/route.ts` | `POST` | Session + same-origin |
| `/api/messages/stream` | `src/app/api/messages/stream/route.ts` | `GET` | Session |
| `/api/uploads/avatar` | `src/app/api/uploads/avatar/route.ts` | `POST`, `DELETE` | Session |
| `/api/avatars/[username]` | `src/app/api/avatars/[username]/route.ts` | `GET` | Public (`302` signed URL or JSON) |
| `/api/ai/models` | `src/app/api/ai/models/route.ts` | `GET` | Public |
| `/api/ai/ask` | `src/app/api/ai/ask/route.ts` | `POST` | Public (lens-scoped) |
| `/api/health` | `src/app/api/health/route.ts` | `GET` | Public |
| `/api/neon/status` | `src/app/api/neon/status/route.ts` | `GET` | Public (optional session) |
| Neon Function `archive` (`/`, `/health`, `/me/activity`, `/ai/briefing`) | `src/functions/archive.ts` | `GET`, `POST`, `OPTIONS` | `/me/activity` requires `Bearer` JWT (`jose`) |
| Neon Function `hello` (`/`) | `hello.ts` | `GET` | Public |

## Component Inventory (`src/components/`)

| Component | File | Kind | Purpose & Responsive Notes |
|-----------|------|------|----------------------------|
| `Nav` | `src/components/Nav.tsx` | Server | Sticky header (`z-50 glass`); desktop nav links (`md:flex`), collapsible `<details>` mobile menu (`md:hidden`), user badge (`sm:block`) |
| `NavLinks` | `src/components/NavLinks.tsx` | Client | Active route highlighting (`usePathname`); horizontal (`md:flex`) vs vertical drawer mode |
| `NavSearchButton` | `src/components/NavSearchButton.tsx` | Client | Global `Cmd+K` / `Ctrl+K` / `/` listener; hides `<kbd>` badge below `sm:` |
| `QuickSearchModal` | `src/components/QuickSearchModal.tsx` | Client | Fullscreen `z-[100]` modal (`max-w-3xl max-h-[85vh]`); debounced `/api/search`; `sm:grid-cols-2` user cards |
| `LensBar` | `src/components/LensBar.tsx` | Client | Persistent `data-lens-bar` strip; horizontal scroll (`overflow-x-auto`) on mobile/tablet; hint visible at `lg:block` |
| `RealtimeRoot` | `src/components/RealtimeRoot.tsx` | Client | Initializes `createRealtimeClient` + `drizzleParsers` and mounts `RealtimeProvider` when `realtimeUrl` exists |
| `Messenger` | `src/components/Messenger.tsx` | Client | Real-time DM inbox + chat pane (`lg:grid-cols-[320px_1fr]`); below `lg:` switches to single-pane `VisualViewport`-locked fullscreen shell |
| `MessengerParts` | `src/components/MessengerParts.tsx` | Client | `LiveInboxSubscriber`, `LiveThreadSubscriber`, `PartnerAvatar`, `MessageBubble`, date/time formatters (`max-w-[86%] sm:max-w-[74%]`) |
| `AuthPanel` | `src/components/AuthPanel.tsx` | Client | Login/Signup forms (`useActionState`) + `OtpVerificationCard` 6-digit email verification (`sm:grid-cols-2`, `sm:grid-cols-3`) |
| `ProfileEditor` | `src/components/ProfileEditor.tsx` | Client | Avatar S3 upload/delete (`/api/uploads/avatar`) + profile form (`updateProfileAction`, `sm:grid-cols-2`) |
| `NeonActivityCard` | `src/components/NeonActivityCard.tsx` | Client | Calls `authClient.token()` and fetches `archive` Neon Function `/me/activity` |
| `ProfileFeedTabs` | `src/components/ProfileFeedTabs.tsx` | Client | Tabbed social profile (`posts`, `watchlist`, `followers`, `following`); horizontal scroll tabs on mobile; `sm:grid-cols-2` watchlist |
| `ProfileHeaderActions` | `src/components/ProfileFollowButton.tsx` | Client | Optimistic follow toggle (`followUserAction`), edit profile, and direct message CTA |
| `UserSearchResultCard` | `src/components/UserSearchResultCard.tsx` | Client | Panelist card in compact (`QuickSearchModal`) and full (`/library`) variants with optimistic follow + DM links |
| `LibraryFilters` | `src/components/LibraryFilters.tsx` | Client | URL-synced tabs (`all`/`users`/`titles`), format pills, search bar, and filter selects (`sm:grid-cols-2` / `sm:grid-cols-4`) |
| `TitleCard` | `src/components/TitleCard.tsx` | Server | Archive card wrapping `PosterArt`, studio, rating, tagline, 3 genres, Beginner vs Elite difficulty strip |
| `PosterArt` | `src/components/PosterArt.tsx` | Client | Layered poster artwork with DB `posterUrl` -> `/posters/<slug>.jpg` -> textured glyph fallback |
| `TierPanels` | `src/components/TierPanels.tsx` | Client | Interactive Beginner / Mediocre / Elite perspective switcher with server-enforced lock screen (`lg:grid-cols-[1.3fr_1fr]`) |
| `FranchiseTree` | `src/components/FranchiseTree.tsx` | Client | Collapsible franchise chronology tree, suggested route, and inline SVG `PowerCurve` (`sm:grid-cols-4` metadata) |
| `PowerSpark` | `src/components/PowerSpark.tsx` | Server | Compact inline SVG sparkline rendered on `/timeline` |
| `AskArchiveAI` | `src/components/AskArchiveAI.tsx` | Client | Queries `/api/ai/models` and posts lens-scoped questions to `/api/ai/ask` (`sm:flex-row`) |
| `PanelThread` | `src/components/PanelThread.tsx` | Client | Lounge / Open Floor discussion switcher, post composer (`sm:grid-cols-[1fr_140px_130px_130px]`), voting, and `SpoilerVeil` |
| `SpoilerVeil` | `src/components/SpoilerVeil.tsx` | Client | Masks spoiler-grade text and calls `revealPanelAction()` on user click (`sm:flex-row`) |
| `WatchlistControls` | `src/components/WatchlistControls.tsx` | Client | `Plan`, `In progress`, `Finished`, and `Remove` buttons (`watchlistAction`) |
| `WaitlistForm` | `src/components/WaitlistForm.tsx` | Client | Streaming waitlist signup form (`joinWaitlistAction`, `sm:grid-cols-[1fr_140px_130px_auto]`) |

## Emoji, Symbol, SVG & Font Footprint Inventory

### 1. Random Keyboard / Unicode Emoji Usage in UI (`src/app/` & `src/components/`)

Zero icon libraries (such as `lucide-react` or `@heroicons/react`) exist in `package.json`. UI iconography relies predominantly on raw keyboard emojis mixed into text strings:

| Emoji | Context / Label | Exact Locations (`file:line`) |
|-------|-----------------|-------------------------------|
| `✈️` | Direct Messages nav link, empty states, "Message" buttons | `src/components/Nav.tsx:37`, `src/app/messages/page.tsx:40`, `src/components/Messenger.tsx:1650`, `src/components/ProfileFeedTabs.tsx:267,315`, `src/components/ProfileFollowButton.tsx:67,93`, `src/components/UserSearchResultCard.tsx:130,272` |
| `🔍` | Search buttons, modal input/empty state, Messenger search input | `src/components/NavSearchButton.tsx:37`, `src/components/QuickSearchModal.tsx:146,294`, `src/components/Messenger.tsx:1148` |
| `🎬` | Titles tab label, title picker attachment button | `src/components/QuickSearchModal.tsx:210,350`, `src/components/LibraryFilters.tsx:132`, `src/components/Messenger.tsx:1584` |
| `👥` | Panelists/Users & Followers tab labels | `src/components/QuickSearchModal.tsx:199,323`, `src/components/LibraryFilters.tsx:113`, `src/components/ProfileFeedTabs.tsx:98` |
| `💬` | Community Panels quick category, empty inbox placeholder | `src/components/QuickSearchModal.tsx:286`, `src/components/Messenger.tsx:1222` |
| `✨` | Featured Panelists heading, Following tab label | `src/components/QuickSearchModal.tsx:233`, `src/components/ProfileFeedTabs.tsx:113` |
| `📝` | Posts & Reviews tab label | `src/components/ProfileFeedTabs.tsx:68` |
| `📑` | Watchlist tab label | `src/components/ProfileFeedTabs.tsx:83` |
| `📺` | Anime Archive quick category | `src/components/QuickSearchModal.tsx:265` |
| `📖` | Manga Archive quick category | `src/components/QuickSearchModal.tsx:272` |
| `⚡` | Demo mode banner, Quick Categories / Manhwa Archive, Beginner hook bullet | `src/app/page.tsx:132`, `src/components/QuickSearchModal.tsx:257,279`, `src/components/TierPanels.tsx:64` |
| `💡` | Library tip footer, Beginner 5 Reasons heading | `src/components/LibraryFilters.tsx:309`, `src/components/TierPanels.tsx:166` |
| `⚠️` | Root error icon, Elite uncensored lore warning | `src/app/global-error.tsx:16`, `src/app/title/[slug]/page.tsx:624`, `src/components/TierPanels.tsx:397` |
| `🎨` | Beginner visual & audio spectacle bullet | `src/components/TierPanels.tsx:65` |
| `🧠` | Beginner accessible yet rewarding bullet | `src/components/TierPanels.tsx:66` |
| `🛡️` | Beginner zero filler pacing bullet | `src/components/TierPanels.tsx:67` |
| `🔥` | Beginner unforgettable cast bullet | `src/components/TierPanels.tsx:68` |
| `🔒` | Locked Tier tab indicator | `src/components/TierPanels.tsx:95` |
| `🎯` | Beginner recommended entry point heading | `src/components/TierPanels.tsx:194` |
| `🎭` | Mediocre cast & character spotlight | `src/app/title/[slug]/page.tsx:600`, `src/components/TierPanels.tsx:271` |
| `⏱️` | Mediocre pacing & adaptation rhythm | `src/app/title/[slug]/page.tsx:602`, `src/components/TierPanels.tsx:292` |
| `👁️` | Mediocre mild spoiler badge | `src/app/title/[slug]/page.tsx:604`, `src/components/TierPanels.tsx:336` |
| `📐` | Elite paneling & sakuga direction | `src/app/title/[slug]/page.tsx:620`, `src/components/TierPanels.tsx:386` |
| `🔬` | Elite thematic thesis & deconstruction | `src/app/title/[slug]/page.tsx:622`, `src/components/TierPanels.tsx:368` |

### 2. Unicode Symbols Used as UI Controls & Badges

- **Close / Clear (`✕`)**: `src/components/QuickSearchModal.tsx:165`, `src/components/LibraryFilters.tsx:209`, `src/components/Messenger.tsx:1157,1504,1569`
- **Checkmarks (`✓`)**: `src/app/title/[slug]/page.tsx:580,582,584`, `src/components/TierPanels.tsx:197,227,237`, `src/components/ProfileFollowButton.tsx:85`, `src/components/UserSearchResultCard.tsx:142,254`
- **Ratings / Bullets (`★`, `✦`)**: `src/app/page.tsx:300`, `src/components/MessengerParts.tsx:233`, `src/components/QuickSearchModal.tsx:407`, `src/components/UserSearchResultCard.tsx:220`, `src/components/TierPanels.tsx:442`
- **Arrows & Carets (`▲`, `▼`, `→`, `←`, `↓`, `⌘`)**: `src/components/PanelThread.tsx:376,386` (upvote/downvote), `src/components/Nav.tsx:93` (mobile menu caret), `src/components/NavSearchButton.tsx:40` (`⌘K`), `src/components/Messenger.tsx:1341,1387,1487`, plus navigation links across `page.tsx`, `library/page.tsx`, `login/page.tsx`, `signup/page.tsx`, `panels/page.tsx`, `streaming/page.tsx`, `timeline/page.tsx`, `AskArchiveAI.tsx`, `FranchiseTree.tsx`, `LibraryFilters.tsx`, `MessengerParts.tsx`, `ProfileFeedTabs.tsx`, `QuickSearchModal.tsx`, `UserSearchResultCard.tsx`.

### 3. SVG Assets & Inline `<svg>` Footprint

Only **five** SVG occurrences exist across the entire `src/` tree:
1. `src/app/icon.svg:1-5` — Static `32x32` monochrome app icon (`0P` text in `#0c0c0c` box), referenced in `src/app/layout.tsx:76,79`, `src/app/manifest.ts:15`, and `src/lib/seo.ts:56`.
2. `src/components/Messenger.tsx:1640-1642` — The **only UI control SVG icon** in the codebase: a `16x16` rotated paper-plane vector inside the Messenger Send button.
3. `src/components/FranchiseTree.tsx:121-161` — Data visualization `<svg viewBox="0 0 680 190">` rendering `PowerCurve` area/line paths and node circles.
4. `src/components/PowerSpark.tsx:20-32` — Data visualization `<svg>` rendering timeline power sparkline `<polyline>` and points.
5. `src/app/globals.css:106` — Data-URI SVG `feTurbulence` noise overlay for `.grain::after`.

### 4. Font & Typography Footprint

- **No Webfont Loader (`next/font` / `@font-face`):** `src/app/layout.tsx` does not import `next/font/google` or local font binaries.
- **CSS Font Stacks (`src/app/globals.css:11-13`):**
  - `--font-display`: `"Archivo Black", "Haettenschweiler", "Impact", "Arial Narrow", sans-serif` (applied via `.display` at `globals.css:53-58` with uppercase + tight `line-height: 0.92`). Falls back to system heavy condensed fonts when `Archivo Black` is absent locally.
  - `--font-body`: `ui-sans-serif, system-ui, "Segoe UI", Helvetica, Arial, sans-serif`.
  - `--font-mono`: `ui-monospace, "SF Mono", Menlo, Consolas, monospace` (applied via `.mono` at `globals.css:59-63` with `letter-spacing: 0.16em` and uppercase).

## Naming Conventions

**Files:**
- App Router segments: lowercase directory names + `page.tsx` / `route.ts`; dynamic segments bracketed (`[slug]`, `[username]`, `[...path]`).
- React components: `PascalCase.tsx` under `src/components/` (e.g., `QuickSearchModal.tsx`, `UserSearchResultCard.tsx`).
- Library & data modules: `kebab-case.ts` under `src/lib/` (e.g., `ai-gateway.ts`, `messages-server.ts`, `realtime-queries.ts`).

**Database & Code Symbols:**
- Drizzle schema tables (`src/db/schema.ts`): `snake_case` SQL names (`title_nodes`, `direct_messages`, `panel_votes`) mapped to `camelCase` TypeScript properties (`experienceLevel`, `spoilerGrade`, `avatarKey`), except `src/lib/realtime-queries.ts` which aliases back to `snake_case` for `@neon/realtime-drizzle`.
- Server Actions (`src/lib/actions.ts`): `*Action` suffix (`signupAction`, `createPanelAction`, `followUserAction`).

## Where to Add New Code

**New App Router Page:**
- Route file: `src/app/<route>/page.tsx` (add `export const dynamic = "force-dynamic";` if reading cookies/session/DB).
- Proxy visibility: Add public routes to `publicRoutes` in `src/proxy.ts:14-30` if unauthenticated access should be permitted when Neon Auth is active.
- SEO / Navigation: Update `src/components/NavLinks.tsx` (if top-level), `src/app/sitemap.ts`, and `src/app/robots.ts`.

**New API Endpoint:**
- Route handler: `src/app/api/<resource>/route.ts` (verify `getCurrentUser()` and `isSameOriginRequest(req)` from `src/lib/messages-server.ts` on cookie-authenticated mutations).

**New UI Component or Icon System:**
- Reusable UI: `src/components/<ComponentName>.tsx`.
- Shared icons (recommended cleanup target): Place a centralized monochrome SVG icon module under `src/components/icons/` (or adopt an icon package) to replace inline keyboard emojis listed above.

**New Server Action or Domain Service:**
- Mutations: Export `"use server"` actions in `src/lib/actions.ts` returning `ActionState` (or split domain actions into `src/lib/actions/<domain>.ts` if `actions.ts` grows further).
- Database tables/queries: Define tables in `src/db/schema.ts`, push via `npm run db:push`, and follow `.agents/rules/database-drizzle.md` for raw SQL table qualification.

**Tests:**
- No test runner or `*.test.*` / `*.spec.*` files currently exist in the repository.

## Special Directories

**`.next/`:**
- Purpose: Next.js compiled build/dev output.
- Generated: Yes (`npm run dev` / `npm run build`).
- Committed: No (`.gitignore`).

**`.agents/`:**
- Purpose: Workspace rules (`.agents/rules/database-drizzle.md`) and installed agent skills (`gravitas`, `neon*`).
- Generated: Managed via skills tooling (`skills-lock.json`).
- Committed: Yes (tracked in workspace).

**`public/posters/`:**
- Purpose: Local poster fallback JPEGs (`<slug>.jpg`) referenced by `PosterArt.tsx` and `seo.ts`.
- Generated: Populated via `scripts/download-posters.js`.
- Committed: Yes.

---

*Structure analysis: 2026-12-01*
