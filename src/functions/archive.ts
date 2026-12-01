import { attachDatabasePool } from "@neon/functions";
import { neon, type NeonChatModelId } from "@neon/ai-sdk-provider";
import { generateText } from "ai";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { Pool } from "pg";

function normalizePgUrl(url: string | undefined): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    if (parsed.searchParams.get("sslmode") === "require") {
      parsed.searchParams.set("sslmode", "verify-full");
    }
    return parsed.toString();
  } catch {
    return url.replace("sslmode=require", "sslmode=verify-full");
  }
}

const pool = new Pool({
  connectionString: normalizePgUrl(process.env.DATABASE_URL),
  max: 5,
});
attachDatabasePool(pool);

let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks() {
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
  if (!jwksUrl) {
    throw new Error("NEON_AUTH_JWKS_URL is not set");
  }
  if (!cachedJwks) {
    cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
  }
  return cachedJwks;
}

async function verifyNeonAuthJwt(authHeader: string | undefined): Promise<JWTPayload> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new Error("Missing Bearer token");
  }
  const token = authHeader.slice("Bearer ".length).trim();
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!baseUrl) {
    throw new Error("NEON_AUTH_BASE_URL is not set");
  }
  const origin = new URL(baseUrl).origin;
  const issuers = origin === baseUrl ? origin : [origin, baseUrl];
  const { payload } = await jwtVerify(token, getJwks(), {
    issuer: issuers,
  });
  return payload;
}

const app = new Hono();

app.use(
  "*",
  cors({
    origin: "*",
    allowHeaders: ["Authorization", "Content-Type"],
    allowMethods: ["GET", "POST", "OPTIONS"],
  })
);

app.get("/", async (c) => {
  const { rows } = await pool.query<{ title_count: number; db_time: string }>(
    "SELECT count(*)::int AS title_count, now()::text AS db_time FROM public.titles"
  );
  return c.json({
    ok: true,
    service: "archive-function",
    branch: process.env.NEON_BRANCH ?? null,
    titleCount: rows[0]?.title_count ?? 0,
    dbTime: rows[0]?.db_time ?? null,
  });
});

app.get("/health", async (c) => {
  const { rows } = await pool.query<{ title_count: number; panel_count: number; user_count: number; db_time: string }>(
    `SELECT
      (SELECT count(*)::int FROM public.titles) AS title_count,
      (SELECT count(*)::int FROM public.panels) AS panel_count,
      (SELECT count(*)::int FROM public.users) AS user_count,
      now()::text AS db_time`
  );
  return c.json({
    ok: true,
    service: "archive-function",
    branch: process.env.NEON_BRANCH ?? null,
    stats: rows[0] ?? null,
  });
});

app.get("/me/activity", async (c) => {
  let payload: JWTPayload;
  try {
    payload = await verifyNeonAuthJwt(c.req.header("Authorization"));
  } catch (err) {
    return c.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Unauthorized",
      },
      401
    );
  }

  const sub = typeof payload.sub === "string" ? payload.sub : null;
  const email = typeof payload.email === "string" ? payload.email : null;
  if (!sub) {
    return c.json({ ok: false, error: "JWT missing sub claim" }, 401);
  }

  const userRes = await pool.query<{
    id: number;
    username: string;
    display_name: string;
    experience_level: string;
    spoiler_mode: boolean;
  }>(
    `SELECT u.id, u.username, u.display_name, u.experience_level, u.spoiler_mode
     FROM public.users u
     WHERE u.neon_auth_id = $1
        OR ($2::text IS NOT NULL AND lower(u.email) = lower($2::text))
     LIMIT 1`,
    [sub, email]
  );

  const user = userRes.rows[0];
  if (!user) {
    return c.json({
      ok: true,
      linked: false,
      neonAuthId: sub,
      summary: null,
    });
  }

  const statsRes = await pool.query<{
    panels_count: number;
    watchlist_count: number;
    following_count: number;
    followers_count: number;
    unread_messages: number;
  }>(
    `SELECT
      (SELECT count(*)::int FROM public.panels p WHERE p.user_id = $1) AS panels_count,
      (SELECT count(*)::int FROM public.watchlist w WHERE w.user_id = $1) AS watchlist_count,
      (SELECT count(*)::int FROM public.follows f1 WHERE f1.follower_id = $1) AS following_count,
      (SELECT count(*)::int FROM public.follows f2 WHERE f2.following_id = $1) AS followers_count,
      (SELECT count(*)::int FROM public.direct_messages dm WHERE dm.receiver_id = $1 AND dm.read = false) AS unread_messages`,
    [user.id]
  );

  const recentPanels = await pool.query<{
    id: number;
    headline: string;
    kind: string;
    title_name: string;
    title_slug: string;
    created_at: string;
  }>(
    `SELECT p.id, p.headline, p.kind, t.name AS title_name, t.slug AS title_slug, p.created_at::text AS created_at
     FROM public.panels p
     INNER JOIN public.titles t ON t.id = p.title_id
     WHERE p.user_id = $1
     ORDER BY p.created_at DESC
     LIMIT 5`,
    [user.id]
  );

  return c.json({
    ok: true,
    linked: true,
    neonAuthId: sub,
    user: {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      experienceLevel: user.experience_level,
      spoilerMode: user.spoiler_mode,
    },
    summary: statsRes.rows[0] ?? null,
    recentPanels: recentPanels.rows,
  });
});

app.post("/ai/briefing", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    titleSlug?: string;
    question?: string;
    level?: string;
    model?: string;
  };
  const titleSlug = typeof body.titleSlug === "string" ? body.titleSlug.trim() : "";
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!titleSlug || !question) {
    return c.json({ ok: false, error: "titleSlug and question are required" }, 400);
  }

  const titleRes = await pool.query<{
    name: string;
    synopsis: string;
    tagline: string;
    format: string;
  }>(
    `SELECT t.name, t.synopsis, t.tagline, t.format
     FROM public.titles t
     WHERE t.slug = $1
     LIMIT 1`,
    [titleSlug]
  );
  const title = titleRes.rows[0];
  if (!title) {
    return c.json({ ok: false, error: "Title not found" }, 404);
  }

  const modelId = (body.model || "openai/gpt-4o-mini") as NeonChatModelId;
  try {
    const result = await generateText({
      model: neon(modelId),
      system: `ZeroPanelVerse Archive Function Assistant (${body.level || "beginner"} lens). Title: ${title.name} (${title.format}).`,
      prompt: `Context: ${title.tagline ? `${title.tagline} — ` : ""}${title.synopsis}\n\nQuestion: ${question}`,
    });
    return c.json({ ok: true, model: modelId, answer: result.text });
  } catch (err: unknown) {
    const anyErr = err as { statusCode?: number; message?: string; responseBody?: string };
    const text = `${anyErr?.message || ""} ${anyErr?.responseBody || ""}`;
    const billingBlocked = text.includes("paid_plan_required") || anyErr?.statusCode === 403;
    return c.json(
      {
        ok: false,
        model: modelId,
        code: billingBlocked ? "paid_plan_required" : "ai_gateway_error",
        error: anyErr?.message || "AI briefing failed",
      },
      billingBlocked ? 402 : 502
    );
  }
});

export default app;
