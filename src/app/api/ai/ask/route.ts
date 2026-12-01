import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { panels, titleNodes, titles } from "@/db/schema";
import { ensureSeeded } from "@/lib/db-init";
import { normalizeLens } from "@/lib/lens-shared";
import { askTitleAI } from "@/lib/ai-gateway";

export async function POST(request: Request) {
  try {
    await ensureSeeded();
    const body = (await request.json().catch(() => ({}))) as {
      titleSlug?: string;
      question?: string;
      level?: string;
      model?: string;
    };

    const titleSlug = typeof body.titleSlug === "string" ? body.titleSlug.trim() : "";
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!titleSlug || question.length < 3 || question.length > 500) {
      return NextResponse.json(
        {
          ok: false,
          error: "Provide titleSlug and a question between 3 and 500 characters.",
        },
        { status: 400 }
      );
    }

    const lens = normalizeLens(body.level, undefined);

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

    const nodes = await db
      .select({
        label: titleNodes.label,
        kind: titleNodes.kind,
        units: titleNodes.units,
        unit: titleNodes.unit,
        chronoOrder: titleNodes.chronoOrder,
        blurb: titleNodes.blurb,
      })
      .from(titleNodes)
      .where(eq(titleNodes.titleId, title.id))
      .orderBy(asc(titleNodes.chronoOrder))
      .limit(6);

    const topPanels = await db
      .select({
        kind: panels.kind,
        headline: panels.headline,
        spoilerFree: panels.spoilerFree,
      })
      .from(panels)
      .where(eq(panels.titleId, title.id))
      .orderBy(desc(panels.createdAt))
      .limit(4);

    const visiblePanels =
      lens.level === "beginner"
        ? topPanels.filter((p) => p.spoilerFree)
        : topPanels;

    const contextSummary = [
      `Name: ${title.name} (${title.format}, ${title.year}, genres: ${title.genres.join(", ")})`,
      title.studio ? `Studio/Author: ${title.studio}` : "",
      title.tagline ? `Tagline: ${title.tagline}` : "",
      `Synopsis: ${title.synopsis}`,
      nodes.length > 0
        ? `Chronology nodes: ${nodes
            .map(
              (n) =>
                `${n.chronoOrder}. ${n.label} [${n.kind}] (${n.units} ${n.unit})`
            )
            .join("; ")}`
        : "",
      visiblePanels.length > 0
        ? `Community panels: ${visiblePanels.map((p) => `[${p.kind}] ${p.headline}`).join("; ")}`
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
      modelId: typeof body.model === "string" ? body.model : undefined,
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
