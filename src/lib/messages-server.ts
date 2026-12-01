import { and, asc, desc, eq, ilike, inArray, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  directMessages,
  titles,
  userBlocks,
  users,
  type ExperienceLevel,
} from "@/db/schema";
import { consumeRateLimit } from "@/lib/rate-limit";
import {
  INBOX_MESSAGE_LIMIT,
  THREAD_MESSAGE_LIMIT,
  type LiveDirectMessageRow,
} from "@/lib/realtime-queries";
import { escapeLikePattern } from "@/lib/security";
import { avatarUrlForUser } from "@/lib/storage";

export interface PartnerSummary {
  id: number;
  username: string;
  displayName: string;
  experienceLevel: ExperienceLevel;
  avatarGlyph: string;
  avatarUrl: string | null;
}

export interface TitleCardSummary {
  slug: string;
  name: string;
  accent: string;
  accentSoft: string;
  format: string;
  glyph: string;
  texture: string;
  year: number;
  rating: number;
}

export interface ThreadMessageDto {
  id: number;
  senderId: number;
  receiverId: number;
  content: string;
  titleSlug: string | null;
  read: boolean;
  createdAt: string;
  titleCard?: TitleCardSummary | null;
}

export interface ConversationSummaryDto {
  partner: PartnerSummary;
  lastMessage: string;
  lastMessageAt: string;
  isOutgoing: boolean;
  unreadCount: number;
}

const MAX_MESSAGE_LENGTH = 2000;

function toPartnerSummary(row: {
  id: number;
  username: string;
  displayName: string;
  experienceLevel: ExperienceLevel;
  avatarGlyph: string;
  avatarKey: string | null;
}): PartnerSummary {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    experienceLevel: row.experienceLevel,
    avatarGlyph: row.avatarGlyph,
    avatarUrl: avatarUrlForUser(row.username, row.avatarKey),
  };
}

const partnerColumns = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
  experienceLevel: users.experienceLevel,
  avatarGlyph: users.avatarGlyph,
  avatarKey: users.avatarKey,
};

const titleCardColumns = {
  slug: titles.slug,
  name: titles.name,
  accent: titles.accent,
  accentSoft: titles.accentSoft,
  format: titles.format,
  glyph: titles.glyph,
  texture: titles.texture,
  year: titles.year,
  rating: titles.rating,
};

export async function getBlockStatus(
  userId: number,
  partnerId: number
): Promise<{ isBlockedByMe: boolean; hasBlockedMe: boolean }> {
  const rows = await db
    .select({
      blockerId: userBlocks.blockerId,
      blockedId: userBlocks.blockedId,
    })
    .from(userBlocks)
    .where(
      or(
        and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, partnerId)),
        and(eq(userBlocks.blockerId, partnerId), eq(userBlocks.blockedId, userId))
      )
    );

  return {
    isBlockedByMe: rows.some((r) => r.blockerId === userId && r.blockedId === partnerId),
    hasBlockedMe: rows.some((r) => r.blockerId === partnerId && r.blockedId === userId),
  };
}

export async function toggleUserBlock(
  userId: number,
  targetUserId: number,
  block?: boolean
): Promise<{ blocked: boolean }> {
  if (userId === targetUserId) {
    return { blocked: false };
  }

  const existing = await db
    .select({ id: userBlocks.id })
    .from(userBlocks)
    .where(and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, targetUserId)))
    .limit(1);

  const shouldBlock = typeof block === "boolean" ? block : existing.length === 0;
  if (shouldBlock) {
    if (existing.length === 0) {
      await db
        .insert(userBlocks)
        .values({ blockerId: userId, blockedId: targetUserId })
        .onConflictDoNothing();
    }
    return { blocked: true };
  }

  await db
    .delete(userBlocks)
    .where(and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, targetUserId)));
  return { blocked: false };
}

export async function loadPartnerByIdentifier(
  identifier: string
): Promise<PartnerSummary | null> {
  const trimmed = identifier.trim();
  if (!trimmed) return null;

  const isNumericId = /^\d+$/.test(trimmed);
  const rows = await db
    .select(partnerColumns)
    .from(users)
    .where(
      isNumericId
        ? eq(users.id, Number.parseInt(trimmed, 10))
        : sql`lower(${users.username}) = ${trimmed.toLowerCase()}`
    )
    .limit(1);

  return rows[0] ? toPartnerSummary(rows[0]) : null;
}

export async function loadPartnersByIds(
  currentUserId: number,
  ids: number[]
): Promise<PartnerSummary[]> {
  const cleanIds = [...new Set(ids)].filter(
    (id) => Number.isInteger(id) && id > 0 && id !== currentUserId
  );
  if (cleanIds.length === 0) return [];

  const rows = await db
    .select(partnerColumns)
    .from(users)
    .where(inArray(users.id, cleanIds.slice(0, 50)));

  return rows.map(toPartnerSummary);
}

export async function searchMessagePartners(
  currentUserId: number,
  rawQuery: string,
  limit = 20
): Promise<PartnerSummary[]> {
  const clean = rawQuery.trim().replace(/^@/, "");
  if (!clean) return [];

  const like = `%${escapeLikePattern(clean.slice(0, 64))}%`;
  const rows = await db
    .select(partnerColumns)
    .from(users)
    .where(
      and(
        ne(users.id, currentUserId),
        or(ilike(users.username, like), ilike(users.displayName, like))
      )
    )
    .orderBy(asc(users.displayName))
    .limit(limit);

  return rows.map(toPartnerSummary);
}

export async function loadThreadMessages(
  userId: number,
  partnerId: number,
  options: boolean | { markRead?: boolean; beforeId?: number } = false
): Promise<{
  messages: ThreadMessageDto[];
  liveRows: LiveDirectMessageRow[];
  hasMore: boolean;
  isBlockedByMe: boolean;
  hasBlockedMe: boolean;
}> {
  const markRead = typeof options === "boolean" ? options : Boolean(options.markRead);
  const beforeId =
    typeof options === "object" &&
    typeof options.beforeId === "number" &&
    Number.isInteger(options.beforeId) &&
    options.beforeId > 0
      ? options.beforeId
      : null;

  const baseThreadCond = or(
    and(eq(directMessages.senderId, userId), eq(directMessages.receiverId, partnerId)),
    and(eq(directMessages.senderId, partnerId), eq(directMessages.receiverId, userId))
  );

  const [rawRows, blockStatus] = await Promise.all([
    db
      .select({
        id: directMessages.id,
        senderId: directMessages.senderId,
        receiverId: directMessages.receiverId,
        content: directMessages.content,
        titleSlug: directMessages.titleSlug,
        read: directMessages.read,
        createdAt: directMessages.createdAt,
      })
      .from(directMessages)
      .where(beforeId ? and(baseThreadCond, lt(directMessages.id, beforeId)) : baseThreadCond)
      .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
      .limit(THREAD_MESSAGE_LIMIT + 1),
    getBlockStatus(userId, partnerId),
  ]);

  const hasMore = rawRows.length > THREAD_MESSAGE_LIMIT;
  const pageRows = hasMore ? rawRows.slice(0, THREAD_MESSAGE_LIMIT) : rawRows;
  const rows = [...pageRows].reverse();

  const titleSlugs = [
    ...new Set(rows.map((m) => m.titleSlug).filter((s): s is string => Boolean(s))),
  ];
  const titleMap = new Map<string, TitleCardSummary>();

  if (titleSlugs.length > 0) {
    const tRows = await db
      .select(titleCardColumns)
      .from(titles)
      .where(inArray(titles.slug, titleSlugs));
    for (const t of tRows) {
      titleMap.set(t.slug, t);
    }
  }

  if (markRead) {
    await markConversationRead(userId, partnerId);
  }

  const messages: ThreadMessageDto[] = rows.map((m) => ({
    id: m.id,
    senderId: m.senderId,
    receiverId: m.receiverId,
    content: m.content,
    titleSlug: m.titleSlug,
    read: m.senderId === partnerId && markRead ? true : m.read,
    createdAt: m.createdAt.toISOString(),
    titleCard: m.titleSlug ? titleMap.get(m.titleSlug) ?? null : null,
  }));

  const toLiveRow = (m: (typeof rows)[number]): LiveDirectMessageRow => ({
    id: m.id,
    sender_id: m.senderId,
    receiver_id: m.receiverId,
    content: m.content,
    title_slug: m.titleSlug,
    read: m.read,
    created_at: m.createdAt,
  });

  return {
    messages,
    liveRows: rows.map(toLiveRow),
    hasMore,
    ...blockStatus,
  };
}

export async function loadInboxSnapshot(userId: number): Promise<{
  totalUnread: number;
  conversations: ConversationSummaryDto[];
  allUsers: PartnerSummary[];
  liveInboxRows: LiveDirectMessageRow[];
}> {
  const [latestRes, unreadRes, recentLiveRows, directoryUsers] = await Promise.all([
    db.execute<{
      partner_id: number;
      content: string;
      created_at: Date | string;
      sender_id: number;
    }>(sql`
      SELECT DISTINCT ON (partner_id)
        partner_id,
        content,
        created_at,
        sender_id
      FROM (
        SELECT
          CASE WHEN sender_id = ${userId} THEN receiver_id ELSE sender_id END AS partner_id,
          content,
          created_at,
          sender_id,
          id
        FROM public.direct_messages
        WHERE sender_id = ${userId} OR receiver_id = ${userId}
      ) sub
      ORDER BY partner_id, created_at DESC, id DESC
      LIMIT 60
    `),
    db.execute<{ partner_id: number; unread_count: number }>(sql`
      SELECT sender_id AS partner_id, count(*)::int AS unread_count
      FROM public.direct_messages
      WHERE receiver_id = ${userId} AND read = false
      GROUP BY sender_id
    `),
    db
      .select({
        id: directMessages.id,
        senderId: directMessages.senderId,
        receiverId: directMessages.receiverId,
        content: directMessages.content,
        titleSlug: directMessages.titleSlug,
        read: directMessages.read,
        createdAt: directMessages.createdAt,
      })
      .from(directMessages)
      .where(
        or(eq(directMessages.senderId, userId), eq(directMessages.receiverId, userId))
      )
      .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
      .limit(INBOX_MESSAGE_LIMIT),
    db
      .select(partnerColumns)
      .from(users)
      .where(ne(users.id, userId))
      .orderBy(asc(users.displayName))
      .limit(40),
  ]);

  const unreadMap = new Map<number, number>();
  let totalUnread = 0;
  for (const row of unreadRes.rows) {
    unreadMap.set(row.partner_id, row.unread_count);
    totalUnread += row.unread_count;
  }

  const allPartnerIds = latestRes.rows.map((r) => r.partner_id);
  const directoryMap = new Map<number, PartnerSummary>();
  for (const u of directoryUsers) {
    directoryMap.set(u.id, toPartnerSummary(u));
  }

  const missingPartnerIds = allPartnerIds.filter((id) => !directoryMap.has(id));
  if (missingPartnerIds.length > 0) {
    const extraPartners = await loadPartnersByIds(userId, missingPartnerIds);
    for (const p of extraPartners) {
      directoryMap.set(p.id, p);
    }
  }

  const conversations: ConversationSummaryDto[] = [];
  for (const row of latestRes.rows) {
    const partner = directoryMap.get(row.partner_id);
    if (!partner) continue;
    const createdIso =
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString();

    conversations.push({
      partner,
      lastMessage: row.content,
      lastMessageAt: createdIso,
      isOutgoing: row.sender_id === userId,
      unreadCount: unreadMap.get(row.partner_id) ?? 0,
    });
  }

  conversations.sort(
    (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
  );

  return {
    totalUnread,
    conversations,
    allUsers: directoryUsers.map(toPartnerSummary),
    liveInboxRows: recentLiveRows.map((m) => ({
      id: m.id,
      sender_id: m.senderId,
      receiver_id: m.receiverId,
      content: m.content,
      title_slug: m.titleSlug,
      read: m.read,
      created_at: m.createdAt,
    })),
  };
}

export async function markConversationRead(
  userId: number,
  partnerId: number
): Promise<{ updatedCount: number; txid: string }> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(directMessages)
      .set({ read: true })
      .where(
        and(
          eq(directMessages.senderId, partnerId),
          eq(directMessages.receiverId, userId),
          eq(directMessages.read, false)
        )
      )
      .returning({ id: directMessages.id });

    const txRes = await tx.execute<{ txid: string }>(
      sql`SELECT pg_current_xact_id()::text AS txid`
    );
    const txid = txRes.rows[0]?.txid ?? "0";
    return { updatedCount: updated.length, txid };
  });
}

const sendMessageSchema = z.object({
  receiverId: z.number().int().positive(),
  content: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(MAX_MESSAGE_LENGTH, `Message must be <= ${MAX_MESSAGE_LENGTH} characters`),
  titleSlug: z.string().trim().max(120).optional().nullable(),
});

export async function createDirectMessage(
  senderId: number,
  rawBody: unknown
): Promise<
  | { ok: true; txid: string; message: ThreadMessageDto }
  | { ok: false; status: number; error: string }
> {
  const rate = await consumeRateLimit({
    key: `dm:${senderId}`,
    limit: 20,
    windowSeconds: 30,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      status: 429,
      error: "You are sending messages too fast. Please wait a few seconds.",
    };
  }

  const parsed = sendMessageSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message || "Invalid message payload",
    };
  }

  const { receiverId, content, titleSlug } = parsed.data;
  if (receiverId === senderId) {
    return { ok: false, status: 400, error: "Cannot message yourself" };
  }

  const [receiverRows, blockStatus] = await Promise.all([
    db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, receiverId))
      .limit(1),
    getBlockStatus(senderId, receiverId),
  ]);

  if (receiverRows.length === 0) {
    return { ok: false, status: 404, error: "Recipient not found" };
  }
  if (blockStatus.isBlockedByMe || blockStatus.hasBlockedMe) {
    return {
      ok: false,
      status: 403,
      error: "Direct messages with this user are blocked.",
    };
  }

  let validatedTitleSlug: string | null = null;
  let titleCard: TitleCardSummary | null = null;

  if (titleSlug) {
    const tRows = await db
      .select(titleCardColumns)
      .from(titles)
      .where(eq(titles.slug, titleSlug))
      .limit(1);
    if (tRows[0]) {
      validatedTitleSlug = tRows[0].slug;
      titleCard = tRows[0];
    }
  }

  const { inserted, txid } = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(directMessages)
      .values({
        senderId,
        receiverId,
        content,
        titleSlug: validatedTitleSlug,
        read: false,
      })
      .returning();

    const txRes = await tx.execute<{ txid: string }>(
      sql`SELECT pg_current_xact_id()::text AS txid`
    );

    return {
      inserted: row,
      txid: txRes.rows[0]?.txid ?? "0",
    };
  });

  const message: ThreadMessageDto = {
    id: inserted.id,
    senderId: inserted.senderId,
    receiverId: inserted.receiverId,
    content: inserted.content,
    titleSlug: inserted.titleSlug,
    read: inserted.read,
    createdAt: inserted.createdAt.toISOString(),
    titleCard,
  };

  return { ok: true, txid, message };
}
