# Requirements: ZeroPanelVerse Security, UI Craft & Multi-Device Reliability

**Defined:** 2026-12-01
**Core Value:** Users must be able to browse spoiler-safe guides, curate profiles, and communicate via real-time direct messages safely across laptop, tablet, and mobile screens without security vulnerabilities, layout breakage, or sync failures.

## v1 Requirements

### Security & Privacy Hardening

- [ ] **SEC-01**: Escape all Schema.org JSON-LD `<script type="application/ld+json">` payloads via a shared `safeJsonLd()` helper (`<`, `>`, `&`, `\u2028`, `\u2029`) so user bios, display names, or external metadata cannot trigger stored XSS.
- [ ] **SEC-02**: Configure HTTP security headers in `next.config.ts` (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security`, and strict `Content-Security-Policy` supporting Neon Realtime `wss://`, AniList posters, and inline hydration).
- [ ] **SEC-03**: Lock down AI Gateway endpoints (`POST /api/ai/ask`, Neon Function `POST /ai/briefing`) behind authentication, per-user rate limits, server-side lens derivation, server model allowlisting, strict prompt delimiters, `maxOutputTokens` caps, and restricted CORS; verify `audience`, `algorithms: ["EdDSA"]`, and `email_verified === true` before linking email in `src/functions/archive.ts`.
- [ ] **SEC-04**: Harden avatar uploads and serving (`/api/uploads/avatar`, `/api/avatars/[username]`, `src/lib/storage.ts`) with same-origin CSRF checks, magic-byte image inspection (PNG/JPEG/WebP/GIF), strict `avatars/user-${userId}-` ownership prefix on deletion, cleanup on DB failure, proxy byte streaming instead of raw presigned S3 redirects, and removal of internal key/ID leaks (`?format=json` and per-request S3 presigning in `getCurrentUser()`).
- [ ] **SEC-05**: Validate all Server Actions (`votePanelAction`, `watchlistAction`, `createPanelAction`, `deletePanelAction`, `followUserAction`, `updateProfileAction`) with `zod`, enforce server-side lens/room authorization inside `revealPanelAction`, fix `avatarGlyph` codepoint slicing (`Array.from`), fix `deletePanelAction` revalidation, replace synchronous `scryptSync` with async `scrypt`, delay `neonAuthId` linking until email verification, harden `isSameOriginRequest`, add distributed/Postgres-backed + in-memory rate limiting on auth/OTP/waitlist/API abuse targets, and gate demo password seeding safely.
- [ ] **SEC-06**: Lock down `/api/neon/status` and minimize `/api/health` (no raw DB/S3 errors, table counts, branch/function URLs, or hardcoded Neon org billing links exposed publicly); strip unnecessary `email`/`neonAuthId` PII from client component props; fix `escapeLikePattern` on search routes, qualify `users.id` in `library/page.tsx`, mark `sitemap.ts` `force-dynamic`, stop unauthenticated `generateMetadata` AniList writes + require `isAdult: false` & `notFound()` on unmatched slugs, and enforce `sslmode=verify-full` in `scripts/`.

### Custom Fonts, Icon Pack & Brand Iconography

- [ ] **ICON-01**: Load custom Google fonts (`Archivo_Black`, `Space_Grotesk`, `JetBrains_Mono`) via `next/font/google` in `src/app/layout.tsx`, bind CSS variables `--font-display`, `--font-body`, and `--font-mono` in `src/app/globals.css`, and upgrade `opengraph-image.tsx` + readable micro-typography sizes.
- [ ] **ICON-02**: Install `lucide-react` and create custom ZeroPanelVerse brand & domain SVG icons (`src/components/icons/ZeroIcons.tsx` + refined `src/app/icon.svg`) covering brand mark (`0P`), manga-panel frames, reading lens emblems (Beginner/Mediocre/Elite), format crests (Anime/Manga/Manhwa), DMs, profile, followers/following, posts, pictures, text/notes, and search/status badges.
- [ ] **ICON-03**: Replace all raw keyboard emojis and ad-hoc Unicode control glyphs across `Nav`, `NavSearchButton`, `QuickSearchModal`, `LibraryFilters`, `ProfileFeedTabs`, `ProfileFollowButton`, `UserSearchResultCard`, `TierPanels`, `Messenger`, `MessengerParts`, `PanelThread`, `AskArchiveAI`, `AuthPanel`, `ProfileEditor`, and app pages (`page.tsx`, `messages/page.tsx`, `title/[slug]/page.tsx`, `global-error.tsx`) with crisp, theme-matched SVG icons, and unify uploaded `<UserAvatar>` rendering across every user card, profile, follower/following row, and panel thread.

### Responsive Multi-Device Stability & Messenger Reliability

- [ ] **RESP-01**: Stabilize global navigation, modal search, catalog filters, timeline tree, profile, streaming waitlist, and title pages across mobile (`320px–639px`), tablet (`768px–1023px`), and laptop (`1024px+`) breakpoints — eliminating tablet nav collisions, auto-closing mobile nav drawers on route change, fixing `min-w-0` grid overflows, preventing global iOS `<input>`/`<select>`/`<textarea>` zoom (`16px` mobile inputs), and eliminating short-laptop height clipping.
- [ ] **MSG-01**: Make Direct Messages reliable across all edge cases: stop 1s renewal loops on `401` sign-out, detect cross-tab session user switches, fix numeric `?with=<id>` URL refetch loops, sequence `markConversationRead` cleanly before SSR inbox/thread snapshots, add SQL per-partner inbox aggregation + cursor "Load older messages" pagination beyond 150/200 rows, add user DM mute/block safety & error banners, and upgrade Messenger responsive tablet split view (`md:grid-cols-[260px_1fr] lg:grid-cols-[320px_1fr]`) + mobile keyboard drawer handling.

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| SEC-01 | Phase 1 | Pending |
| SEC-02 | Phase 1 | Pending |
| SEC-03 | Phase 1 | Pending |
| SEC-04 | Phase 1 | Pending |
| SEC-05 | Phase 1 | Pending |
| SEC-06 | Phase 1 | Pending |
| ICON-01 | Phase 2 | Pending |
| ICON-02 | Phase 2 | Pending |
| ICON-03 | Phase 2 | Pending |
| RESP-01 | Phase 3 | Pending |
| MSG-01 | Phase 3 | Pending |

**Coverage:**
- v1 requirements: 11 total
- Mapped to phases: 11
- Unmapped: 0

---
*Requirements defined: 2026-12-01*
*Last updated: 2026-12-01 after onboarding initialization*
