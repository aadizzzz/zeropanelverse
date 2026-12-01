---
last_mapped_commit: f895789d7cb9933099556245086d4a11dd162d9e
last_mapped_at: 2026-12-01
---
<!-- refreshed: 2026-12-01 -->
# Codebase Concerns

**Analysis Date:** 2026-12-01

> **Audit Scope:** Exhaustive security-first audit and reliability/UX review across `src/`, `next.config.ts`, `neon.ts`, and `scripts/`. No environment secret values from `.env.local` or `.neon` were read or quoted.

## Severity Summary

| Severity | Count | Key Risk Areas |
|----------|-------|----------------|
| Critical | 4 | Unauthenticated AI Gateway billing/model abuse (`POST /api/ai/ask`, `POST /ai/briefing`), Stored XSS via unescaped JSON-LD (`<script>` breakout), Unauthenticated infrastructure/error disclosure (`/api/neon/status`), Unverified JWT email-linking in Neon Function (`archive.ts`) |
| High | 10 | Missing HTTP security headers (`next.config.ts`), Client-MIME-only avatar upload without magic-byte/EXIF sanitization, Private-bucket bypass & key/userId leak (`/api/avatars/[username]`), Unauthenticated AniList DB write amplification on `GET`, Missing CSRF checks on upload/AI routes + permissive `isSameOriginRequest`, Unbounded server-action integer/vote tampering (`votePanelAction`), Publicly seeded demo password (`zeropanelverse`) in production seeding, No rate limiting on auth/OTP/AI/uploads, Realtime session-switch & 1s retry loop + RLS-off blast radius |
| Medium | 12 | User/email enumeration & internal `neon_auth` schema coupling in `signupAction`, Orphaned `sessions` table & `zpv_session` dead code, Unescaped `LIKE` wildcards in search routes, Drizzle ambiguous `"id"` bug & silent static fallbacks (`database-drizzle.md`), Open Floor spoiler leak in `revealPanelAction`, Thread/inbox 150/200-row hard caps dropping older conversations, `generateMetadata` race condition on `cacheAniListTitle`, Unscoped `avatarGlyph` UTF-16 `.slice(0,2)` corruption, Non-HTTPS TLS verification disabled (`rejectUnauthorized: false`) in `scripts/`, Responsive layout breakage (`1024px`, `768px`, `375px`), Missing font loading (`Archivo Black`), Raw OS emoji icons across UI |
| Low | 6 | Dead/broken cross-instance SSE bus (`/api/messages/stream`), Missing `force-dynamic` on `sitemap.ts`, Unnecessary PII (`email`, `neonAuthId`) serialized to client components, Hardcoded personal fallback profiles in search/library, Static-only `deletePanelAction` revalidation, Windows-only `curl.exe` shell execution in `scripts/download-posters.js` |

---

## Security Considerations

### 1. Authentication & Session Boundaries

**[CRITICAL] Unverified JWT Email Linking & Missing Audience Check in Neon Function:**
- **Severity:** Critical
- **Files:** `src/functions/archive.ts:41-56`, `src/functions/archive.ts:98-141`
- **Issue / Abuse Scenario:** `verifyNeonAuthJwt` (`src/functions/archive.ts:52-54`) verifies `issuer` against `NEON_AUTH_BASE_URL` only — it does **not** verify `audience` (`aud`), does **not** enforce `algorithms: ["EdDSA"]`, and `/me/activity` (`src/functions/archive.ts:112-131`) never checks `payload.email_verified === true`. Because lines 127-130 match `public.users` via `u.neon_auth_id = $1 OR ($2::text IS NOT NULL AND lower(u.email) = lower($2::text))`, any JWT containing an unverified `email` claim matching a victim's `public.users.email` accesses that victim's private `unread_messages` count, `watchlist_count`, `panels_count`, and recent panel headlines.
- **Current Mitigation:** Signature verification via `NEON_AUTH_JWKS_URL` and `issuer` check.
- **Recommended Fix:** Enforce `audience: origin` and `algorithms: ["EdDSA"]` in `jwtVerify`, require `payload.email_verified === true` before matching on `email`, and match exclusively on `neon_auth_id` once linked:
  ```ts
  const { payload } = await jwtVerify(token, getJwks(), {
    issuer: issuers,
    audience: origin,
    algorithms: ["EdDSA"],
  });
  const emailVerified = payload.email_verified === true;
  // Only match email if emailVerified === true and u.neon_auth_id IS NULL
  ```

**[HIGH] Hardcoded Demo Account Password Seeded in Production Environments:**
- **Severity:** High
- **Files:** `src/lib/db-init.ts:10-48`, `src/lib/db-init.ts:96-98`, `src/lib/db-init.ts:222-245`, `README.md:46-55`
- **Issue / Abuse Scenario:** `ensureSeeded()` executes automatically on public routes (`/`, `/library`, `/panels`, `/timeline`, `/title/[slug]`, `/api/health`) with **no `NODE_ENV` or feature-flag guard**, inserting `panelnewbie`, `midwatch_mira`, and `archivist_k` using `DEMO_PASSWORD = "zeropanelverse"` (`src/lib/db-init.ts:37`). In `loginAction` (`src/lib/actions.ts:389-416`), any unlinked scrypt account whose password matches triggers `signUp.email()` into Neon Auth; if an environment disables email verification or accepts `@zeropanelverse.dev` verification, anyone can authenticate as `archivist_k` (Elite) or `midwatch_mira` with the public password. Additionally, `src/lib/db-init.ts:240` marks `isAlreadySeeded = true` inside the `catch` block, permanently suppressing seeding after a single transient cold-start error.
- **Current Mitigation:** Neon Auth requires email OTP verification when enabled, and `@zeropanelverse.dev` emails are unreachable externally.
- **Recommended Fix:** Gate `demoUsers` insertion behind `process.env.ENABLE_DEMO_SEED === "true"` (never in production by default), remove hardcoded credentials from `src/lib/db-init.ts` (read from env or generate random disabled hashes `"!disabled!"`), and do not set `isAlreadySeeded = true` on transient DB failures.

**[HIGH] `loginAction` Mutates `neonAuthId` Before Email Verification & Synchronous `scryptSync` DoS:**
- **Severity:** High
- **Files:** `src/lib/actions.ts:388-416`, `src/lib/auth.ts:13-26`, `src/lib/auth.ts:122-129`
- **Issue / Abuse Scenario:** During legacy scrypt migration (`src/lib/actions.ts:400-413`), `loginAction` writes `neonAuthId: signUpRes.data.user.id` into `public.users` **before** checking `signUpRes.data.user.emailVerified !== true`. Meanwhile, `verifyPassword` (`src/lib/auth.ts:19-26`) invokes synchronous `scryptSync` on the Node.js event loop (`N=16384`), allowing repeated login attempts against unmigrated scrypt accounts to block the Node.js worker thread.
- **Current Mitigation:** `getCurrentUser()` (`src/lib/auth.ts:173`) refuses to load a session unless `neonUser.emailVerified === true`.
- **Recommended Fix:** Only bind `neonAuthId` after `emailVerified === true` (inside `verifyEmailOtpAction` or after verified `signIn`), replace `scryptSync` with async `crypto.scrypt` via `promisify`, and verify `account.passwordHash !== "neon-auth-managed"` before invoking `scrypt`.

**[MEDIUM] Account/Email Enumeration, OTP Spam & Internal Schema Coupling in `signupAction`:**
- **Severity:** Medium
- **Files:** `src/lib/actions.ts:111-162`, `src/lib/actions.ts:314-342`, `src/lib/actions.ts:212-312`
- **Issue / Abuse Scenario:**
  1. `signupAction` (`src/lib/actions.ts:116-123, 141-161`) returns distinct errors revealing whether a username exists, a verified email exists, or an unverified Neon Auth registration exists (via direct SQL against `neon_auth."user"` at line 143).
  2. When `USER_ALREADY_EXISTS` occurs for an unverified user, `signupAction` immediately triggers `sendVerificationOtp` (`lines 151-153`), and `resendVerificationOtpAction` (`lines 314-342`) accepts any email with no auth, CAPTCHA, or rate limit — enabling automated inbox flooding.
  3. `verifyEmailOtpAction` (`lines 216-220, 266-304`) reads `username`, `displayName`, and `experienceLevel` from client-submitted hidden form fields (`src/components/AuthPanel.tsx:96-98`) without re-checking `displayName.length >= 2`, and `onConflictDoUpdate` on `users.email` (`lines 294-303`) only handles `email` conflicts (a concurrent `username` race crashes with Postgres `23505`).
- **Current Mitigation:** `verifyEmailOtpAction` validates the 6-digit email OTP with Neon Auth before creating/updating `public.users`.
- **Recommended Fix:** Return generic enumeration-safe messages, rate-limit OTP send/verify actions per email + IP, store pending signup profile server-side (encrypted cookie or DB pending table) rather than trusting client hidden inputs, and handle both `username` and `email` conflict targets atomically.

**[MEDIUM] Race Condition in Auto-Provisioning (`resolveOrProvisionSessionUser`) & Fail-Open Proxy Middleware:**
- **Severity:** Medium
- **Files:** `src/lib/auth.ts:75-166`, `src/proxy.ts:6-41`, `src/app/api/auth/[...path]/route.ts:10-23`
- **Issue / Abuse Scenario:**
  1. Direct Better Auth sign-ups through `/api/auth/[...path]` bypass `signupAction` and rely on `resolveOrProvisionSessionUser` (`src/lib/auth.ts:94-166`). `buildUniqueUsername` (`lines 75-92`) checks availability then inserts with `onConflictDoNothing()` (`line 146`), which silently swallows a concurrent `username` conflict; the fallback query (`lines 152-159`) then queries by `neonAuthId`/`email`, returns `undefined`, and causes `getCurrentUser()` to return `null` indefinitely.
  2. `src/proxy.ts:7-9` fails open (`NextResponse.next()`) if `NEON_AUTH_*` env vars are absent, and `publicRoutes` (`lines 14-30`) exempts `/messages` and `/api/*`, while the `matcher` (`line 39`) exempts any URL ending in `.svg`, `.png`, `.jpg`, etc. (so `/api/avatars/user.png` skips middleware entirely).
- **Current Mitigation:** Individual `/api/messages/*` and `/api/uploads/avatar` handlers call `getCurrentUser()`.
- **Recommended Fix:** Retry username generation with UUID suffix on `23505` username conflict inside `resolveOrProvisionSessionUser`, restrict `proxy.ts` matcher so `/api/*` is never bypassed by filename suffixes, and keep `/messages` out of `publicRoutes` or verify cookie integrity consistently.

**[LOW] Dead `zpv_session` / `sessions` Table Split Infrastructure:**
- **Severity:** Low
- **Files:** `src/lib/auth.ts:10-11`, `src/lib/auth.ts:28-56`, `src/db/schema.ts:86-93`
- **Issue / Abuse Scenario:** `createSession` (`src/lib/auth.ts:28-40`) and `SESSION_COOKIE = "zpv_session"` are unused by `getCurrentUser()` (`lines 168-184`), while `destroySession()` (`lines 50-55`) still executes a delete query against `public.sessions` on every logout. Unused session tables and token-minting helpers widen future maintenance/regression risk.
- **Current Mitigation:** `getCurrentUser()` only honors Neon Auth sessions.
- **Recommended Fix:** Remove `createSession`, `SESSION_COOKIE`, legacy `zpv_session` cleanup, and deprecate/drop `public.sessions` via migration once legacy password migration completes.

---

### 2. Access Control, IDOR & Privilege / Authorization Checks

**[HIGH] Server Action Integer & Vote Score Tampering (`votePanelAction`, `watchlistAction`, `createPanelAction`, `followUserAction`):**
- **Severity:** High
- **Files:** `src/lib/actions.ts:488-515`, `src/lib/actions.ts:546-551`, `src/lib/actions.ts:566-592`, `src/lib/actions.ts:596-623`, `src/lib/actions.ts:650-682`
- **Issue / Abuse Scenario:** Next.js Server Actions accept arbitrary JSON payloads over POST regardless of TypeScript signatures.
  - `votePanelAction(panelId, value)` (`src/lib/actions.ts:566-592`) never checks `value === 1 || value === -1` or `Number.isInteger(panelId)` at runtime. A caller invoking the action directly can submit `value: 999999`, inflating `sum(panel_votes.value)` (`src/app/title/[slug]/page.tsx:185`) to arbitrary positive or negative scores.
  - `watchlistAction(titleId, status)` (`lines 596-623`) never validates `status` against `["planned", "watching", "finished", "remove"]` or checks that `titleId` exists as an integer.
  - `createPanelAction`, `deletePanelAction`, and `followUserAction` accept floats/NaN/non-existent IDs (only `createPanelAction` checks `Number.isFinite(titleId) && titleId > 0`, which still passes `1.5` to Postgres integer column, causing unhandled 500 errors).
- **Current Mitigation:** TypeScript compile-time types (`value: 1 | -1`) and client `<select>` options.
- **Recommended Fix:** Add strict `zod` schemas at the top of every exported Server Action:
  ```ts
  const voteSchema = z.object({
    panelId: z.number().int().positive(),
    value: z.union([z.literal(1), z.literal(-1)]),
  });
  ```
  Verify target foreign keys exist before inserting/updating and return clean `{ ok: false, error }` responses.

**[MEDIUM] `revealPanelAction` Bypasses Open Floor / Lens Server-Side Withholding:**
- **Severity:** Medium
- **Files:** `src/lib/actions.ts:554-564`, `src/app/title/[slug]/page.tsx:342-343`, `src/app/panels/page.tsx:84-85`
- **Issue / Abuse Scenario:** Both `title/[slug]/page.tsx` and `panels/page.tsx` state *"Beginners with spoilers hidden never receive Open Floor content at all"*, omitting Open Floor panels from initial SSR payloads. However, `revealPanelAction(panelId)` (`src/lib/actions.ts:554-564`) has **zero authentication** and **zero check** on `panels.room` or the caller's lens, allowing any unauthenticated script to enumerate sequential `panelId` integers (`1, 2, 3...`) and dump all Open Floor and heavy-spoiler entries.
- **Current Mitigation:** Client `SpoilerVeil` (`src/components/SpoilerVeil.tsx:58-63`) only displays the button for veiled entries in rooms the user already can access.
- **Recommended Fix:** In `revealPanelAction`, fetch `room` and `spoilerGrade` alongside `headline`/`body`, check `getCurrentUser()` + `getLens(user)`, and refuse (`{ ok: false }`) if `row.room === "open" && !hasOpenAccess(lens)`.

**[MEDIUM] Missing `revalidatePath` Coverage in `deletePanelAction`:**
- **Severity:** Medium
- **Files:** `src/lib/actions.ts:546-551`
- **Issue / Abuse Scenario:** `deletePanelAction` deletes a user's panel (properly scoped by `eq(panels.userId, user.id)`), but only calls `revalidatePath("/profile")`, leaving `/panels` and `/title/[slug]` serving stale deleted entries or cached counts until refreshed/re-rendered.
- **Current Mitigation:** `PanelThread.tsx:395` calls `router.refresh()` for the current client.
- **Recommended Fix:** Return the deleted panel's `titleId` / slug via `.returning()` and call `revalidatePath("/panels")`, `revalidatePath(\`/title/\${slug}\`)`, and `revalidatePath("/profile")`.

---

### 3. Avatar / File Upload & Storage Security

**[HIGH] Client-Supplied MIME Type Trusted Without Magic-Byte Verification or EXIF Stripping:**
- **Severity:** High
- **Files:** `src/app/api/uploads/avatar/route.ts:37-52`, `src/lib/storage.ts:8-13`, `src/lib/storage.ts:39-64`
- **Issue / Abuse Scenario:** `POST /api/uploads/avatar` checks only `file.type` (`isAllowedAvatarMime(file.type)` at `src/app/api/uploads/avatar/route.ts:37`), which comes directly from the user-controlled multipart header. An attacker can upload polyglot HTML/SVG/JS or corrupt payloads with `Content-Type: image/png` up to 2 MB. Furthermore, valid JPEG/PNG/WebP images are stored raw without stripping EXIF/GPS/camera metadata or validating decoded pixel dimensions (permitting decompression-bomb images), leaking uploader geolocation/device PII to anyone fetching the avatar.
- **Current Mitigation:** `ALLOWED_MIME_EXT` excludes `image/svg+xml` and caps raw file size at `2 * 1024 * 1024` bytes (`src/lib/storage.ts:6-13`).
- **Recommended Fix:** Inspect file magic bytes (`file-type` or header signature checks for PNG/JPEG/WebP/GIF) AND re-encode uploads server-side through `sharp` (enforcing max dimensions e.g. `1024x1024`, stripping all EXIF/XMP metadata, and normalizing output format/MIME), and set `ContentDisposition: "inline"` plus `X-Content-Type-Options: nosniff`.

**[HIGH] Private Storage Bucket Bypass, Presigned URL Redirect & Internal Key / User ID Disclosure:**
- **Severity:** High
- **Files:** `neon.ts:14-17`, `src/app/api/avatars/[username]/route.ts:7-45`, `src/lib/messages-server.ts:140`
- **Issue / Abuse Scenario:** `neon.ts:16` configures the `uploads` bucket as `{ access: "private" }`, yet `GET /api/avatars/[username]` (`src/app/api/avatars/[username]/route.ts`) has **no authentication** and:
  1. When called with `?format=json` (`lines 34-42`), returns the raw S3 object key (`key: "avatars/user-<id>-<timestamp>-<rand>.ext"`) and a 1-hour presigned S3 URL (`url`), leaking internal database sequential `users.id`, exact upload timestamp, and storage host (`AWS_ENDPOINT_URL_S3`).
  2. By default (`line 44`), issues a `302` redirect to the 1-hour presigned S3 URL with no `Cache-Control: private, no-store` header, exposing presigned credentials in browser history/Referrer logs/caches and breaking `<img src>` tabs open longer than 1 hour (`src/lib/auth.ts:164`, `src/components/ProfileEditor.tsx:20`).
- **Current Mitigation:** Keys are scoped under `avatars/user-${userId}-...` and presigned URLs expire in 3600s.
- **Recommended Fix:** Remove `?format=json` internal key disclosure (or require auth + self-ownership), stream sanitized avatar bytes through a Next.js proxy/CDN route with `Cache-Control: public, max-age=86400` and `X-Content-Type-Options: nosniff` (instead of redirecting to raw presigned S3 URLs), or place avatars in a dedicated `public_read` bucket fronted by a CDN without user IDs in object keys (use opaque UUIDs).

**[MEDIUM] Missing CSRF Origin Check & Orphaned S3 Object Race Conditions on Avatar Upload/Delete:**
- **Severity:** Medium
- **Files:** `src/app/api/uploads/avatar/route.ts:15-110`, `src/lib/storage.ts:79-87`
- **Issue / Abuse Scenario:**
  1. Neither `POST /api/uploads/avatar` nor `DELETE /api/uploads/avatar` calls `isSameOriginRequest(request)` (unlike `/api/messages`).
  2. `POST` uploads to S3 (`line 52`) before updating Postgres (`lines 54-57`); if the DB write fails or two uploads race concurrently, previous S3 objects are permanently orphaned (`lines 59-61`).
  3. `deleteStorageObject` (`src/lib/storage.ts:80`) only checks `key.startsWith("avatars/")` rather than enforcing `key.startsWith(\`avatars/user-\${userId}-\`)`.
- **Current Mitigation:** `getCurrentUser()` requires authenticated session cookies (`SameSite=Lax` via Neon Auth).
- **Recommended Fix:** Enforce strict origin validation on `POST`/`DELETE /api/uploads/avatar`, capture the atomic old key via `UPDATE users SET avatar_key = $new WHERE id = $id` (or read-then-CAS) and delete `previousKey` verifying `avatars/user-${user.id}-` prefix, and clean up the newly uploaded object in `catch` if DB persistence fails.

---

### 4. AI Gateway & External Fetch SSRF / Prompt / Abuse / Cost Exposure

**[CRITICAL] Completely Unauthenticated AI Gateway Endpoints & Arbitrary Model Selection:**
- **Severity:** Critical
- **Files:** `src/app/api/ai/ask/route.ts:9-122`, `src/app/api/ai/models/route.ts:4-9`, `src/lib/ai-gateway.ts:167-240`, `src/functions/archive.ts:192-244`
- **Issue / Abuse Scenario:**
  1. `POST /api/ai/ask` (`src/app/api/ai/ask/route.ts:9`) has **zero authentication**, **zero CSRF/origin checks**, and **zero rate limiting**. Any unauthenticated internet caller can exhaust Neon AI Gateway prepaid credits or trigger runaway billing.
  2. Both `POST /api/ai/ask` (`src/app/api/ai/ask/route.ts:111`, `src/lib/ai-gateway.ts:178-182`) and `POST /ai/briefing` (`src/functions/archive.ts:222-228`) accept **any arbitrary `body.model` string** directly from the client rather than restricting to a cheap server-side allowlist (e.g. `openai/gpt-4o-mini`).
  3. `POST /ai/briefing` (`src/functions/archive.ts:192-244`) is also **unauthenticated**, sets `Access-Control-Allow-Origin: *` (`line 63`), has **no question length limit** (`line 200` accepts multi-megabyte prompts), and has **no `maxOutputTokens` limit** (`generateText` in both `src/lib/ai-gateway.ts:181` and `src/functions/archive.ts:224`).
- **Current Mitigation:** `ask/route.ts` caps `question.length` at 500 chars and includes a `"keep your answer under 220 words"` system instruction.
- **Recommended Fix:** Require an authenticated session (`getCurrentUser()` in `/api/ai/ask` and `verifyNeonAuthJwt` in `/ai/briefing`), enforce strict per-user/IP rate limits (e.g., 10 requests/hour backed by Postgres/Redis), restrict `model` to a fixed server-side allowlist, enforce `maxOutputTokens: 400` in `generateText()`, cap `question` length (<= 500 chars) in `archive.ts`, and replace `origin: "*"` CORS in `archive.ts` with the app origin allowlist.

**[HIGH] Direct & Stored Prompt Injection + Client-Controlled Spoiler Lens Bypass in AI Endpoints:**
- **Severity:** High
- **Files:** `src/app/api/ai/ask/route.ts:31`, `src/app/api/ai/ask/route.ts:69-112`, `src/lib/ai-gateway.ts:181-190`, `src/functions/archive.ts:224-228`
- **Issue / Abuse Scenario:**
  1. `src/app/api/ai/ask/route.ts:31` takes `body.level` directly from the client payload instead of the server-side user/cookie lens (`getLens`).
  2. `src/app/api/ai/ask/route.ts:99` feeds user-authored `panels.headline` (including non-spoiler-free headlines when `level !== "beginner"`) and untrusted `question` (`src/lib/ai-gateway.ts:189`) directly into the LLM prompt without delimiter hardening, enabling prompt injection to override `"STRICT ZERO-SPOILER MODE"` or leak system context.
  3. `src/functions/archive.ts:226` interpolates unsanitized `body.level` directly into the `system` prompt (`Assistant (${body.level || "beginner"} lens)`) with no spoiler guardrails or validation.
- **Current Mitigation:** `normalizeLens(body.level, undefined)` in `ask/route.ts`.
- **Recommended Fix:** Derive `level` server-side via `getLens(user)` in `/api/ai/ask` and `normalizeLens` in `/ai/briefing`, sanitize/delimit untrusted user text (`panels.headline`, `question`), never pass Open Floor / spoiled panel headlines to the LLM in spoiler-safe modes, and add a strict output/instruction boundary.

**[HIGH] Unauthenticated DB Write Amplification & External API Abuse via AniList Ingestion on `GET`:**
- **Severity:** High
- **Files:** `src/lib/anilist.ts:200-393`, `src/app/api/search/route.ts:61-97`, `src/app/library/page.tsx:213-238`, `src/app/title/[slug]/page.tsx:50-59`, `src/app/title/[slug]/page.tsx:224-265`
- **Issue / Abuse Scenario:**
  1. Unauthenticated `GET` requests to `/api/search?q=...`, `/library?q=...`, and `/title/[slug]` (including `generateMetadata`) trigger outbound GraphQL calls to `https://graphql.anilist.co` and **permanently `INSERT` results into `titles` and `title_nodes`** via `cacheAniListTitle` (`src/lib/anilist.ts:338-393`). Bots or crawlers hitting arbitrary queries or paths amplify DB storage growth, pollute `/sitemap.xml` and `/library`, and exhaust AniList's 90 req/min IP rate limit (causing 429 outages across all users).
  2. `queryAniList` (`src/lib/anilist.ts:253, 300`) omits `isAdult: false`, allowing adult/NSFW AniList entries to be ingested into `public.titles` on any search query.
  3. `/title/[slug]` (`src/app/title/[slug]/page.tsx:53, 226`) strips trailing digits and runs a fuzzy `perPage: 1` AniList search (`fetchAniListByQuery`), caching and rendering an unrelated title when visiting non-existent slugs instead of returning `404`.
  4. `posterUrl` from AniList (`media.coverImage?.extraLarge`) is persisted and rendered directly in `<img src>` (`src/components/PosterArt.tsx:74`, `src/components/QuickSearchModal.tsx:373`) without HTTPS/host validation (`s4.anilist.co`).
- **Current Mitigation:** 7-second `AbortController` timeout on `queryAniList` (`src/lib/anilist.ts:202`).
- **Recommended Fix:** Move AniList ingestion out of `GET` renders/metadata into a rate-limited, authenticated/background import endpoint (or cache results in a TTL table only after strict query normalization + `isAdult: false`), validate exact `slug === cached.slug` on `/title/[slug]` before rendering, and allowlist `https://s4.anilist.co/` for remote `posterUrl` values.

---

### 5. Direct Messages & Realtime Security and Reliability

**[HIGH] Neon Realtime Requires Disabling Postgres RLS — High Blast Radius Without Strict Query-Builder Isolation:**
- **Severity:** High
- **Files:** `src/lib/realtime.ts:40-62`, `src/lib/realtime-queries.ts:39-108`, `src/app/api/messages/live/route.ts:17-110`, `src/db/schema.ts:244-272`
- **Issue / Abuse Scenario:** Neon Realtime rejects tables with Postgres Row-Level Security enabled (`upstream_rejected` — documented in `.agents/skills/neon-realtime/references/queries.md:166`). Consequently, `direct_messages`, `panels`, and `users` run with RLS off. Security relies 100% on keeping `NEON_REALTIME_SECRET` confidential and ensuring every sealed query filters strictly by authenticated `user.id`. Any future endpoint exposing Neon Data API or leaking a sealed token (`initialSealedInbox` / `initialSealedThread` serialized into SSR RSC props at `src/app/messages/page.tsx:156-157`) acts as a 60-second bearer token to read those rows. Furthermore, `src/lib/realtime.ts:49` enables `debugMode: process.env.NODE_ENV !== "production"`, which exposes full SQL error messages and `sqlState` over WebSockets in any non-production deployment (e.g., staging/preview where `NODE_ENV` is not `"production"`).
- **Current Mitigation:** `POST /api/messages/live` authenticates via `getCurrentUser()`, enforces `isSameOriginRequest`, binds `user.id` from session, and sets `Cache-Control: no-store`.
- **Recommended Fix:** Keep `NEON_REALTIME_SECRET` strictly server-side, ensure Neon Data API is disabled (never grant `authenticated`/`anon` Postgres roles direct `SELECT` on `direct_messages`), set `debugMode: process.env.NODE_ENV === "development"` (explicit opt-in for local dev only), and avoid embedding sealed capability tokens in SSR HTML when client sealing suffices—or ensure `Cache-Control: private, no-store` on `/messages` SSR responses.

**[HIGH] Missing User-Session Mismatch Guard & Infinite 1-Second Renewal Loop on Sign-Out in `Messenger`:**
- **Severity:** High
- **Files:** `src/components/Messenger.tsx:523-575`, `src/components/Messenger.tsx:765-803`, `src/components/MessengerParts.tsx:31-102`
- **Issue / Abuse Scenario:**
  1. When a user signs out in another tab or their session expires, `fetchSealedLiveQuery` (`src/components/Messenger.tsx:523-543`) throws on `401`. Because `useLiveQuery` retries failed `refreshQuery` calls every 1 second indefinitely (`RETRY_MS = 1000`), an idle tab with an expired session hammers `/api/messages/live` once per second forever.
  2. If User A has `/messages` open in Tab 1, signs out in Tab 2, and signs in as User B in Tab 2, Tab 1 retains `currentUser.id = A` in React props while cookies now belong to User B. Sending a message or renewing a query from Tab 1 dispatches writes under User B's session inside User A's chat UI, or silently drops User B's incoming rows because `handleLiveThreadRows` (`src/components/Messenger.tsx:626-627`) filters against stale `currentUser.id`!
- **Current Mitigation:** None (`Messenger.tsx` never checks `401` status or verifies the active session user matches `currentUser.id`).
- **Recommended Fix:** Return the active `userId` alongside `sealedQuery` from `/api/messages/live` (and `senderId` from `POST /api/messages`), detect `401` / user mismatch in `fetchSealedLiveQuery` and trigger `window.location.assign("/login")` (full page reload to clear `RealtimeProvider` client state per Neon Realtime guidance), and halt `refreshQuery` retries when signed out.

**[MEDIUM] Unsolicited DM Spam, Broad Directory Enumeration (`allUsers`) & Process-Local Rate Limiting:**
- **Severity:** Medium
- **Files:** `src/lib/messages-server.ts:52-90`, `src/lib/messages-server.ts:344-349`, `src/lib/messages-server.ts:466-568`
- **Issue / Abuse Scenario:**
  1. `loadInboxSnapshot` (`src/lib/messages-server.ts:344-349`) sends up to 60 arbitrary users to every logged-in user opening `/messages`, and `GET /api/messages?search=...` searches all registered users (`username`, `displayName`, `bio`).
  2. `createDirectMessage` (`lines 466-568`) allows any authenticated user to message any other user with no block list, mute, follow-only privacy option, or abuse reporting.
  3. `allowMessageSend` (`lines 56-90`) stores rate buckets (`25` messages / `10` seconds) in `globalThis.__dmRateBuckets` (process-local memory), which does not share state across serverless Vercel instances and allows 150 msgs/min even on a single instance.
- **Current Mitigation:** Per-process burst limit (`25 / 10s`), self-DM prevention (`recipient.id === senderId`), and `2000` char cap.
- **Recommended Fix:** Replace in-memory `__dmRateBuckets` with a distributed rate limiter (Upstash Redis or Postgres sliding-window counter) capped tighter (e.g., 10 msgs / 30s), add user `blocks` / DM privacy settings (`everyone | followers | none`), and restrict `suggestedUsers` in `loadInboxSnapshot` to followed users or recent thread partners.

---

### 6. Input Validation, SQL/LIKE, XSS, Headers, CSRF, Rate Limiting & Disclosure

**[CRITICAL] Stored XSS via Unescaped JSON-LD in `<script type="application/ld+json">` (`dangerouslySetInnerHTML`):**
- **Severity:** Critical
- **Files:** `src/app/u/[username]/page.tsx:243-259`, `src/app/title/[slug]/page.tsx:412-434`, `src/lib/seo.ts:111-202`, `src/lib/actions.ts:453-468`, `src/app/layout.tsx:98-101`
- **Issue / Abuse Scenario:** Nine pages pass `JSON.stringify(...)` directly into `dangerouslySetInnerHTML={{ __html: ... }}` inside `<script type="application/ld+json">`. `JSON.stringify` does **not** escape `<`, `>`, or `/`. In `src/app/u/[username]/page.tsx:254`, `generateProfileSchema` (`src/lib/seo.ts:182-202`) embeds user-controlled `displayName` and `bio` verbatim (`updateProfileAction` at `src/lib/actions.ts:453-468` permits arbitrary characters). Any user saving `</script><script>...` inside their `bio` or `displayName` breaks out of the JSON-LD `<script>` tag and executes arbitrary JavaScript in the browser of every visitor viewing `/u/[username]` (Stored XSS). Similarly, `titleSchema` (`src/app/title/[slug]/page.tsx:429`) embeds `name`, `altName`, and `studio` from AniList without HTML-escaping `</script>`.
- **Current Mitigation:** `cleanText` in `src/lib/anilist.ts:63` strips tags from AniList `description` only (not `name`/`studio`, and not user profiles).
- **Recommended Fix:** Create a `safeJsonLd(data: unknown): string` helper in `src/lib/seo.ts`:
  ```ts
  export function safeJsonLd(data: unknown): string {
    return JSON.stringify(data)
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e")
      .replace(/&/g, "\\u0026")
      .replace(/\u2028/g, "\\u2028")
      .replace(/\u2029/g, "\\u2029");
  }
  ```
  Use `safeJsonLd(...)` in all 9 JSON-LD `<script>` tags across `layout.tsx`, `u/[username]/page.tsx`, `title/[slug]/page.tsx`, `library/page.tsx`, `panels/page.tsx`, `streaming/page.tsx`, and `timeline/page.tsx`.

**[CRITICAL] Unauthenticated Infrastructure, Internal URLs, Billing & Error Disclosure (`/api/neon/status`, `/api/health`, `archive.ts`):**
- **Severity:** Critical
- **Files:** `src/app/api/neon/status/route.ts:11-99`, `src/app/api/health/route.ts:7-35`, `src/lib/neon-functions.ts:21-73`, `src/lib/ai-gateway.ts:225-237`, `src/lib/storage.ts:89-124`, `src/functions/archive.ts:69-96`
- **Issue / Abuse Scenario:** `GET /api/neon/status` is publicly accessible without authentication and exposes:
  - Internal Neon branch name (`NEON_BRANCH`), exact Postgres table counts (`titles`, `panels`, `users`, `direct_messages`), and raw Postgres/S3 error messages (`err.message`).
  - Live `NEON_REALTIME_URL` WebSocket endpoint, Neon Function deployment URLs (`helloFn.url`, `archiveFn.url`), and function response bodies.
  - Hardcoded internal Neon organization billing URL (`https://console.neon.tech/app/org-sweet-scene-15930457/billing` at `src/lib/ai-gateway.ts:236`) and model availability errors (also returned unauthenticated by `/api/ai/ask` and `/api/ai/models`).
  - Additionally, every hit to `/api/neon/status` triggers `realtime.seal()` (`line 47`), S3 `bucket.list()` (`src/lib/storage.ts:107`), `fetchGatewayCatalog()`, and two Neon Function probes (`lines 68-69`) — an amplification/reconnaissance endpoint.
- **Current Mitigation:** None.
- **Recommended Fix:** Restrict `/api/neon/status` behind admin/cron bearer authentication (`Authorization: Bearer ${STATUS_SECRET}`) or disable it in production (`404` when `NODE_ENV === "production"`), strip `NEON_BRANCH` / internal URLs / `err.message` / hardcoded org billing URLs from public responses (`/api/health`, `/api/ai/*`, `/api/neon/status`, `archive.ts`), and return a minimal `{ ok: true }` from `/api/health`.

**[HIGH] Missing HTTP Security Headers (`next.config.ts` Empty):**
- **Severity:** High
- **Files:** `next.config.ts:1-5`
- **Issue / Abuse Scenario:** `next.config.ts` exports `{}` with zero HTTP security headers. All pages (`/login`, `/signup`, `/profile`, `/messages`) lack `X-Frame-Options` / CSP `frame-ancestors` (clickjacking risk), `Content-Security-Policy` (magnifying XSS impact), `X-Content-Type-Options: nosniff`, `Referrer-Policy` (risk of leaking query parameters like `/messages?with=user` or presigned avatar URLs to third-party origins), `Strict-Transport-Security`, and `Permissions-Policy`.
- **Current Mitigation:** None.
- **Recommended Fix:** Add an `async headers()` block in `next.config.ts` applying `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and a tight `Content-Security-Policy` (`frame-ancestors 'none'; object-src 'none'; base-uri 'self'; ...`).

**[HIGH] Permissive CSRF Origin Helper (`isSameOriginRequest`) & Missing CSRF Protection on Upload/AI Routes:**
- **Severity:** High
- **Files:** `src/lib/messages-server.ts:95-120`, `src/app/api/uploads/avatar/route.ts:15-110`, `src/app/api/ai/ask/route.ts:9`, `src/functions/archive.ts:60-67`
- **Issue / Abuse Scenario:**
  1. `isSameOriginRequest` (`src/lib/messages-server.ts:102, 113`) returns `true` whenever `Origin` is absent (`if (!origin) return true`) or `host` is missing, and reads untrusted `x-forwarded-host` before `host`.
  2. `POST`/`DELETE /api/uploads/avatar` and `POST /api/ai/ask` never call any CSRF/origin check at all.
  3. `src/functions/archive.ts:63` sets `cors({ origin: "*" })` across all routes including `POST /ai/briefing`.
- **Current Mitigation:** Neon Auth session cookies default to `SameSite=Lax` (mitigates simple cross-origin fetch/form CSRF in modern browsers, but leaves same-site subdomains and CORS/non-cookie routes exposed).
- **Recommended Fix:** Require valid `Origin` matching an explicit server-configured `ALLOWED_ORIGINS` / `SITE_URL` allowlist (falling back to `Referer` origin only when `Origin` is omitted on same-origin requests, never trusting unvalidated `x-forwarded-host`), enforce it across all mutating API routes (`POST`/`PATCH`/`DELETE`), and replace `origin: "*"` in `src/functions/archive.ts`.

**[HIGH] Complete Absence of Rate Limiting on Auth, OTP, AI, Search & Mutations:**
- **Severity:** High
- **Files:** `src/lib/actions.ts:96-439`, `src/lib/actions.ts:484-682`, `src/app/api/ai/ask/route.ts:9`, `src/app/api/uploads/avatar/route.ts:15`, `src/app/api/search/route.ts:10`, `src/functions/archive.ts:192`
- **Issue / Abuse Scenario:** Outside `createDirectMessage`'s process-local bucket, **zero endpoints or Server Actions are rate-limited**. Attackers can brute-force 6-digit email OTPs in `verifyEmailOtpAction` (`1,000,000` keyspace), spam victim emails via `resendVerificationOtpAction`, stuff credentials on `loginAction`, burn AI credits on `/api/ai/ask` and `/ai/briefing`, churn S3 storage on `/api/uploads/avatar`, and flood `stream_waitlist`, `panels`, and AniList search endpoints.
- **Current Mitigation:** Neon Auth upstream may enforce some platform limits on Managed Auth endpoints, but app routes and Server Actions apply none.
- **Recommended Fix:** Implement a shared distributed rate limiter (Redis/Upstash or Postgres token-bucket) keyed by client IP + `user.id` / normalized `email` on `loginAction`, `signupAction`, `verifyEmailOtpAction`, `resendVerificationOtpAction`, `/api/ai/ask`, `/ai/briefing`, `/api/uploads/avatar`, `/api/search`, and `joinWaitlistAction`.

**[MEDIUM] Unescaped `LIKE`/`ILIKE` Wildcards in Search Queries (`%`, `_`, `\`):**
- **Severity:** Medium
- **Files:** `src/app/api/search/route.ts:28-36`, `src/app/api/search/route.ts:126-131`, `src/app/api/titles/route.ts:20-26`, `src/app/library/page.tsx:76-84`, `src/app/library/page.tsx:119-124`
- **Issue / Abuse Scenario:** Unlike `searchMessagePartners` (`src/lib/messages-server.ts:122-124`), `/api/search`, `/api/titles`, and `/library` interpolate raw user input `q` directly into `%${q}%` for `ilike()` and `::text ilike` queries across `synopsis`, `genres::text`, `themes::text`, and `bio`. Queries packed with `%` and `_` force expensive wildcard backtracking and full-table sequential scans (`jsonb::text ilike` cannot use standard B-tree indexes).
- **Current Mitigation:** Drizzle parameterizes the string value (preventing SQL injection, but not wildcard DoS).
- **Recommended Fix:** Export and reuse `escapeLikePattern` (with `ESCAPE '\'`) across all search handlers, enforce a max query length (<= 64 chars) and minimum query length (`>= 2` chars for `synopsis`/`bio` `ILIKE`), and add `pg_trgm` GIN indexes on searchable text columns.

**[MEDIUM] Disabled TLS Certificate Verification (`rejectUnauthorized: false`) & Direct `.env.local` Reads in Scripts:**
- **Severity:** Medium
- **Files:** `scripts/check-counts.mjs:5-11`, `scripts/seed-vast-catalog.mjs:4-14`, `scripts/verify-all.mjs:4-10`, `scripts/sync-db.mjs:6-21`
- **Issue / Abuse Scenario:** `scripts/check-counts.mjs`, `scripts/seed-vast-catalog.mjs`, and `scripts/verify-all.mjs` manually regex-parse `.env.local` and configure `pg.Pool` with `ssl: { rejectUnauthorized: false }`, disabling TLS certificate validation and exposing database credentials/traffic to active MITM interception (contradicting `sslmode=verify-full` used in `src/db/index.ts:18` and `drizzle.config.ts:17`).
- **Current Mitigation:** None in those three scripts (`scripts/sync-db.mjs:20` properly upgrades to `sslmode=verify-full`).
- **Recommended Fix:** Use `dotenv` + `normalizeNeonDatabaseUrl` (`sslmode=verify-full`) without `rejectUnauthorized: false` in all scripts, or run them via `neon-env run -- node ...`.

**[LOW] Unnecessary PII (`email`, `neonAuthId`) Serialized to Client Components & Deployment Hints in Error Views:**
- **Severity:** Low
- **Files:** `src/lib/auth.ts:58-73`, `src/app/messages/page.tsx:152`, `src/app/profile/page.tsx:258`, `src/app/error.tsx:15,41-51`, `src/app/global-error.tsx:19-20`, `src/app/page.tsx:130-134`
- **Issue / Abuse Scenario:**
  1. `SessionUser` includes `email` and `neonAuthId`, and `MessagesPage` / `ProfilePage` pass the full `user` object into Client Components (`<Messenger currentUser={user} />`, `<ProfileEditor user={user} />`), embedding `email` and `neonAuthId` in the client-hydrated RSC payload even where only `id`, `username`, `displayName`, and `avatarUrl` are needed.
  2. `src/app/error.tsx:46-49`, `src/app/global-error.tsx:19-20`, and `src/app/page.tsx:132` display infrastructure/deployment instructions (`DATABASE_URL`, `Vercel Environment Variables`) to end users when DB connectivity fails, and `error.tsx:15` logs full Server Component error objects in browser DevTools.
- **Current Mitigation:** `email` is only passed for the authenticated user's own session.
- **Recommended Fix:** Pass a minimal `PublicSelfUser` DTO (excluding `email` and `neonAuthId`) to `<Messenger>` and `<ProfileEditor>`, and replace deployment-specific `DATABASE_URL` / Vercel hints with generic user-facing error states in production.

---

## Tech Debt

**Violations of Drizzle Query & Fallback Rules (`.agents/rules/database-drizzle.md`):**
- **Issue:**
  1. `src/app/library/page.tsx:134-139` interpolates `${users.id}` inside raw SQL subqueries (`sql\`(select count(*)::int from ${panels} where ${panels.userId} = ${users.id})\`` and `follows`), risking Postgres `ERROR 42702: column reference "id" is ambiguous` when combined with other `id`-bearing tables.
  2. Nine route/page handlers silently catch database errors and substitute hardcoded static seed data or developer profile arrays (`aadizzzz`, `aadizz`): `src/app/api/search/route.ts:192-286`, `src/app/library/page.tsx:266-352`, `src/app/u/[username]/page.tsx:161-237`, `src/app/page.tsx:94-121`, `src/app/panels/page.tsx:125-177`, `src/app/timeline/page.tsx:103-115`, `src/app/streaming/page.tsx:95-106`, `src/app/title/[slug]/page.tsx:216-337`, `src/app/messages/page.tsx:101-114`. This masks real DB outages/schema bugs and makes newly registered users or newly written panels disappear silently during transient errors.
- **Files:** `src/app/library/page.tsx:134-139,266-352`, `src/app/api/search/route.ts:192-286`, `src/app/u/[username]/page.tsx:161-237`, `src/app/page.tsx:94-121`, `src/app/panels/page.tsx:125-177`, `src/app/timeline/page.tsx:103-115`, `src/app/streaming/page.tsx:95-106`, `src/app/title/[slug]/page.tsx:216-337`, `src/app/messages/page.tsx:101-114`
- **Impact:** Hard-to-diagnose silent state divergence, broken dynamic user search during DB errors, and developer usernames hardcoded in production bundles.
- **Fix approach:** Qualify raw SQL columns explicitly (`users.id`, `f.following_id`, `p.user_id`) per `.agents/rules/database-drizzle.md`, log errors with `console.error`, and surface explicit degraded-service UI banners/503s instead of deceptive mock user arrays.

**Dead Cross-Instance SSE Message Bus:**
- **Issue:** `src/lib/message-bus.ts:1-46` and `src/app/api/messages/stream/route.ts:1-63` maintain an in-memory Node `EventEmitter` (`__messageEventEmitter`, max 1000 listeners) that is never subscribed to by `src/components/Messenger.tsx` and fails across serverless isolates anyway. Meanwhile, `createDirectMessage` (`src/lib/messages-server.ts:556-561`) still emits events into it, and `GET /api/messages/stream` remains an open authenticated SSE endpoint with no per-user connection cap.
- **Files:** `src/lib/message-bus.ts:1-46`, `src/app/api/messages/stream/route.ts:1-63`, `src/lib/messages-server.ts:556-561`
- **Impact:** Dead code surface, unbounded SSE function holds if called directly, and listener-leak warning if >1000 concurrent connections attach.
- **Fix approach:** Remove `src/lib/message-bus.ts` and `src/app/api/messages/stream/route.ts` (standardizing cleanly on Neon Realtime + REST fallback) or back SSE with Postgres `LISTEN/NOTIFY` / Redis PubSub with a per-user connection limit.

**Duplicate AniList Transform & Seeding Logic:**
- **Issue:** `GENRE_ACCENTS`, `cleanText`, `slugify`, and `synthesizeTiers` are duplicated verbatim between `src/lib/anilist.ts:37-138` and `scripts/seed-vast-catalog.mjs:16-106`, creating drift risk when tier templates or accents change.
- **Files:** `src/lib/anilist.ts:37-195`, `scripts/seed-vast-catalog.mjs:16-188`
- **Fix approach:** Extract shared AniList normalization/tier synthesis into a standalone module imported by both `src/lib/anilist.ts` and the seeding script.

---

## Known Bugs

**`generateMetadata` & `TitlePage` Race Condition on Unknown Slugs + Wrong-Title Resolution:**
- **Symptoms:** Concurrent requests to `/title/<slug>` trigger duplicate AniList API calls and concurrent `cacheAniListTitle` upserts (`generateMetadata` runs alongside `TitlePage`). Furthermore, visiting any arbitrary non-existent slug like `/title/invalid-slug-123` executes `fetchAniListByQuery("invalid slug")` and displays whatever unrelated result AniList returns instead of `404 Not Found`.
- **Files:** `src/app/title/[slug]/page.tsx:50-59`, `src/app/title/[slug]/page.tsx:224-265`
- **Trigger:** Navigating to `/title/<unindexed-or-typo-slug>`.
- **Fix:** Remove DB writes from `generateMetadata`, wrap lookup in React `cache()`, verify exact slug/ID match (`slug.endsWith(\`-\${anilistMedia.id}\`)` or exact normalized title match) before treating an AniList hit as valid, and otherwise call `notFound()`.

**`avatarGlyph` UTF-16 `.slice(0, 2)` Surrogate Pair Corruption:**
- **Symptoms:** Entering a 4-byte Unicode character (surrogate pair) into the `avatarGlyph` field in `ProfileEditor.tsx` causes `str(form, "avatarGlyph").slice(0, 2)` or `maxLength={2}` to slice mid-codepoint if paired with another character, producing broken `` replacement glyphs or Postgres UTF-8 encoding errors.
- **Files:** `src/lib/actions.ts:455`, `src/components/ProfileEditor.tsx:142`
- **Trigger:** Submitting multi-byte astral-plane characters in `avatarGlyph`.
- **Fix:** Slice by Unicode codepoints (`Array.from(str(form, "avatarGlyph")).slice(0, 2).join("")`) and enforce grapheme count validation rather than UTF-16 length.

**Inconsistent Avatar Rendering Across Components (`avatarUrl` Ignored):**
- **Symptoms:** Users who upload a custom avatar to Neon Object Storage still see only their text `avatarGlyph` in community panels (`panels/page.tsx`, `PanelThread.tsx`), search results (`UserSearchResultCard.tsx`), and follower/following lists (`ProfileFeedTabs.tsx`), because only `Nav.tsx`, `profile/page.tsx`, `u/[username]/page.tsx`, and `MessengerParts.tsx` render `avatarUrl`.
- **Files:** `src/app/panels/page.tsx:108,275`, `src/components/PanelThread.tsx:330`, `src/components/UserSearchResultCard.tsx:100,172`, `src/components/ProfileFeedTabs.tsx:252,300`
- **Fix:** Standardize on a shared `<UserAvatar>` component consuming a proxy `/api/avatars/[username]` (or `avatarKey`-derived CDN URL) across all user cards and thread headers.

**`sitemap.ts` Lacks Dynamic Rendering Directive:**
- **Symptoms:** `src/app/sitemap.ts` queries `titles` and `users` without `export const dynamic = "force-dynamic"` or `revalidate`, causing Next.js to statically bake `sitemap.xml` at build time (missing newly signed-up users and cached titles, or baking fallback seed data if `DATABASE_URL` is absent at build time).
- **Files:** `src/app/sitemap.ts:1-139`
- **Fix:** Add `export const dynamic = "force-dynamic";` (or `export const revalidate = 3600;`) to `src/app/sitemap.ts`.

**Windows-Only `curl.exe` Shell Execution in Asset Script:**
- **Symptoms:** `scripts/download-posters.js:44` invokes `execSync(\`curl.exe ... "\${dest}" "\${url}"\`)`, which fails immediately on macOS/Linux CI and uses shell interpolation.
- **Files:** `scripts/download-posters.js:1,44`
- **Fix:** Replace `execSync("curl.exe ...")` with Node's native `fetch()` + `fs.promises.writeFile()`.

---

## Performance Bottlenecks

**Full-Table `titles` Scan & Unbounded Result Fetch on `/library` and `/timeline`:**
- **Problem:**
  1. `src/app/library/page.tsx:148-149` executes `db.select().from(titles).where(titleWhere).orderBy(titleOrderBy)` with **NO `.limit()`**, plus a second full-table scan `db.select({ genres: titles.genres }).from(titles)` on every page view just to compute the genre dropdown!
  2. `src/app/timeline/page.tsx:91-99` loads every row of `titles` and every row of `titleNodes` into Node memory on every request with no limit or caching.
  3. `src/app/messages/page.tsx:87-100` loads ALL `titles` rows on every `/messages` visit to populate the title-picker drawer.
- **Files:** `src/app/library/page.tsx:147-149`, `src/app/timeline/page.tsx:90-100`, `src/app/messages/page.tsx:86-100`
- **Cause:** Queries were written against the ~24-title seed dataset rather than the 250+ AniList-seeded / 100k-expandable catalog.
- **Improvement path:** Add pagination (`LIMIT`/`OFFSET` or cursor) to `/library` (default 24-40 per page), cache distinct genre facets via SQL `jsonb_array_elements_text` + `revalidateTag` / short TTL, and switch Messenger's title picker to lazy on-demand search via `/api/titles?q=...`.

**Correlated Subqueries & Missing Indexes on Search and `titles`/`panels`/`follows`:**
- **Problem:** `src/app/library/page.tsx:160-165, 180-185` and `src/app/api/search/route.ts:145-150` execute 6 correlated scalar subqueries per returned user row (`followersCount`, `reviewsCount`, `latestHeadline`, `latestTitleName`, `latestRating`, `latestSlug`). Furthermore, `src/db/schema.ts` defines indexes ONLY on `direct_messages` (`lines 259-271`) — `panels(title_id, created_at)`, `panels(user_id, created_at)`, `follows(following_id)`, `watchlist(user_id, created_at)`, and `titles(popularity)` lack explicit indexes!
- **Files:** `src/db/schema.ts:159-243`, `src/app/library/page.tsx:160-185`, `src/app/api/search/route.ts:145-150`
- **Improvement path:** Add composite indexes in `src/db/schema.ts` for `panels(title_id, created_at)`, `panels(user_id, created_at)`, `follows(following_id)`, `watchlist(user_id, created_at)`, and `titles(popularity DESC)`, and consolidate latest-panel lookups with a lateral join or `LATERAL` subquery.

**Per-Request `getSignedStorageUrl` S3 Signing in `getCurrentUser()`:**
- **Problem:** `getCurrentUser()` (`src/lib/auth.ts:164`) invokes `getSignedStorageUrl(row.avatarKey)` on every authenticated page/API request when the user has an avatar, adding S3 presigner work and generating a fresh signed URL on every render even when cached by `React.cache` only within one request.
- **Files:** `src/lib/auth.ts:164`, `src/lib/storage.ts:66-77`
- **Improvement path:** Serve user avatars through a cacheable proxy/CDN endpoint (`/api/avatars/[username]`) or derive deterministic public-CDN URLs so `getCurrentUser()` performs zero storage SDK calls per request.

---

## Fragile Areas

### 1. Messaging Edge-Case Reliability Gaps

- **Concurrent Read-Receipt vs. Snapshot Race (`src/lib/messages-server.ts:272-298`, `src/app/messages/page.tsx:124-142`):**
  `loadThreadMessages` runs `markConversationRead` and `SELECT ... FROM direct_messages` concurrently inside `Promise.all()`, then patches `read` flags in JS memory (`line 297`). Concurrently, `MessagesPage` runs `loadInboxSnapshot` (`line 115`) and `realtime.seal({ query: buildInboxMessagesLiveQuery })` (`line 138`) in parallel with `loadThreadMessages`, causing the inbox sidebar to initially display stale `unreadCount > 0` for the already-opened partner until a subsequent update arrives.
- **Hard 150/200 Message Caps Silently Truncate Older Conversations (`src/lib/realtime-queries.ts:5-6`, `src/lib/messages-server.ts:330-343`):**
  `THREAD_MESSAGE_LIMIT = 150` has no "Load older messages" cursor pagination, making message #151+ completely inaccessible. Worse, `loadInboxSnapshot` and `buildInboxMessagesLiveQuery` fetch only the global top `INBOX_MESSAGE_LIMIT = 200` rows across ALL threads combined — if a user sends >200 messages in 1-2 active chats, older conversations and unread counts from other partners **vanish silently from the inbox sidebar**.
- **URL `?with=<numericId>` Infinite Refetch Loop on `allUsers` Updates (`src/components/Messenger.tsx:438-479`):**
  `useEffect` (`line 479`) depends on `allUsers`, and checks `activePartnerRef.current?.username?.toLowerCase() === targetUsername.toLowerCase()` (`line 454`). When opened with a numeric ID (`?with=2`) rather than a username, `username` (`"midwatch_mira"`) never matches `"2"`, so every update to `allUsers` re-triggers `fetchMessages(targetUsername, false)` and flashes `"Loading conversation..."`.
- **Silent Failure Swallowing (`src/components/Messenger.tsx:325, 394, 425, 553, 607`):**
  Network/auth errors in `fetchMessages`, `refreshInbox`, `markPartnerReadLive`, and `fetchSealedLiveQuery` are silently swallowed with `.catch(() => null)` or empty `catch {}`, leaving users with frozen threads, stuck unread badges, or zero indication that sync failed.
- **Unresolved Failed Messages & `showTitlePicker` Viewport Squeeze (`src/components/Messenger.tsx:937-951, 1493-1551`):**
  Failed optimistic messages stay in `pendingMessages` only in volatile React state (lost on reload), and opening `showTitlePicker` while the mobile soft keyboard is open (`mobileViewportBox.height` ~260–320px) consumes ~200px vertical height, collapsing the message scroll area to an unusable sliver.

### 2. Responsive UI Fragility (`1024px`, `768px`, `375px`)

- **`375px` (Mobile):**
  - **Header crowding (`src/components/Nav.tsx:10-88`):** Logged-out (`0P ZeroPanelVerse` + `Search` + `Log in` + `Sign up`) or logged-in long-name (`Search` + `✈️` + `Avatar+Name` + `Exit`) items in a single `flex justify-between gap-4 px-4` row crowd/clip near `360–375px`.
  - **Mobile `<details>` nav never auto-closes (`src/components/Nav.tsx:90-108`):** Clicking any link in the mobile menu navigates via client routing while keeping `<details open>` expanded across pages.
  - **Horizontal overflow on Title Hero (`src/app/title/[slug]/page.tsx:456, 466, 470`):** The right grid column `<div className="flex flex-col gap-6">` lacks `min-w-0`, allowing `text-[11vw]` display titles or long slugs (`title.slug`) to force horizontal page overflow at `375px`.
  - **Nested `.tree ul` + fixed `min-w-[180px]` / `w-28` (`src/app/timeline/page.tsx:319, 331`, `src/app/globals.css:293-296`, `src/components/FranchiseTree.tsx:374, 454`):** Each `.tree ul` nests `2.5rem` (`40px`) left padding/margin, leaving `<280px` at 2 nesting levels on `375px` — squeezing `PowerSpark` (`width={110}`) + `w-28` (`112px`) + `min-w-[180px]` out of alignment.
  - **`QuickSearchModal` tab wrap & compact user card crush (`src/components/QuickSearchModal.tsx:178`, `src/components/UserSearchResultCard.tsx:94, 121-157`):** Modal tab strip lacks `overflow-x-auto`, and compact user cards render 3 `shrink-0` action buttons (`Message`, `+ Follow`, `Reviews →`) on the same horizontal flex row as avatar + name + level badge, crushing user names on `375px`.
  - **Messenger inbox fixed `calc(100dvh-10.5rem)` assumption (`src/components/Messenger.tsx:1088`):** Assumes static `10.5rem` header height; opening the mobile `<details>` menu pushes the Messenger bottom border and composer off-screen.
- **`768px` (Tablet — `md` breakpoint):**
  - **Navbar horizontal collision (`src/components/Nav.tsx:90`, `src/components/NavLinks.tsx:22`):** At `md:` (`768px`), `<details>` hides and ALL 6 nav links (`Home`, `Library`, `Timeline`, `Panels`, `Messages`, `Streaming`) appear inline alongside Logo + `Search` + `Messages ✈️` + `Profile` + `Exit`, exceeding `768px` width and breaking alignment between `768px` and ~`980px`.
  - **Messenger hides global navigation up to `1023px` (`src/app/globals.css:348-373`, `src/components/Messenger.tsx:1086-1095`):** Using `max-lg:` (`max-width: 1023px`) forces tablets (`768px`, `820px`, `912px`) into single-pane mobile takeover and hides `nav`, `header`, and `[data-lens-bar]` via `display: none !important`, instead of rendering a two-pane tablet view at `md:` (`768px+`).
  - **Cramped 4-column filters (`src/components/LibraryFilters.tsx:252`):** `sm:grid-cols-4` runs at `640–768px`, narrowing each `<select>` to ~`155px` and truncating filter labels.
- **`1024px` (Small Laptop — `lg` breakpoint):**
  - **Tight `1fr` main column beside fixed `340px`/`360px` sidebars (`src/app/title/[slug]/page.tsx:558`, `src/app/profile/page.tsx:141-142`):** At `1024px`, `1fr` shrinks to ~`590px`. Inside `PanelThread.tsx:186` (`sm:grid-cols-[1fr_140px_130px_130px]`), fixed track widths consume `436px`, squeezing the Headline `<input>` to ~`110px`; in `AskArchiveAI.tsx:156` (`sm:w-64`), the model selector squeezes the question input; and `profile/page.tsx:142` lacks `min-w-0` on its `1fr` child container.
  - **Short-laptop Messenger overflow (`src/components/Messenger.tsx:1087-1088`):** `lg:h-[calc(100dvh-130px)] lg:min-h-[520px]` overflows `720px`/`600px`-tall laptop viewports because `min-h-[520px]` overrides `calc(100dvh - 130px)` (`470px` at `600px` height).
  - **Waitlist glass panel minimum width (`src/app/streaming/page.tsx:146, 154`):** `lg:min-w-[560px]` plus the left counter block leaves minimal slack near `1024px`.

### 3. Random Keyboard Emojis Needing Icon-Pack / Custom-SVG Replacement

- **Issue:** `package.json` installs **zero icon library** (e.g. `lucide-react`). UI controls, navigation badges, search buttons, error banners, and tier panels rely on raw Unicode keyboard emojis and dingbats that render with inconsistent OS colors/sizes and clash with ZeroPanelVerse's monochrome ink-and-paper aesthetic.
- **Exact Emoji / Symbol Inventory (UI & Scripts):**
  - **Direct Message / Paper Plane (`✈️`):** `src/components/Nav.tsx:37`, `src/app/messages/page.tsx:40`, `src/components/Messenger.tsx:1650`, `src/components/ProfileFeedTabs.tsx:267,315`, `src/components/ProfileFollowButton.tsx:67,93`, `src/components/UserSearchResultCard.tsx:130,272`
  - **Search Magnifier (`🔍`):** `src/components/NavSearchButton.tsx:37`, `src/components/Messenger.tsx:1148`, `src/components/QuickSearchModal.tsx:146,294`
  - **Close / Clear (`✕`):** `src/components/LibraryFilters.tsx:209`, `src/components/Messenger.tsx:1157,1504,1569`, `src/components/QuickSearchModal.tsx:165`
  - **Media / Community / Category Emojis (`👥`, `🎬`, `📺`, `📖`, `⚡`, `💬`, `📝`, `📑`, `✨`, `💡`):** `src/components/LibraryFilters.tsx:113,132,309`, `src/components/Messenger.tsx:1222,1584`, `src/components/ProfileFeedTabs.tsx:68,83,98,113`, `src/components/QuickSearchModal.tsx:199,210,233,257,265,272,279,286,323,350`, `src/app/page.tsx:132`
  - **Tier & Warning Emojis (`⚠️`, `⚡`, `🎨`, `🧠`, `🛡️`, `🔥`, `🔒`, `🎯`, `🎭`, `👁️`, `🔬`, `📐`, `✓`, `✦`, `★`):** `src/app/global-error.tsx:16`, `src/app/page.tsx:300`, `src/app/title/[slug]/page.tsx:580,582,584,600,604,620,622,624`, `src/components/TierPanels.tsx:64-68,95,166,194,197,227,237,271,336,368,386,397,442`, `src/components/MessengerParts.tsx:233`, `src/components/ProfileFollowButton.tsx:85`, `src/components/UserSearchResultCard.tsx:142,220,254`, `src/components/QuickSearchModal.tsx:407`
  - **CLI Scripts (`✅`, `🚀`, `📊`, `🎉`, `🔍`, `⚡`, `★`, `📖`):** `scripts/seed-vast-catalog.mjs:245,249,258,261`, `scripts/verify-all.mjs:13,22,27,30,35`
- **Recommended Fix:** Install `lucide-react` (or build a lightweight `src/components/Icons.tsx` SVG sprite set matching `strokeWidth={1.75}` monochrome line geometry) and replace all raw UI emojis (`Send`, `Search`, `X`, `Users`, `Film`, `BookOpen`, `Zap`, `MessageSquare`, `FileText`, `Bookmark`, `Sparkles`, `AlertTriangle`, `Lock`, `Eye`, `Check`, `Star`, `Compass`, `Lightbulb`, `Shield`).

### 4. Typography & Font Setup

- **Missing Webfont Loading (`src/app/layout.tsx`, `src/app/globals.css:11-13`):**
  `src/app/globals.css:11` declares `--font-display: "Archivo Black", "Haettenschweiler", "Impact", "Arial Narrow", sans-serif;`, **but `src/app/layout.tsx` never imports `Archivo_Black`, a body font, or a monospace font via `next/font/google` (nor loads `@font-face` rules)**. Because `Archivo Black` is absent on most systems, every device falls back to `Impact`, `Haettenschweiler`, or generic `sans-serif`, altering `.display` (`line-height: 0.92; letter-spacing: 0.01em`) line boxes and wrapping unpredictably across OSes. Similarly, `src/app/opengraph-image.tsx:27` uses generic `fontFamily: "sans-serif"` without passing font buffers to Satori `ImageResponse`.
- **iOS Safari Input Auto-Zoom & Sub-Minimum `.mono` Micro-Typography (`src/app/globals.css:59-63, 322-338, 357-361`):**
  Only `[data-messenger-root] input, textarea` (`max-width: 1023px`) enforces `font-size: 16px !important`. `.field` (`0.875rem` = 14px) in `AuthPanel.tsx`, `LibraryFilters.tsx`, `PanelThread.tsx`, `ProfileEditor.tsx`, `WaitlistForm.tsx`, and `QuickSearchModal.tsx:153` (`text-sm` = 14px) triggers viewport zoom on iOS Safari focus. Meanwhile, widespread `.mono` labels at `text-[7px]`–`text-[9px]` (`FranchiseTree.tsx:395`, `page.tsx:203`, `MessengerParts.tsx:208,260`) with `text-mute` (`#8a8a90`) and `0.16em` tracking drop below legible mobile contrast/readability thresholds.
- **Recommended Fix:** Load `Archivo_Black`, `Inter` (or `Space_Grotesk`), and `JetBrains_Mono` via `next/font/google` in `src/app/layout.tsx`, bind CSS variables `--font-display`, `--font-body`, `--font-mono` onto `<html>`, raise minimum mobile form input sizes to `16px` (`text-base sm:text-sm`) globally, and lift critical micro-labels to at least `10px–11px` with WCAG AA contrast.

---

## Scaling Limits

- **Database Connection Pool vs. Realtime + Serverless Concurrency (`src/db/index.ts:27-35`):**
  `Pool` uses `max: 5` per isolate and `allowExitOnIdle: true`. Under Vercel serverless concurrency spikes, unindexed `ILIKE` scans on `library/page.tsx` and `/api/search` combined with `ensureSeeded()` cold-start queries and `/api/neon/status` multi-query bursts can exhaust pooled connections (`10s` `connectionTimeoutMillis`).
- **AniList Unthrottled Outbound Queries (`src/lib/anilist.ts:200-224`):**
  AniList enforces ~90 requests/minute per IP. Every uncached `/api/search`, `/library?q=`, or `/title/[slug]` request hits `graphql.anilist.co` directly with zero shared caching or circuit breaker, risking upstream `429` blacklisting for the entire deployment.
- **Per-Instance In-Memory Rate Limiter & Seed Flag (`src/lib/messages-server.ts:56-90`, `src/lib/db-init.ts:8, 220`):**
  Both `__dmRateBuckets` and `isAlreadySeeded` live in module/global memory, offering zero coordination across multiple serverless containers or regions.

---

## Dependencies at Risk

- **`@neon/realtime`, `@neon/realtime-drizzle`, `@neon/realtime-react` (`0.2.x` pre-1.0 beta in `package.json:23-25`):**
  Neon Realtime is in beta (`0.2.x`) and imposes Postgres table-level constraints (RLS disabled, explicit snake_case key matching in `src/lib/realtime-queries.ts:9-12`). Minor upgrades may alter `SealedLiveQuery`, `useLiveQuery`, or `awaitTxId` contracts.
- **`ai` (`^7.0.186`) & `@neon/ai-sdk-provider` (`^1.6.0`) (`package.json:18, 26`):**
  Rapidly evolving AI SDK majors; no strict model ID validation or token-budget middleware wraps `generateText`.
- **`zod` (`^4.6.7` in `package.json:37`):**
  Using Zod v4 (`^4.x`), which has subtle behavior/API differences from Zod v3 across ecosystem packages; currently only used in `src/app/api/messages/route.ts` and `src/lib/messages-server.ts`, leaving all Server Actions and other API routes unvalidated.
- **No Image Processing / Sanitization Package (`sharp` absent):**
  `package.json` lacks any server-side image decoder/re-encoder (`sharp`), forcing `POST /api/uploads/avatar` to trust raw client uploads and client-declared MIME headers.

---

## Missing Critical Features

1. **Automated Security Headers & CSP Middleware/Config (`next.config.ts`)** — Zero clickjacking, MIME-sniffing, referrer, or script injection protections.
2. **Distributed Rate Limiting & Abuse Protection** — Missing across Auth/OTP, AI Gateway, Avatar Uploads, Search, and Waitlist.
3. **User Safety Controls in Messenger** — Missing user block/mute, DM privacy preferences (everyone vs. followers only), and message/panel abuse reporting.
4. **Thread Pagination & Per-Conversation Inbox Aggregation** — Missing cursor pagination beyond 150 thread messages and SQL `DISTINCT ON` / `COUNT` inbox summaries so active chats cannot evict older conversations.
5. **Distributed Auth Session Synchronization Across Browser Tabs** — Missing `401` halt / `currentUser.id` verification on Neon Realtime renewals and `POST /api/messages` mutations.

---

## Test Coverage Gaps

- **Zero Test Suite Present (`package.json:4-13`):**
  There is **no test runner** (Vitest, Jest, or Playwright), no `test` script in `package.json`, and zero `*.test.*` or `*.spec.*` files anywhere in the repository.
- **Critical Untested Flows (Priority Order):**
  1. **Auth & Account Linking (High):** `signupAction`, `verifyEmailOtpAction`, `loginAction` scrypt-to-Neon-Auth migration, `resolveOrProvisionSessionUser` race handling, and `archive.ts` JWT `emailVerified`/`aud` enforcement.
  2. **Authorization & Input Validation (High):** Server Actions (`votePanelAction`, `createPanelAction`, `watchlistAction`, `revealPanelAction`) under forged/out-of-range inputs and beginner vs. elite lens isolation.
  3. **Upload & XSS Security (High):** `/api/uploads/avatar` MIME spoofing / magic-byte rejection, `/api/avatars/[username]` access rules, and `safeJsonLd` escaping for `</script>` payloads in user bios and title metadata.
  4. **AI Gateway & Rate Limiting (High):** Auth enforcement, model allowlisting, prompt length caps, and rate-limit `429` responses on `/api/ai/ask` and `/ai/briefing`.
  5. **Direct Messages & Realtime Edge Cases (Medium):** Concurrent `markConversationRead` + snapshot loads, cross-tab sign-out/user-switch handling, pagination beyond 150/200 messages, and responsive E2E viewport tests at `375px`, `768px`, and `1024px`.

---

*Concerns audit: 2026-12-01*
