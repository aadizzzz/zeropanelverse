import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { fetchGatewayCatalog } from "@/lib/ai-gateway";
import { probeFunctionEndpoint } from "@/lib/neon-functions";
import { getRealtime, getRealtimeUrl, hasRealtimeConfig } from "@/lib/realtime";
import { buildTitlePanelsLiveQuery } from "@/lib/realtime-queries";
import { probeObjectStorage } from "@/lib/storage";

export async function GET() {
  const [pgCheck, authUser, realtimeCheck] = await Promise.all([
    (async () => {
      try {
        const started = Date.now();
        const res = await db.execute<{
          now: string;
          titles: number;
          panels: number;
          users: number;
          direct_messages: number;
        }>(sql`SELECT
            now()::text AS now,
            (SELECT count(*)::int FROM public.titles) AS titles,
            (SELECT count(*)::int FROM public.panels) AS panels,
            (SELECT count(*)::int FROM public.users) AS users,
            (SELECT count(*)::int FROM public.direct_messages) AS direct_messages`);
        return {
          ok: true,
          latencyMs: Date.now() - started,
          counts: res.rows[0] ?? null,
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Postgres check failed",
        };
      }
    })(),
    getCurrentUser().catch(() => null),
    (async () => {
      if (!hasRealtimeConfig()) {
        return { configured: false, ok: false, url: null as string | null };
      }
      try {
        const realtime = getRealtime();
        const sealed = await realtime.seal({
          query: buildTitlePanelsLiveQuery(1),
        });
        return {
          configured: true,
          ok: Boolean(sealed),
          url: getRealtimeUrl(),
        };
      } catch (err) {
        return {
          configured: true,
          ok: false,
          url: getRealtimeUrl(),
          error: err instanceof Error ? err.message : "Realtime seal failed",
        };
      }
    })(),
  ]);

  const storage = await probeObjectStorage();
  const gateway = await fetchGatewayCatalog();
  const helloFn = await probeFunctionEndpoint("hello", "/");
  const archiveFn = await probeFunctionEndpoint("archive", "/health");

  return NextResponse.json({
    ok: pgCheck.ok && storage.ok && helloFn.ok && archiveFn.ok && realtimeCheck.ok,
    branch: process.env.NEON_BRANCH ?? null,
    services: {
      postgres: pgCheck,
      auth: {
        configured: Boolean(
          process.env.NEON_AUTH_BASE_URL && process.env.NEON_AUTH_JWKS_URL
        ),
        authenticatedUser: authUser ? authUser.username : null,
      },
      objectStorage: storage,
      aiGateway: {
        configured: gateway.configured,
        ok: gateway.ok,
        totalModels: gateway.totalModels,
        enabledModels: gateway.enabledModels,
        unavailableReason: gateway.unavailableReason,
        recoveryUrl: gateway.recoveryUrl,
        sampleModels: gateway.models.slice(0, 6).map((m) => m.id),
      },
      functions: {
        hello: helloFn,
        archive: archiveFn,
      },
      realtime: realtimeCheck,
    },
  });
}
