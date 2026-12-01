import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/security";
import { getRealtime, getRealtimeUrl, hasRealtimeConfig } from "@/lib/realtime";
import {
  buildInboxMessagesLiveQuery,
  buildThreadMessagesLiveQuery,
} from "@/lib/realtime-queries";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Forbidden origin" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    if (!hasRealtimeConfig()) {
      return NextResponse.json(
        { error: "Neon Realtime is not configured." },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      mode?: string;
      partnerId?: number;
    };

    const realtime = getRealtime();
    const realtimeUrl = getRealtimeUrl();

    if (body.mode === "thread") {
      if (
        typeof body.partnerId !== "number" ||
        !Number.isInteger(body.partnerId) ||
        body.partnerId <= 0 ||
        body.partnerId === user.id
      ) {
        return NextResponse.json(
          { error: "Invalid partnerId." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const [partner] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, body.partnerId))
        .limit(1);

      if (!partner) {
        return NextResponse.json(
          { error: "Partner not found." },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      const sealedThread = await realtime.seal({
        query: buildThreadMessagesLiveQuery(user.id, partner.id),
      });

      return NextResponse.json(
        {
          ok: true,
          mode: "thread",
          userId: user.id,
          realtimeUrl,
          sealedQuery: sealedThread,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const sealedInbox = await realtime.seal({
      query: buildInboxMessagesLiveQuery(user.id),
    });

    return NextResponse.json(
      {
        ok: true,
        mode: "inbox",
        userId: user.id,
        realtimeUrl,
        sealedQuery: sealedInbox,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("Realtime seal error:", err);
    return NextResponse.json(
      { error: "Failed to seal Neon Realtime live query." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
