import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSignedStorageUrl } from "@/lib/storage";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> }
) {
  const { username } = await params;
  const rows = await db
    .select({
      username: users.username,
      avatarKey: users.avatarKey,
    })
    .from(users)
    .where(sql`lower(${users.username}) = ${username.toLowerCase()}`)
    .limit(1);

  const row = rows[0];
  if (!row || !row.avatarKey) {
    return NextResponse.json({ error: "No stored avatar for user." }, { status: 404 });
  }

  const url = await getSignedStorageUrl(row.avatarKey, 3600);
  if (!url) {
    return NextResponse.json(
      { error: "Could not sign avatar URL from Neon Object Storage." },
      { status: 503 }
    );
  }

  const format = new URL(request.url).searchParams.get("format");
  if (format === "json") {
    return NextResponse.json({
      ok: true,
      username: row.username,
      key: row.avatarKey,
      url,
    });
  }

  return NextResponse.redirect(url, 302);
}
