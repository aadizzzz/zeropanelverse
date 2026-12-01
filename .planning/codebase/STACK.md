---
last_mapped_commit: f895789d7cb9933099556245086d4a11dd162d9e
last_mapped_at: 2026-12-01
---
<!-- refreshed: 2026-12-01 -->
# Technology Stack

**Analysis Date:** 2026-12-01

## Languages

**Primary:**
- TypeScript `5.9.3` - Used across all application source code (`src/**/*.ts`, `src/**/*.tsx`), configuration entry points (`next.config.ts`, `drizzle.config.ts`, `neon.ts`), and Neon Functions (`hello.ts`, `src/functions/archive.ts`), enforced with `"strict": true` and `"allowJs": false` in `tsconfig.json`.

**Secondary:**
- JavaScript (ESM & CommonJS) - Used for tooling configs (`eslint.config.mjs`, `postcss.config.mjs`) and database/media CLI scripts (`scripts/check-counts.mjs`, `scripts/download-posters.js`, `scripts/seed-vast-catalog.mjs`, `scripts/sync-db.mjs`, `scripts/verify-all.mjs`).
- SQL (PostgreSQL) - Raw SQL fragments via Drizzle `sql` template tags (`src/lib/actions.ts`, `src/lib/db-init.ts`, `src/app/api/neon/status/route.ts`, `src/app/library/page.tsx`) and parameterized queries via `pg` (`src/functions/archive.ts`, `scripts/seed-vast-catalog.mjs`, `scripts/sync-db.mjs`).
- CSS (Tailwind CSS v4) - Theme design tokens, monochrome/accent variables, custom panel textures, timeline tree connectors, and mobile visual-viewport messenger rules in `src/app/globals.css`.

## Runtime

**Environment:**
- Node.js - Target `v20+` or `v22+` (`README.md`), typed with `@types/node` `22.19.15` (`package.json`), running locally on `v26.13.1`.
- Explicit Node runtime declaration (`export const runtime = "nodejs"`) on `src/app/opengraph-image.tsx`.
- IPv4-first DNS resolution (`setDefaultResultOrder("ipv4first")` from `node:dns`) configured in `src/db/index.ts`, `src/lib/ai-gateway.ts`, and `src/lib/neon-functions.ts`.

**Package Manager:**
- `npm` (`12.2.3` in workspace environment)
- Lockfile: `package-lock.json` present (`package.json` project `"name": "nextjs-postgresql-template"`, `"private": true`).

## Frameworks

**Core:**
- Next.js `16.2.6` (`next`) - Full-stack App Router (`src/app/`), React Server Components, Server Actions (`src/lib/actions.ts`), Route Handlers (`src/app/api/*/route.ts`), request proxy middleware (`src/proxy.ts`), dynamic Metadata & JSON-LD SEO (`src/app/layout.tsx`, `src/app/title/[slug]/page.tsx`, `src/app/u/[username]/page.tsx`), `next/og` `ImageResponse` (`src/app/opengraph-image.tsx`), and metadata routes (`src/app/robots.ts`, `src/app/sitemap.ts`, `src/app/manifest.ts`).
- React `19.2.6` (`react`, `react-dom`) - Uses React 19 `useActionState`, `useTransition`, and server request `cache()` (`src/lib/auth.ts`).
- Hono `4.13.23` (`hono` `^4.13.23`) - HTTP micro-framework for Neon Functions API endpoints and CORS middleware (`src/functions/archive.ts`).

**Styling, Typography & Icons:**
- Tailwind CSS `4.1.17` (`tailwindcss`) with `@tailwindcss/postcss` `4.1.17` and `postcss` `8.5.8` configured in `postcss.config.mjs` and loaded via `@import "tailwindcss";` in `src/app/globals.css`.
- Custom `@theme` design tokens in `src/app/globals.css`: `--color-ink`, `--color-ink-soft`, `--color-ink-raise`, `--color-line`, `--color-paper`, `--color-mute`, `--color-dim`, plus dynamic per-title CSS custom properties (`--accent`, `--accent-soft`) injected inline in `src/app/title/[slug]/page.tsx`, `src/components/PosterArt.tsx`, and `src/app/page.tsx`.
- **Fonts (`src/app/globals.css`, `src/app/layout.tsx`):** No `next/font` loader is used. Typography uses CSS font-family stacks declared in `@theme` (`src/app/globals.css`):
  - `--font-display`: `"Archivo Black", "Haettenschweiler", "Impact", "Arial Narrow", sans-serif` (`.display` utility)
  - `--font-body`: `ui-sans-serif, system-ui, "Segoe UI", Helvetica, Arial, sans-serif` (default `body`)
  - `--font-mono`: `ui-monospace, "SF Mono", Menlo, Consolas, monospace` (`.mono` utility)
- **Icons & Visual Assets:** No external icon package (such as `lucide-react` or `@heroicons/react`) is installed. Graphics rely on:
  - Static brand icons: `src/app/icon.svg` (`32x32` `"0P"` SVG badge), `src/app/favicon.ico`, and `public/favicon.ico` wired in `src/app/layout.tsx` and `src/app/manifest.ts`.
  - Dynamic OpenGraph banner: `src/app/opengraph-image.tsx` (`1200x630` PNG via `next/og`).
  - Inline custom SVGs: franchise power-curve chart (`src/components/FranchiseTree.tsx`), power sparkline (`src/components/PowerSpark.tsx`), and message send arrow (`src/components/Messenger.tsx`).
  - Unicode glyphs/emojis (`0P`, `✈️`, `🔍`, `🎬`, `▲`, `▼`, kanji/letter avatar glyphs `零`, `新`, etc.) across `src/components/Nav.tsx`, `src/components/QuickSearchModal.tsx`, `src/components/PanelThread.tsx`, and `src/components/Messenger.tsx`.

**Testing:**
- Not detected - No unit, integration, or E2E test runner (`vitest`, `jest`, `playwright`, `cypress`) or `*.test.*`/`*.spec.*` files exist in `src/` or `scripts/`. Quality checks rely on `npm run typecheck`, `npm run lint`, and database verification scripts (`scripts/verify-all.mjs`, `scripts/check-counts.mjs`, `scripts/sync-db.mjs`).

**Build/Dev:**
- TypeScript compiler `5.9.3` (`npm run typecheck` -> `tsc --noEmit`).
- ESLint `9.39.4` + `eslint-config-next` `16.2.6` (`npm run lint` -> `eslint .`), using ESLint flat config (`eslint-config-next/core-web-vitals`) in `eslint.config.mjs`.
- Drizzle Kit `0.31.10` (`drizzle-kit`) for PostgreSQL schema generation, push, and Studio (`npm run db:generate`, `npm run db:push`, `npm run db:studio`).
- Next.js Turbopack dev server (`npm run dev` -> `next dev`) and production server (`npm run build` / `npm run start`).

## Key Dependencies

**Critical:**
- `drizzle-orm` `0.45.2` - Type-safe PostgreSQL ORM and query builder (`src/db/index.ts`, `src/db/schema.ts`), strictly bounded (`>=0.45.2 <0.46.0`) as a peer dependency of `@neon/realtime-drizzle`.
- `pg` `8.20.0` (with `@types/pg` `8.18.0`) - PostgreSQL connection pooling via `Pool` (`src/db/index.ts`, `src/functions/archive.ts`, `scripts/*.mjs`).
- `@neon/auth` `^0.8.2` (`0.8.2`) - Managed Better Auth SDK (`@neon/auth/next` in `src/lib/auth/client.ts`, `@neon/auth/next/server` in `src/lib/auth/server.ts`, `src/proxy.ts`, `src/app/api/auth/[...path]/route.ts`).
- `@neon/ai-sdk-provider` `^1.6.0` (`1.6.0`) & `ai` `^7.0.186` (`7.0.186`) - Vercel AI SDK + Neon AI Gateway model provider (`createNeon`, `neon`, `generateText`) in `src/lib/ai-gateway.ts` and `src/functions/archive.ts`.
- `@neon/realtime` `^0.2.2` (`0.2.2`), `@neon/realtime-drizzle` `^0.2.0` (`0.2.0`), `@neon/realtime-react` `^0.2.0` (`0.2.0`) - Server live-query sealing, Drizzle result adapter, and React `useLiveQuery` / `RealtimeProvider` hooks (`src/lib/realtime.ts`, `src/lib/realtime-queries.ts`, `src/components/RealtimeRoot.tsx`, `src/components/MessengerParts.tsx`).
- `files-sdk` `^3.2.1` (`3.2.1`) - Object storage abstraction (`Files` + `files-sdk/neon` adapter) used for private user avatar storage and presigned URLs (`src/lib/storage.ts`).

**Infrastructure:**
- `@neon/config` `^1.14.13` (`1.14.13`) - Declarative Neon project, service, and branching policy configuration in `neon.ts` (`defineConfig`).
- `@neon/env` `^2.1.16` (`2.1.16`) - Branch-aware `functionBaseUrl` resolver in `src/lib/neon-functions.ts`.
- `@neon/functions` `^0.11.0` (`0.11.0`) - Serverless PostgreSQL pool lifecycle attachment (`attachDatabasePool`) in `src/functions/archive.ts`.
- `@aws-sdk/client-s3` `^3.1182.0`, `@aws-sdk/s3-presigned-post` `^3.1182.0`, `@aws-sdk/s3-request-presigner` `^3.1182.0` (`3.1182.0`) - Installed in `package.json` to satisfy `files-sdk` S3 peer dependencies for Neon Object Storage.
- `ws` `^8.23.1` (`8.23.1`) & `@types/ws` `^8.18.2` (`8.18.2`) - Installed in `package.json` to satisfy `@neon/realtime` WebSocket peer dependency.
- `jose` `^6.2.19` (`6.2.19`) - Remote JWKS fetching and JWT signature/issuer verification (`createRemoteJWKSet`, `jwtVerify`) in `src/functions/archive.ts`.
- `zod` `^4.6.7` (`4.6.7`) - Runtime schema validation for API request payloads (`src/lib/messages-server.ts`, `src/app/api/messages/route.ts`).
- `dotenv` `17.3.1` - Loads `.env.local` and `.env` in `drizzle.config.ts`.

## Configuration

**Environment:**
- Template defined in `.env.example`; local secrets live in gitignored `.env.local` and `.neon` (`.gitignore`).
- `drizzle.config.ts` loads `.env.local` then `.env` via `dotenv`, preferring `DATABASE_URL_UNPOOLED` over `DATABASE_URL`, and normalizes `sslmode=require` to `sslmode=verify-full`.
- `src/db/index.ts` and `src/functions/archive.ts` also upgrade `sslmode=require` to `sslmode=verify-full` for `pg` v8+ compatibility.
- Key variable groups: PostgreSQL (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`), Neon Auth (`NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `NEON_AUTH_COOKIE_SECRET`), Neon AI Gateway (`NEON_AI_GATEWAY_BASE_URL`, `NEON_AI_GATEWAY_TOKEN`), Neon Object Storage (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`), Neon Branch/Functions (`NEON_BRANCH`, `NEON_BRANCH_ID`, `NEON_FUNCTION_HOST_SUFFIX`), Neon Realtime (`NEON_REALTIME_URL`, `NEON_REALTIME_SECRET`, `NEXT_PUBLIC_NEON_REALTIME_URL`), and SEO (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, `VERCEL_URL`).

**Build & Tooling:**
- `next.config.ts` - Minimal default `NextConfig` export (`{}`). Note `<img>` elements in `src/components/PosterArt.tsx`, `src/components/ProfileEditor.tsx`, `src/components/Nav.tsx`, `src/components/QuickSearchModal.tsx`, `src/app/profile/page.tsx`, and `src/app/u/[username]/page.tsx` render local and external images directly without `next/image` domain config.
- `tsconfig.json` - Targets `ES2017`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, strict mode enabled, path alias `@/*` mapped to `./src/*`.
- `eslint.config.mjs` - Flat ESLint config extending `eslint-config-next/core-web-vitals`, ignoring `.next/**`, `out/**`, `build/**`, `next-env.d.ts`.
- `postcss.config.mjs` - Configures `@tailwindcss/postcss`.
- `drizzle.config.ts` - Dialect `"postgresql"`, schema `"./src/db/schema.ts"`.
- `neon.ts` - Enables `preview.realtime`, `auth`, `aiGateway`, `functions` (`hello` -> `./hello.ts`, `archive` -> `./src/functions/archive.ts`), private bucket `uploads`, and a 7-day TTL policy on newly created non-default branches.
- `.agents/skills/` & `skills-lock.json` - Tracks installed engineering and Neon agent skills (`gravitas`, `neon`, `neon-ai-gateway`, `neon-auth`, `neon-functions`, `neon-object-storage`, `neon-postgres`, `neon-realtime`).

**Scripts (`package.json` & `scripts/`):**
- `npm run dev` -> `next dev` (Next.js Turbopack dev server)
- `npm run build` -> `next build`
- `npm run start` -> `next start`
- `npm run lint` -> `eslint .`
- `npm run typecheck` -> `tsc --noEmit`
- `npm run db:generate` -> `drizzle-kit generate`
- `npm run db:push` -> `drizzle-kit push`
- `npm run db:studio` -> `drizzle-kit studio`
- Operational scripts in `scripts/`: `scripts/seed-vast-catalog.mjs` (AniList bulk importer), `scripts/download-posters.js` (Windows `curl.exe` poster fetcher), `scripts/sync-db.mjs`, `scripts/verify-all.mjs`, `scripts/check-counts.mjs`.

## Platform Requirements

**Development:**
- Node.js `v20+` / `v22+` (`README.md`; verified on `v26.13.1`), `npm`, and PostgreSQL (local or Neon branch) with schema pushed via `npm run db:push`.
- Local `.env.local` configured from `.env.example`; without `DATABASE_URL`, homepage/library/title routes fall back to static seed arrays (`src/lib/seed-data.ts`, `src/lib/seed-franchise.ts`), while auth, profile, AI Gateway, uploads, and messaging features require Neon env configuration.
- `scripts/download-posters.js` shells out to `curl.exe` (Windows-specific binary name) to populate `public/posters/*.jpg`.

**Production:**
- Designed for Next.js SSR (`export const dynamic = "force-dynamic"` across dynamic routes/APIs) on Vercel (`VERCEL_URL` support in `src/lib/seo.ts`) paired with Neon Postgres, Neon Auth, Neon AI Gateway, Neon Object Storage, Neon Functions, and Neon Realtime (`neon.ts`).

---

*Stack analysis: 2026-12-01*
