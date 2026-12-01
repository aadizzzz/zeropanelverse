import { and, desc, eq, sql, ilike, or, asc } from "drizzle-orm";
import { db } from "@/db";
import { panels, titles, titleNodes, users, watchlist } from "@/db/schema";
import { getCurrentUser, toPublicSelfUser } from "@/lib/auth";
import { getLens } from "@/lib/lens";
import { canSee, hasOpenAccess } from "@/lib/lens-shared";
import { escapeLikePattern, isSameOriginRequest } from "@/lib/security";
import * as actions from "@/lib/actions";

export const dynamic = "force-dynamic";
function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const view = params.get("view");
  const user = await getCurrentUser();
  const lens = await getLens(user);
  if (view === "catalog" || view === "timeline") {
    const pageSize = 36;
    const offset = Math.max(0, Math.min(100000, Number.parseInt(params.get("offset") || "0", 10) || 0));
    const format = params.get("format");
    const q = params.get("q")?.trim().slice(0, 64);
    const like = "%" + escapeLikePattern(q || "") + "%";
    const rows = await db.select({slug:titles.slug,name:titles.name,format:titles.format,year:titles.year,
      rating:titles.rating,accent:titles.accent,glyph:titles.glyph,posterUrl:titles.posterUrl}).from(titles)
      .where(and(format==="anime" || format==="manga" || format==="manhwa" ? eq(titles.format,format) : undefined,
        q ? or(ilike(titles.name,like),ilike(titles.altName,like),ilike(titles.studio,like)) : undefined))
      .orderBy(view==="timeline"?asc(titles.year):desc(titles.popularity),asc(titles.id)).limit(pageSize+1).offset(offset);
    return json({titles:rows.slice(0,pageSize),hasMore:rows.length>pageSize});
  }
  if (view === "session") {
    const saved = user ? await db.select({ slug:titles.slug, name:titles.name, status:watchlist.status })
      .from(watchlist).innerJoin(titles,eq(titles.id,watchlist.titleId)).where(eq(watchlist.userId,user.id)).orderBy(desc(watchlist.createdAt)) : [];
    return json({user:user ? toPublicSelfUser(user) : null, lens, saved});
  }
  if (view === "panels") {
    const slug = params.get("slug");
    const rows = await db.select({id:panels.id, kind:panels.kind, headline:panels.headline, body:panels.body, grade:panels.spoilerGrade,
      author:users.displayName, authorId:users.id, title:titles.name, slug:titles.slug, score:sql<number>`(select coalesce(sum(v.value),0)::int from panel_votes v where v.panel_id = ${panels.id})`})
      .from(panels).innerJoin(titles,eq(titles.id,panels.titleId)).innerJoin(users,eq(users.id,panels.userId))
      .where(and(slug ? eq(titles.slug,slug) : undefined, hasOpenAccess(lens) ? undefined : eq(panels.room,"lounge")))
      .orderBy(desc(panels.createdAt),desc(panels.id)).limit(60);
    return json({panels:rows.map(row=>canSee(lens,row.grade)?row:{...row,headline:"Spoiler hidden",body:"Your reading lens hides this panel."})});
  }
  if (view === "title") {
    const [row] = await db.select().from(titles).where(eq(titles.slug,params.get("slug") || "")).limit(1);
    if (!row) return json({error:"Title unavailable."},404);
    const {tiers,...title}=row;
    const tier=tiers[lens.level];
    const nodes=await db.select({label:titleNodes.label,year:titleNodes.year,kind:titleNodes.kind,order:titleNodes.releaseOrder})
      .from(titleNodes).where(eq(titleNodes.titleId,row.id)).orderBy(titleNodes.releaseOrder);
    return json({title,nodes,guide:canSee(lens,tier.spoilerLevel)?tier.summary:null,lens});
  }
  return json({error:"Unknown view"},400);
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request) || !request.headers.get("content-type")?.startsWith("application/json")) return json({error:"Invalid request"},403);
  const body = await request.json().catch(()=>null);
  if (!body || typeof body !== "object") return json({error:"Invalid data"},400);
  const form = new FormData();
  for (const [key,value] of Object.entries(body)) {
    if (typeof value==="string" || typeof value==="number") form.set(key,String(value));
  }
  const prev={ok:false};
  try {
    switch (body.action) {
      case "login": return json(await actions.loginAction(prev,form));
      case "signup": return json(await actions.signupAction(prev,form));
      case "verify": return json(await actions.verifyEmailOtpAction(prev,form));
      case "resend": return json(await actions.resendVerificationOtpAction(String(body.email)));
      case "logout": await actions.logoutAction(); return json({ok:true});
      case "profile": return json(await actions.updateProfileAction(prev,form));
      case "watchlist": return json(await actions.watchlistAction(Number(body.titleId),String(body.status)));
      case "panel": return json(await actions.createPanelAction(prev,form));
      case "vote": return json(await actions.votePanelAction(Number(body.panelId),1));
      case "follow": return json(await actions.followUserAction(Number(body.userId)));
      case "waitlist": return json(await actions.joinWaitlistAction(prev,form));
      case "lens": return json(await actions.setLensAction(String(body.level),String(body.spoilers)));
      default: return json({error:"Unknown action"},400);
    }
  } catch (error) {
    // The same sign-in actions redirect browsers after setting their session cookies.
    if (error && typeof error==="object" && "digest" in error && String(error.digest).startsWith("NEXT_REDIRECT;")) return json({ok:true});
    throw error;
  }
}
