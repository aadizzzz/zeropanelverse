# Roadmap: ZeroPanelVerse Security, UI Craft & Reliability

## Overview

Harden every user-facing security boundary identified in `.planning/codebase/CONCERNS.md`, unify ZeroPanelVerse's visual language with custom loaded typography (`next/font/google`), `lucide-react`, and custom ZeroPanelVerse brand SVG icons (zero raw keyboard emojis), and polish laptop/tablet/mobile responsiveness plus Direct Messaging reliability end to end.

## Phases

- [x] **Phase 1: Security & Data Integrity Hardening** - Fix Stored XSS, HTTP security headers, AI Gateway/JWT auth & rate limits, private avatar storage leaks & magic-byte checks, Server Action validation/spoiler auth, status endpoint disclosure, and search/metadata/DB hygiene.
- [x] **Phase 2: Custom Fonts, Icon Pack & Brand Iconography** - Load `Archivo Black`, `Space Grotesk`, and `JetBrains Mono` via `next/font/google`, add `lucide-react` + custom ZeroPanelVerse SVGs (`ZeroIcons.tsx` & `UserAvatar`), and eliminate all random keyboard emojis across UI components and pages.
- [x] **Phase 3: Multi-Device UI Stability & Ultra-Reliable Messenger** - Eliminate laptop/tablet/mobile overflow, nav collisions, and global input zoom; harden Messenger session sync, numeric URL links, pagination beyond 150/200 messages, read-receipt race conditions, and mobile keyboard ergonomics.

## Phase Details

### Phase 1: Security & Data Integrity Hardening
**Goal**: Close all Critical, High, and Medium security vulnerabilities across authentication, AI Gateway, avatars, Server Actions, API routes, metadata/XSS, and database queries without breaking legitimate flows.
**Depends on**: Nothing (first phase)
**Requirements**: SEC-01, SEC-02, SEC-03, SEC-04, SEC-05, SEC-06
**Success Criteria** (what must be TRUE):
  1. JSON-LD `<script type="application/ld+json">` payloads escape `<`, `>`, `&`, and line separators everywhere, and `next.config.ts` serves full security headers (`X-Frame-Options`, `CSP`, `Referrer-Policy`, `HSTS`, `X-Content-Type-Options`, `Permissions-Policy`).
  2. `POST /api/ai/ask` and Neon Function `/ai/briefing` require authenticated verified users, allowlisted models, output token caps, and rate limiting, while `archive.ts` verifies JWT `audience`, `EdDSA`, and `email_verified === true`.
  3. `/api/uploads/avatar` verifies same-origin CSRF + image magic bytes, `/api/avatars/[username]` streams images securely without leaking S3 keys or user IDs, all Server Actions validate inputs with Zod (including `revealPanelAction` room/lens auth), and `/api/neon/status` + `/api/health` never disclose internal infra/billing details publicly.
**Plans**: 3 plans

Plans:
- [ ] 01-01: Headers, XSS escaping (`safeJsonLd`), AI Gateway & Neon Function JWT security hardening
- [ ] 01-02: Private avatar proxy, magic-byte validation, Server Action Zod/spoiler auth, async `scrypt` & OTP/session hardening
- [ ] 01-03: Infra endpoint lockdown, PII minimization, search/SQL/AniList/script TLS security fixes

### Phase 2: Custom Fonts, Icon Pack & Brand Iconography
**Goal**: Establish cohesive custom typography and crisp monochrome vector iconography (`lucide-react` + custom ZeroPanelVerse SVGs + unified `UserAvatar`) across the entire app, replacing all keyboard emojis.
**Depends on**: Phase 1
**Requirements**: ICON-01, ICON-02, ICON-03
**Success Criteria** (what must be TRUE):
  1. `next/font/google` loads `Archivo_Black`, `Space_Grotesk`, and `JetBrains_Mono` into CSS variables (`--font-display`, `--font-body`, `--font-mono`), and every UI view renders clean webfont typography.
  2. `lucide-react` + custom SVGs in `src/components/icons/ZeroIcons.tsx` and `src/components/UserAvatar.tsx` power all icons for DMs, profile, followers/following, posts, pictures, texts, reading lenses, tiers, search, votes, and status indicators with zero keyboard emojis left in `src/`.
**Plans**: 2 plans

Plans:
- [ ] 02-01: Install `lucide-react`, wire custom Google Fonts + `ZeroIcons.tsx` + `UserAvatar.tsx` + `icon.svg`
- [ ] 02-02: Replace all keyboard emojis & ad-hoc glyphs and unify `UserAvatar` across pages and components

### Phase 3: Multi-Device UI Stability & Ultra-Reliable Messenger
**Goal**: Guarantee zero layout breakage across laptop (`1024px+`), tablet (`768px–1023px`), and mobile (`320px–639px`) viewports and make Direct Messaging resilient across tab switches, session expirations, large history threads, and mobile keyboards.
**Depends on**: Phase 2
**Requirements**: RESP-01, MSG-01
**Success Criteria** (what must be TRUE):
  1. Desktop, tablet (`768px`), and mobile (`375px`) viewports render `Nav`, `QuickSearchModal`, `LibraryFilters`, `Timeline`, `TitlePage`, `PanelThread`, `AskArchiveAI`, `Profile`, `Streaming`, and `Messenger` with zero horizontal page overflow, zero nav wrap collisions, auto-closing mobile drawer links, and `16px` mobile inputs preventing iOS auto-zoom everywhere.
  2. Messenger handles 401 sign-outs without hammering `/api/messages/live`, detects cross-tab session mismatches, fixes numeric `?with=<id>` refetches, fixes SSR read-receipt/unread races, loads older messages + per-conversation SQL inbox summaries past 150/200 rows, surfaces clear sync/delivery banners, and keeps tablet split-pane + mobile keyboard + title picker smooth.
**Plans**: 2 plans

Plans:
- [ ] 03-01: Responsive layout audit fixes for laptop/tablet/mobile shell, navigation, forms, and catalog/detail/profile views
- [ ] 03-02: Messenger reliability overhaul (auth-sync/401 halt, SQL inbox & cursor pagination, SSR read consistency, block/safety UX, and tablet/mobile polish)

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Security & Data Integrity Hardening | 3/3 | Complete | 2026-12-01 |
| 2. Custom Fonts, Icon Pack & Brand Iconography | 2/2 | Complete | 2026-12-01 |
| 3. Multi-Device UI Stability & Ultra-Reliable Messenger | 2/2 | Complete | 2026-12-01 |
| 2. Custom Fonts, Icon Pack & Brand Iconography | 0/2 | Not started | - |
| 3. Multi-Device UI Stability & Ultra-Reliable Messenger | 0/2 | Not started | - |
