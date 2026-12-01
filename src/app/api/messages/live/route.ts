import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getRealtime, getRealtimeUrl, hasRealtimeConfig } from "@/lib/realtime";
import {
  buildInboxMessagesLiveQuery,
  buildThreadMessagesLiveQuery,
} from "@/lib/realtime-queries";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!hasRealtimeConfig()) {
      return NextResponse.json(
        { error: "Neon Realtime is not configured." },
        { status: 503 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      mode?: string;
      partnerId?: number;
    };

    const realtime = getRealtime();
    const realtimeUrl = getRealtimeUrl();

    if (body.mode === "thread" && typeof body.partnerId === "number" && body.partnerId > 0) {
      const [partner] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, body.partnerId))
        .limit(1);

      if (!partner) {
        return NextResponse.json({ error: "Partner not found." }, { status: 404 });
      }

      const sealedThread = await realtime.seal({
        query: buildThreadMessagesLiveQuery(user.id, partner.id),
      });

      return NextResponse.json({
        ok: true,
        mode: "thread",
        realtimeUrl,
        sealedQuery: sealedThread,
      });
    }

    const sealedInbox = await realtime.seal({
      query: buildInboxMessagesLiveQuery(user.id),
    });

    return NextResponse.json({
      ok: true,
      mode: "inbox",
      realtimeUrl,
      sealedQuery: sealedInbox,
    });
  } catch (err) {
    console.error("Realtime seal error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to seal Neon Realtime live query.",
      },
      { status: 500 }
    );
  }
}
