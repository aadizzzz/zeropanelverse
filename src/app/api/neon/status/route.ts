import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { fetchGatewayCatalog } from "@/lib/ai-gateway";
import { probeFunctionEndpoint } from "@/lib/neon-functions";
import { getRealtime, hasRealtimeConfig } from "@/lib/realtime";
import { buildTitlePanelsLiveQuery } from "@/lib/realtime-queries";
import { probeObjectStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const statusToken = process.env.NEON_STATUS_TOKEN;
  const authHeader = request.headers.get("authorization") || "";
  const hasValidBearer =
    Boolean(statusToken) && authHeader === `Bearer ${statusToken}`;

  const authUser = await getCurrentUser().catch(() => null);

  if (process.env.NODE_ENV === "production" && !hasValidBearer && !authUser) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const [pgCheck, realtimeCheck] = await Promise.all([
    (async () => {
      try {
        const started = Date.now();
        await db.execute(sql`SELECT 1`);
        return {
          ok: true,
          latencyMs: Date.now() - started,
        };
      } catch {
        return {
          ok: false,
        };
      }
    })(),
    (async () => {
      if (!hasRealtimeConfig()) {
        return { configured: false, ok: false };
      }
      try {
        const realtime = getRealtime();
        const sealed = await realtime.seal({
          query: buildTitlePanelsLiveQuery(1),
        });
        return {
          configured: true,
          ok: Boolean(sealed),
        };
      } catch {
        return {
          configured: true,
          ok: false,
        };
      }
    })(),
  ]);

  const [storage, gateway, helloFn, archiveFn] = await Promise.all([
    probeObjectStorage(),
    fetchGatewayCatalog(),
    probeFunctionEndpoint("hello", "/"),
    probeFunctionEndpoint("archive", "/health"),
  ]);

  return NextResponse.json({
    ok: pgCheck.ok && storage.ok && helloFn.ok && archiveFn.ok && realtimeCheck.ok,
    services: {
      postgres: pgCheck,
      auth: {
        configured: Boolean(
          process.env.NEON_AUTH_BASE_URL && process.env.NEON_AUTH_JWKS_URL
        ),
        authenticated: Boolean(authUser),
      },
      objectStorage: {
        configured: storage.configured,
        ok: storage.ok,
      },
      aiGateway: {
        configured: gateway.configured,
        ok: gateway.ok,
        enabledModels: gateway.enabledModels,
      },
      functions: {
        hello: { ok: helloFn.ok, status: helloFn.status, latencyMs: helloFn.latencyMs },
        archive: { ok: archiveFn.ok, status: archiveFn.status, latencyMs: archiveFn.latencyMs },
      },
      realtime: realtimeCheck,
    },
  });
}
