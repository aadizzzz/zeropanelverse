import { NextResponse } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { panels, titleNodes, titles } from "@/db/schema";
import { askTitleAI } from "@/lib/ai-gateway";
import { getCurrentUser } from "@/lib/auth";
import { ensureSeeded } from "@/lib/db-init";
import { getLens } from "@/lib/lens";
import { hasOpenAccess } from "@/lib/lens-shared";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/security";

const askSchema = z.object({
  titleSlug: z.string().trim().min(1).max(120),
  question: z.string().trim().min(3).max(500),
  model: z.string().trim().max(80).optional(),
});

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin" }, { status: 403 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { ok: false, error: "Please log in to ask Archive AI." },
        { status: 401 }
      );
    }

    const rate = await consumeRateLimit({
      key: `ai:ask:user:${user.id}`,
      limit: 12,
      windowSeconds: 900,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: `Rate limit reached. Please wait ${rate.retryAfterSec}s before asking again.`,
        },
        { status: 429 }
      );
    }

    await ensureSeeded();
    const rawBody = await request.json().catch(() => null);
    const parsed = askSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Provide titleSlug and a question between 3 and 500 characters.",
        },
        { status: 400 }
      );
    }

    const { titleSlug, question, model } = parsed.data;
    const lens = await getLens(user);
    const openAccess = hasOpenAccess(lens);

    const [title] = await db
      .select({
        id: titles.id,
        slug: titles.slug,
        name: titles.name,
        format: titles.format,
        tagline: titles.tagline,
        year: titles.year,
        episodes: titles.episodes,
        chapters: titles.chapters,
        studio: titles.studio,
        genres: titles.genres,
        synopsis: titles.synopsis,
      })
      .from(titles)
      .where(eq(titles.slug, titleSlug))
      .limit(1);

    if (!title) {
      return NextResponse.json({ ok: false, error: "Title not found." }, { status: 404 });
    }

    const [nodes, topPanels] = await Promise.all([
      db
        .select({
          label: titleNodes.label,
          kind: titleNodes.kind,
          units: titleNodes.units,
          unit: titleNodes.unit,
          chronoOrder: titleNodes.chronoOrder,
        })
        .from(titleNodes)
        .where(eq(titleNodes.titleId, title.id))
        .orderBy(asc(titleNodes.chronoOrder))
        .limit(6),
      db
        .select({
          kind: panels.kind,
          room: panels.room,
          headline: panels.headline,
          spoilerFree: panels.spoilerFree,
        })
        .from(panels)
        .where(
          openAccess
            ? eq(panels.titleId, title.id)
            : and(
                eq(panels.titleId, title.id),
                eq(panels.room, "lounge"),
                eq(panels.spoilerFree, true)
              )
        )
        .orderBy(desc(panels.createdAt))
        .limit(4),
    ]);

    const contextSummary = [
      `Name: ${title.name} (${title.format}, ${title.year}, genres: ${title.genres.join(", ")})`,
      title.studio ? `Studio/Author: ${title.studio}` : "",
      title.tagline ? `Tagline: ${title.tagline}` : "",
      `Synopsis: ${title.synopsis}`,
      nodes.length > 0
        ? `Chronology nodes: ${nodes
            .map((n) => `${n.chronoOrder}. ${n.label} [${n.kind}] (${n.units} ${n.unit})`)
            .join("; ")}`
        : "",
      topPanels.length > 0
        ? `Community panels: ${topPanels.map((p) => `[${p.kind}] ${p.headline}`).join("; ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const aiRes = await askTitleAI({
      titleName: title.name,
      titleSlug: title.slug,
      question,
      level: lens.level,
      contextSummary,
      modelId: model,
    });

    return NextResponse.json(aiRes, { status: aiRes.status });
  } catch (err) {
    console.error("AI ask route error:", err);
    return NextResponse.json(
      { ok: false, error: "Internal AI Gateway route failure." },
      { status: 500 }
    );
  }
}
