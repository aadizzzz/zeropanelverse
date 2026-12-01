import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeeded } from "@/lib/db-init";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    let seeded = true;
    try {
      await ensureSeeded();
    } catch {
      seeded = false;
    }
    return Response.json({
      ok: true,
      seeded,
      service: "zeropanelverse",
      neon: {
        branch: process.env.NEON_BRANCH ?? null,
        services: {
          postgres: Boolean(process.env.DATABASE_URL),
          auth: Boolean(process.env.NEON_AUTH_BASE_URL),
          aiGateway: Boolean(process.env.NEON_AI_GATEWAY_BASE_URL),
          objectStorage: Boolean(process.env.AWS_ENDPOINT_URL_S3),
          functions: Boolean(process.env.NEON_FUNCTION_HOST_SUFFIX),
          realtime: Boolean(process.env.NEON_REALTIME_URL),
        },
      },
    });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}
