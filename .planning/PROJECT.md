# ZeroPanelVerse

## What This Is

ZeroPanelVerse is a monochrome, ink-and-panel anime, manga, and manhwa archive, community review forum, watch-order timeline explorer, AI reading assistant, and real-time direct messaging platform built with Next.js 16, React 19, Drizzle ORM, and Neon (Postgres, Auth, AI Gateway, Object Storage, Functions, and Realtime). Every title adapts across Beginner (zero-spoiler), Mediocre (mild spoiler), and Elite (full analysis) lenses, while community panelists publish reviews, maintain watchlists, follow curators, and message one another live.

## Core Value

Users must be able to browse spoiler-safe guides, curate profiles, and communicate via real-time direct messages safely across laptop, tablet, and mobile screens without security vulnerabilities, layout breakage, or sync failures.

## Requirements

### Validated

- ✓ Email + OTP verified sign-up and session management via Neon Auth (`@neon/auth`) — existing
- ✓ Lens-filtered anime/manga/manhwa archive (`/`, `/library`, `/timeline`, `/title/[slug]`, `/panels`) — existing
- ✓ Live direct messaging foundation powered by Neon Realtime (`@neon/realtime`) — existing

### Active

- [ ] Eliminate all Critical, High, and Medium user-security vulnerabilities uncovered in `.planning/codebase/CONCERNS.md`
- [ ] Replace raw keyboard emojis with `lucide-react` icons, custom ZeroPanelVerse brand/lens/format SVGs, and `next/font/google` custom typography (`Archivo Black`, `Space Grotesk`, `JetBrains Mono`)
- [ ] Stabilize layout and interaction across laptop (`1024px+`), tablet (`768px–1023px`), and mobile (`320px–639px`) screens without overflow, broken navigation, or input zoom
- [ ] Harden `/messages` reliability across auth changes, pagination beyond 150/200 messages, numeric `?with=` links, read-receipt races, and visible error recovery

### Out of Scope

- Video streaming playback player — `/streaming` remains a roadmap + waitlist page
- Enabling direct browser-to-Postgres PostgREST (Neon Data API) on `direct_messages` — prohibited because Neon Realtime requires RLS off on subscribed tables

## Context

- Brownfield codebase mapped in `.planning/codebase/` (commit `f895789`) on 2026-12-01.
- Security audit identified 4 Critical, 10 High, 12 Medium, and 6 Low issues in `.planning/codebase/CONCERNS.md`, including JSON-LD stored XSS, unauthenticated AI Gateway cost exposure, unverified JWT email linking in `src/functions/archive.ts`, private avatar key/URL disclosure & missing magic-byte verification, empty `next.config.ts` security headers, unvalidated Server Actions + unauthenticated `revealPanelAction`, unauthenticated `/api/neon/status` infra disclosure, unescaped `LIKE` queries, and raw PII serialization.
- UI uses raw Unicode keyboard emojis (`✈️`, `🔍`, `🎬`, `👥`, `📝`, `📑`, `⚠️`, etc.) across navigation, DMs, profile tabs, followers/following, posts, pictures, and tier views, with no `next/font` loader configured in `src/app/layout.tsx`.

## Constraints

- **Database & Drizzle**: Follow `.agents/rules/database-drizzle.md` (explicit column qualification in raw SQL subqueries, avoid silent mock fallbacks masking live DB errors).
- **Neon Realtime**: Leave RLS disabled on `direct_messages` and `panels` with zero `PUBLIC`/`anon`/`authenticated` grants; bind `user.id` strictly on the server before sealing.
- **Compatibility**: Keep `npm run typecheck`, `npm run lint`, and `npm run build` passing cleanly with and without `.env.local` (for Vercel builds).

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Bundle `lucide-react` + custom SVG sprite/components (`ZeroIcons.tsx`) | Monochrome `currentColor` geometric line icons + custom ZeroPanelVerse emblems match the ink-and-paper UI across all OSes | — Pending |
| Load `Archivo_Black`, `Space_Grotesk`, and `JetBrains_Mono` via `next/font/google` | Replaces unbundled `"Archivo Black"` fallback so `.display`, body, and `.mono` typography render identically everywhere | — Pending |
| Require authentication & per-user rate limits on AI Gateway endpoints | Prevents unauthenticated billing exhaustion while showing a crisp sign-in prompt for guests | — Pending |
| Proxy sanitized avatars through `/api/avatars/[username]` without `?format=json` leak | Hides internal `users.id` S3 keys and presigned credentials while preserving private Neon Object Storage access | — Pending |

---
*Last updated: 2026-12-01 after onboarding initialization*
