# Phase 1: Security & Data Integrity Hardening - Context

**Gathered:** 2026-12-01
**Status:** Ready for planning

<domain>
## Phase Boundary

Close all Critical, High, and Medium security vulnerabilities identified in `.planning/codebase/CONCERNS.md` across authentication, AI Gateway billing & prompts, Neon Function JWT checks, private avatar storage, Server Actions, HTTP security headers, XSS escaping, API info disclosure, PII serialization, search wildcards, AniList ingestion abuse, and script TLS validation.

</domain>

<decisions>
## Implementation Decisions

### XSS & HTTP Security Headers
- **D-01:** Add `safeJsonLd(data: unknown): string` in `src/lib/seo.ts` escaping `<`, `>`, `&`, `\u2028`, and `\u2029`, and replace raw `JSON.stringify` inside all 9 `<script type="application/ld+json">` tags (`src/app/layout.tsx`, `src/app/u/[username]/page.tsx`, `src/app/title/[slug]/page.tsx`, `src/app/library/page.tsx`, `src/app/panels/page.tsx`, `src/app/streaming/page.tsx`, `src/app/timeline/page.tsx`).
- **D-02:** Configure `headers()` in `next.config.ts` with `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security`, `Permissions-Policy`, and a strict `Content-Security-Policy` permitting `'self'`, Neon Realtime `wss://*.neon.tech` / `https://*.neon.tech`, `https://*.anilist.co`, and `data:` SVG noise textures.

### AI Gateway & Neon Function Authentication
- **D-03:** Require authenticated verified session (`getCurrentUser()`) in `POST /api/ai/ask`, enforce distributed rate limiting (`10 req / 15 min`), restrict models to an explicit allowlist defaulting to `openai/gpt-4o-mini`, cap `maxOutputTokens: 450`, derive `lens` strictly server-side (`getLens(user)`), and harden system/user delimiters against prompt injection. Update `AskArchiveAI.tsx` to render a clear sign-in prompt when unauthenticated (`isAuthenticated`).
- **D-04:** In `src/functions/archive.ts`, require `algorithms: ["EdDSA"]`, `audience: origin` (plus valid `issuer`), and `payload.email_verified === true` before linking email in `/me/activity` (matching by `neon_auth_id` first and email only when `neon_auth_id IS NULL && email_verified === true`); require JWT auth, prompt cap (<=500 chars), model allowlist, `maxOutputTokens: 450`, and restricted CORS origin in `POST /ai/briefing` instead of `origin: "*"`.

### Avatar Storage, CSRF & Server Action Integrity
- **D-05:** Proxy private avatar bytes through `GET /api/avatars/[username]` using `files-sdk` `download()` with `X-Content-Type-Options: nosniff` and `Cache-Control: public, max-age=300, stale-while-revalidate=3600`, removing `?format=json` internal S3 key/user-ID disclosure and removing per-request `getSignedStorageUrl()` calls from `getCurrentUser()`.
- **D-06:** Enforce magic-byte validation (`isValidImageSignature` for PNG/JPEG/WebP/GIF), same-origin CSRF checks (`isSameOriginRequest` hardened against absent `Origin` on cross-site requests and untrusted `x-forwarded-host`), atomic DB update + orphan cleanup on S3 upload/delete failure, and `avatars/user-${userId}-` key prefix verification in `deleteStorageObject`.
- **D-07:** Add `zod` schemas on every exported Server Action (`votePanelAction`, `watchlistAction`, `createPanelAction`, `deletePanelAction`, `followUserAction`, `updateProfileAction`), enforce authentication + `hasOpenAccess(lens)` inside `revealPanelAction`, switch `scryptSync` to async `scrypt`, defer `neonAuthId` attachment until email verification, fix `avatarGlyph` codepoint slicing (`Array.from`), fix `deletePanelAction` revalidation across `/panels` & `/title/[slug]`, add Postgres-backed rate limiting (`rate_limits` table), and gate demo password seeding behind `ENABLE_DEMO_SEED === "true"`.

### Status Endpoints, PII & Query Hygiene
- **D-08:** Lock down `/api/neon/status` (require bearer `STATUS_SECRET` or authenticated dev/admin check; never expose raw Postgres/S3 errors, table row counts, `NEON_BRANCH`, internal function URLs, or hardcoded billing org links publicly) and trim `/api/health` to `{ ok, database }`.
- **D-09:** Strip `email` and `neonAuthId` from `<Messenger>` client props (via `PublicSelfUser`), export `escapeLikePattern` across `/api/search`, `/api/titles`, and `/library`, qualify `users.id` cleanly in `src/app/library/page.tsx` per `.agents/rules/database-drizzle.md`, mark `src/app/sitemap.ts` `force-dynamic`, avoid DB writes during `generateMetadata` (`React.cache`), require `isAdult: false` + exact slug/title validation (`notFound()` fallback) in `anilist.ts`/`title/[slug]`, and remove `rejectUnauthorized: false` from `scripts/`.

</decisions>

<canonical_refs>
## Canonical References

- `.planning/codebase/CONCERNS.md` — Full severity-rated security findings and exact remediation file/line targets
- `.agents/rules/database-drizzle.md` — Explicit SQL qualification and no silent fallback rules
- `.agents/skills/neon-realtime/references/queries.md` — Realtime RLS-off and sealed-query security boundary requirements

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/lib/messages-server.ts` already includes `isSameOriginRequest` and `escapeLikePattern` (to be extracted/hardened into a shared `src/lib/security.ts` helper for reuse across uploads, AI, search, and messaging).
- `files-sdk` exposes `bucket.download(key)` returning `StoredFile` with `arrayBuffer()`, `stream()`, and `contentType`.

### Integration Points
- `src/db/schema.ts`: add `rateLimits` table for distributed multi-instance rate limiting.
- `next.config.ts`: currently empty `{}`; will house global security `headers()`.

</code_context>

<deferred>
## Deferred Ideas

- User DM mute/block list table (`user_blocks`) and pagination UI live in Phase 3 (`MSG-01`).
- Removal of legacy `sessions` table once unlinked scrypt accounts finish migrating.

</deferred>

---

*Phase: 01-security-hardening*
*Context gathered: 2026-12-01*
