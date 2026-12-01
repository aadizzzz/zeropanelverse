import { NextResponse } from "next/server";
import { pool } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { getLens } from "@/lib/lens";
import { hasOpenAccess } from "@/lib/lens-shared";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({}, { status: 401, headers });
  const lens = await getLens(user);
  const result = await pool.query(`
    WITH activity AS (
      SELECT 'like' AS kind, v.id, v.created_at, v.user_id AS actor, p.title_id
      FROM panel_votes v JOIN panels p ON p.id = v.panel_id
      WHERE p.user_id = $1 AND v.user_id <> $1 AND v.value > 0
      UNION ALL
      SELECT 'post', p.id, p.created_at, p.user_id, p.title_id
      FROM follows f JOIN panels p ON p.user_id = f.following_id
      WHERE f.follower_id = $1 AND p.user_id <> $1 AND p.created_at >= f.created_at
        AND ($2::boolean OR p.room = 'lounge')
    )
    SELECT a.kind, a.kind || '-' || a.id AS id, a.created_at AS "createdAt",
           u.display_name AS actor, t.slug, t.name AS title
    FROM activity a JOIN users u ON u.id = a.actor JOIN titles t ON t.id = a.title_id
    WHERE NOT EXISTS (SELECT 1 FROM user_blocks b
      WHERE (b.blocker_id = $1 AND b.blocked_id = a.actor)
         OR (b.blocked_id = $1 AND b.blocker_id = a.actor))
    ORDER BY a.created_at DESC, a.kind, a.id DESC LIMIT 40
  `, [user.id, hasOpenAccess(lens)]);
  return NextResponse.json({ userId: user.id, events: result.rows }, { headers });
}
