import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { downloadStorageObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ username: string }> }
) {
  const { username } = await params;
  const cleanUsername = username.trim().toLowerCase();
  if (!/^[a-z0-9_]{1,32}$/.test(cleanUsername)) {
    return NextResponse.json({ error: "Avatar not found." }, { status: 404 });
  }

  const rows = await db
    .select({
      avatarKey: users.avatarKey,
    })
    .from(users)
    .where(sql`lower(${users.username}) = ${cleanUsername}`)
    .limit(1);

  const row = rows[0];
  if (!row || !row.avatarKey) {
    return NextResponse.json({ error: "No stored avatar for user." }, { status: 404 });
  }

  const stored = await downloadStorageObject(row.avatarKey);
  if (!stored) {
    return NextResponse.json({ error: "Avatar unavailable." }, { status: 404 });
  }

  const headers = new Headers({
    "Content-Type": stored.contentType,
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
    "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
  if (Number.isFinite(stored.size) && stored.size > 0) {
    headers.set("Content-Length", String(stored.size));
  }
  if (stored.etag) {
    headers.set("ETag", stored.etag);
  }

  return new NextResponse(stored.body, {
    status: 200,
    headers,
  });
}
