import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { ok: false, error: "SSE stream retired. Use Neon Realtime (/api/messages/live)." },
    { status: 410 }
  );
}
