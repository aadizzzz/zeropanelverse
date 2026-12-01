import Link from "next/link";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { titles } from "@/db/schema";
import { getCurrentUser, toPublicSelfUser } from "@/lib/auth";
import { ensureSeeded } from "@/lib/db-init";
import {
  loadInboxSnapshot,
  loadPartnerByIdentifier,
  loadThreadMessages,
} from "@/lib/messages-server";
import { getRealtime, hasRealtimeConfig } from "@/lib/realtime";
import {
  buildInboxMessagesLiveQuery,
  buildThreadMessagesLiveQuery,
  type LiveDirectMessageRow,
} from "@/lib/realtime-queries";
import { Messenger } from "@/components/Messenger";
import { DmPlaneIcon } from "@/components/icons/ZeroIcons";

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
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="panel grain p-8 sm:p-12">
          <div className="display mx-auto grid h-20 w-20 place-items-center rounded-full border border-line bg-black/40 text-paper">
            <DmPlaneIcon size={32} />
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

  const realtimeEnabled = hasRealtimeConfig();

  const [titleRows, initialPartner] = await Promise.all([
    db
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
      .orderBy(asc(titles.name))
      .catch(async () => {
        const { seedTitles } = await import("@/lib/seed-data");
        return seedTitles.map((t) => ({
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
      }),
    params.with ? loadPartnerByIdentifier(params.with).catch(() => null) : Promise.resolve(null),
  ]);

  // Mark initial thread read BEFORE loading inbox snapshot so unread counts stay consistent
  const initialThreadData = initialPartner
    ? await loadThreadMessages(user.id, initialPartner.id, { markRead: true }).catch(() => ({
        messages: [],
        liveRows: [] as LiveDirectMessageRow[],
        hasMore: false,
        isBlockedByMe: false,
        hasBlockedMe: false,
      }))
    : null;

  const inboxSnapshot = await loadInboxSnapshot(user.id).catch(() => ({
    totalUnread: 0,
    conversations: [],
    allUsers: [],
    liveInboxRows: [] as LiveDirectMessageRow[],
  }));

  let initialSealedInbox: unknown = null;
  let initialSealedThread: unknown = null;

  if (realtimeEnabled) {
    try {
      const realtime = getRealtime();
      const [sealedInbox, sealedThread] = await Promise.all([
        realtime.seal({ query: buildInboxMessagesLiveQuery(user.id) }),
        initialPartner
          ? realtime.seal({ query: buildThreadMessagesLiveQuery(user.id, initialPartner.id) })
          : Promise.resolve(null),
      ]);
      initialSealedInbox = sealedInbox;
      initialSealedThread = sealedThread;
    } catch {
      // Fall back cleanly to client seal endpoint (/api/messages/live)
    }
  }

  return (
    <Messenger
      currentUser={toPublicSelfUser(user)}
      initialWithUsername={params.with}
      availableTitles={titleRows}
      realtimeEnabled={realtimeEnabled}
      initialSealedInbox={initialSealedInbox}
      initialSealedThread={initialSealedThread}
      initialPartner={initialPartner}
      initialConversations={inboxSnapshot.conversations}
      initialUsers={inboxSnapshot.allUsers}
      initialMessages={initialThreadData?.messages ?? []}
      initialHasMore={initialThreadData?.hasMore ?? false}
      initialIsBlockedByMe={initialThreadData?.isBlockedByMe ?? false}
      initialHasBlockedMe={initialThreadData?.hasBlockedMe ?? false}
      initialInboxLiveRows={inboxSnapshot.liveInboxRows}
      initialThreadLiveRows={initialThreadData?.liveRows ?? null}
    />
  );
}
