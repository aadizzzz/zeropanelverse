import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { titles, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ensureSeeded } from "@/lib/db-init";
import { getRealtime, hasRealtimeConfig } from "@/lib/realtime";
import {
  buildInboxMessagesLiveQuery,
  buildThreadMessagesLiveQuery,
} from "@/lib/realtime-queries";
import { Messenger } from "@/components/Messenger";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Direct Messages — ZeroPanelVerse",
  description: "Connect and chat with other anime and manga panelists in real time.",
};

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ with?: string }>;
}) {
  await ensureSeeded();
  const user = await getCurrentUser();
  const params = await searchParams;

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="panel grain p-8 sm:p-12">
          <div className="display mx-auto grid h-20 w-20 place-items-center rounded-full border border-line bg-black/40 text-4xl">
            ✈️
          </div>
          <h1 className="display mt-6 text-3xl text-paper">Direct Messages</h1>
          <p className="mt-3 text-sm leading-relaxed text-dim">
            Connect directly with fellow readers, debate controversial panels, share spoiler-safe
            routes, and recommend titles in real-time.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link
              href="/login?next=/messages"
              className="mono rounded bg-paper px-6 py-2.5 text-xs font-semibold text-ink transition-opacity hover:opacity-85"
            >
              Log in to Chat
            </Link>
            <Link
              href="/signup?next=/messages"
              className="mono rounded border border-line px-6 py-2.5 text-xs text-paper transition-colors hover:border-paper"
            >
              Create Account
            </Link>
          </div>

          <div className="mt-8 border-t border-line/60 pt-6">
            <p className="mono text-[10px] text-mute">
              Featured community profiles:{" "}
              <Link href="/u/panelnewbie" className="text-paper underline">
                @panelnewbie
              </Link>
              ,{" "}
              <Link href="/u/midwatch_mira" className="text-paper underline">
                @midwatch_mira
              </Link>
              ,{" "}
              <Link href="/u/archivist_k" className="text-paper underline">
                @archivist_k
              </Link>
            </p>
          </div>
        </div>
      </div>
    );
  }

  let titleRows: any[] = [];
  try {
    titleRows = await db
      .select({
        slug: titles.slug,
        name: titles.name,
        format: titles.format,
        accent: titles.accent,
        accentSoft: titles.accentSoft,
        glyph: titles.glyph,
        texture: titles.texture,
        year: titles.year,
        rating: titles.rating,
      })
      .from(titles)
      .orderBy(asc(titles.name));
  } catch {
    const { seedTitles } = await import("@/lib/seed-data");
    titleRows = seedTitles.map((t) => ({
      slug: t.slug,
      name: t.name,
      format: t.format,
      accent: t.accent,
      accentSoft: t.accentSoft,
      glyph: t.glyph,
      texture: t.texture,
      year: t.year,
      rating: t.rating,
    }));
  }

  let initialSealedInbox: unknown = null;
  let initialSealedThread: unknown = null;
  let initialPartnerId: number | null = null;
  const realtimeEnabled = hasRealtimeConfig();

  if (realtimeEnabled) {
    try {
      const realtime = getRealtime();
      initialSealedInbox = await realtime.seal({
        query: buildInboxMessagesLiveQuery(user.id),
      });

      if (params.with) {
        const cleanWith = (
          params.with.startsWith("@") ? params.with.slice(1) : params.with
        ).toLowerCase();
        const partnerRows = await db
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.username}) = ${cleanWith}`)
          .limit(1);

        if (partnerRows[0]) {
          initialPartnerId = partnerRows[0].id;
          initialSealedThread = await realtime.seal({
            query: buildThreadMessagesLiveQuery(user.id, partnerRows[0].id),
          });
        }
      }
    } catch {
      // Fall back to client live query fetch via /api/messages/live
    }
  }

  return (
    <Messenger
      currentUser={user}
      initialWithUsername={params.with}
      availableTitles={titleRows}
      realtimeEnabled={realtimeEnabled}
      initialSealedInbox={initialSealedInbox}
      initialSealedThread={initialSealedThread}
      initialPartnerId={initialPartnerId}
    />
  );
}
