import { and, asc, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { directMessages, titles, users, type ExperienceLevel } from "@/db/schema";
import { broadcastMessage, type LiveMessagePayload } from "@/lib/message-bus";
import {
  INBOX_MESSAGE_LIMIT,
  THREAD_MESSAGE_LIMIT,
  type LiveDirectMessageRow,
} from "@/lib/realtime-queries";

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
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_MESSAGES = 25;

declare global {
  var __dmRateBuckets: Map<number, number[]> | undefined;
}

function getRateBuckets(): Map<number, number[]> {
  if (!globalThis.__dmRateBuckets) {
    globalThis.__dmRateBuckets = new Map<number, number[]>();
  }
  return globalThis.__dmRateBuckets;
}

/**
 * Checks per-user burst rate limit for sending direct messages.
 */
export function allowMessageSend(userId: number): boolean {
  const buckets = getRateBuckets();
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (buckets.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_MAX_MESSAGES) {
    buckets.set(userId, recent);
    return false;
  }
  recent.push(now);
  buckets.set(userId, recent);

  if (buckets.size > 500) {
    for (const [uid, times] of buckets.entries()) {
      if (times.length === 0 || times[times.length - 1] <= cutoff) {
        buckets.delete(uid);
      }
    }
  }
  return true;
}

/**
 * Verifies mutating API requests originate from the same host when Origin or Sec-Fetch-Site headers exist.
 */
export function isSameOriginRequest(req: Request): boolean {
  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite.toLowerCase() === "cross-site") {
    return false;
  }

  const origin = req.headers.get("origin");
  if (!origin) return true;

  const expectedHost = (
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();

  if (!expectedHost) return true;

  try {
    return new URL(origin).host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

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
    avatarUrl: row.avatarKey ? `/api/avatars/${encodeURIComponent(row.username)}` : null,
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

/**
 * Resolves a partner by numeric ID or username (case-insensitive, optional leading @).
 */
export async function loadPartnerByIdentifier(
  identifier: string | number
): Promise<PartnerSummary | null> {
  if (typeof identifier === "number" || /^\d+$/.test(String(identifier).trim())) {
    const parsedId =
      typeof identifier === "number" ? identifier : Number.parseInt(identifier, 10);
    if (!Number.isInteger(parsedId) || parsedId <= 0) return null;
    const rows = await db
      .select(partnerColumns)
      .from(users)
      .where(eq(users.id, parsedId))
      .limit(1);
    return rows[0] ? toPartnerSummary(rows[0]) : null;
  }

  const cleanUsername = String(identifier).trim().replace(/^@/, "").toLowerCase();
  if (!cleanUsername) return null;

  const rows = await db
    .select(partnerColumns)
    .from(users)
    .where(sql`lower(${users.username}) = ${cleanUsername}`)
    .limit(1);
  return rows[0] ? toPartnerSummary(rows[0]) : null;
}

/**
 * Resolves a batch of partner IDs safely in a single indexed query.
 */
export async function loadPartnersByIds(
  currentUserId: number,
  ids: number[]
): Promise<PartnerSummary[]> {
  const uniqueIds = Array.from(
    new Set(ids.filter((id) => Number.isInteger(id) && id > 0 && id !== currentUserId))
  ).slice(0, 50);
  if (uniqueIds.length === 0) return [];

  const rows = await db
    .select(partnerColumns)
    .from(users)
    .where(inArray(users.id, uniqueIds));
  return rows.map(toPartnerSummary);
}

/**
 * Fetches title recommendation cards only for referenced slugs.
 */
export async function loadTitleCardsBySlugs(
  slugs: string[]
): Promise<Record<string, TitleCardSummary>> {
  const uniqueSlugs = Array.from(new Set(slugs.filter(Boolean)));
  if (uniqueSlugs.length === 0) return {};

  const rows = await db
    .select(titleCardColumns)
    .from(titles)
    .where(inArray(titles.slug, uniqueSlugs));
  return Object.fromEntries(rows.map((t) => [t.slug, t]));
}

/**
 * Marks all unread messages sent by `partnerId` to `userId` as read, returning txid for Realtime sync.
 */
export async function markConversationRead(
  userId: number,
  partnerId: number
): Promise<{ updatedCount: number; txid: string | null }> {
  if (!Number.isInteger(partnerId) || partnerId <= 0 || partnerId === userId) {
    return { updatedCount: 0, txid: null };
  }

  const updated = await db
    .update(directMessages)
    .set({ read: true })
    .where(
      and(
        eq(directMessages.senderId, partnerId),
        eq(directMessages.receiverId, userId),
        eq(directMessages.read, false)
      )
    )
    .returning({
      id: directMessages.id,
      txid: sql<string>`pg_current_xact_id()::text`,
    });

  return {
    updatedCount: updated.length,
    txid: updated[0]?.txid ?? null,
  };
}

/**
 * Loads the latest 150 messages for a thread (returned oldest-first) and optional initial LiveDirectMessageRow[] snapshot.
 */
export async function loadThreadMessages(
  userId: number,
  partnerId: number,
  markRead = true
): Promise<{
  messages: ThreadMessageDto[];
  liveRows: LiveDirectMessageRow[];
}> {
  const [, rawDescRows] = await Promise.all([
    markRead ? markConversationRead(userId, partnerId).catch(() => null) : Promise.resolve(null),
    db
      .select({
        id: directMessages.id,
        sender_id: directMessages.senderId,
        receiver_id: directMessages.receiverId,
        content: directMessages.content,
        title_slug: directMessages.titleSlug,
        read: directMessages.read,
        created_at: directMessages.createdAt,
      })
      .from(directMessages)
      .where(
        or(
          and(eq(directMessages.senderId, userId), eq(directMessages.receiverId, partnerId)),
          and(eq(directMessages.senderId, partnerId), eq(directMessages.receiverId, userId))
        )
      )
      .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
      .limit(THREAD_MESSAGE_LIMIT),
  ]);

  const normalizedRows: LiveDirectMessageRow[] = rawDescRows.map((r) => ({
    ...r,
    read: r.read || (markRead && r.sender_id === partnerId && r.receiver_id === userId),
  }));

  const slugs = normalizedRows
    .map((m) => m.title_slug)
    .filter((s): s is string => Boolean(s));
  const titleMap = await loadTitleCardsBySlugs(slugs).catch(() => ({} as Record<string, TitleCardSummary>));

  const ascRows = [...normalizedRows].reverse();
  const messages: ThreadMessageDto[] = ascRows.map((r) => ({
    id: r.id,
    senderId: r.sender_id,
    receiverId: r.receiver_id,
    content: r.content,
    titleSlug: r.title_slug,
    read: r.read,
    createdAt: r.created_at.toISOString(),
    titleCard: r.title_slug ? titleMap[r.title_slug] ?? null : null,
  }));

  return { messages, liveRows: normalizedRows };
}

/**
 * Loads bounded inbox summary and suggested panelists without full-table user scans.
 */
export async function loadInboxSnapshot(userId: number): Promise<{
  totalUnread: number;
  conversations: ConversationSummaryDto[];
  allUsers: PartnerSummary[];
  liveInboxRows: LiveDirectMessageRow[];
}> {
  const [recentMessages, suggestedUsers] = await Promise.all([
    db
      .select({
        id: directMessages.id,
        sender_id: directMessages.senderId,
        receiver_id: directMessages.receiverId,
        content: directMessages.content,
        title_slug: directMessages.titleSlug,
        read: directMessages.read,
        created_at: directMessages.createdAt,
      })
      .from(directMessages)
      .where(or(eq(directMessages.senderId, userId), eq(directMessages.receiverId, userId)))
      .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
      .limit(INBOX_MESSAGE_LIMIT),
    db
      .select(partnerColumns)
      .from(users)
      .where(ne(users.id, userId))
      .orderBy(asc(users.displayName))
      .limit(60),
  ]);

  const partnerLastMsgMap = new Map<number, LiveDirectMessageRow>();
  const unreadCountMap = new Map<number, number>();

  for (const msg of recentMessages) {
    const partnerId = msg.sender_id === userId ? msg.receiver_id : msg.sender_id;
    if (partnerId === userId) continue;
    if (!partnerLastMsgMap.has(partnerId)) {
      partnerLastMsgMap.set(partnerId, msg);
    }
    if (msg.receiver_id === userId && !msg.read) {
      unreadCountMap.set(partnerId, (unreadCountMap.get(partnerId) ?? 0) + 1);
    }
  }

  const userMap = new Map<number, PartnerSummary>();
  for (const u of suggestedUsers) {
    userMap.set(u.id, toPartnerSummary(u));
  }

  const missingPartnerIds = Array.from(partnerLastMsgMap.keys()).filter(
    (pid) => !userMap.has(pid)
  );
  if (missingPartnerIds.length > 0) {
    const missingRows = await db
      .select(partnerColumns)
      .from(users)
      .where(inArray(users.id, missingPartnerIds));
    for (const u of missingRows) {
      userMap.set(u.id, toPartnerSummary(u));
    }
  }

  const conversations: ConversationSummaryDto[] = [];
  for (const [partnerId, lastMsg] of partnerLastMsgMap.entries()) {
    const partner = userMap.get(partnerId);
    if (!partner) continue;
    conversations.push({
      partner,
      lastMessage: lastMsg.content || (lastMsg.title_slug ? `Recommended: ${lastMsg.title_slug}` : ""),
      lastMessageAt: lastMsg.created_at.toISOString(),
      isOutgoing: lastMsg.sender_id === userId,
      unreadCount: unreadCountMap.get(partnerId) ?? 0,
    });
  }

  conversations.sort(
    (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
  );

  const totalUnread = Array.from(unreadCountMap.values()).reduce((sum, count) => sum + count, 0);

  return {
    totalUnread,
    conversations,
    allUsers: Array.from(userMap.values()),
    liveInboxRows: recentMessages,
  };
}

/**
 * Searches users safely with escaped LIKE wildcards.
 */
export async function searchMessagePartners(
  currentUserId: number,
  rawQuery: string
): Promise<PartnerSummary[]> {
  const query = rawQuery.trim().slice(0, 64);
  if (!query) return [];

  const cleanQ = query.startsWith("@") ? query.slice(1) : query;
  const likePattern = `%${escapeLikePattern(query)}%`;
  const cleanLikePattern = `%${escapeLikePattern(cleanQ)}%`;

  const rows = await db
    .select(partnerColumns)
    .from(users)
    .where(
      and(
        ne(users.id, currentUserId),
        or(
          ilike(users.username, cleanLikePattern),
          ilike(users.displayName, likePattern),
          ilike(users.bio, likePattern)
        )
      )
    )
    .orderBy(asc(users.username))
    .limit(30);

  return rows.map(toPartnerSummary);
}

const sendMessageSchema = z.object({
  receiverId: z.number().int().positive().optional(),
  receiverUsername: z.string().trim().min(1).max(64).optional(),
  content: z.string().max(MAX_MESSAGE_LENGTH).optional().default(""),
  titleSlug: z.string().trim().min(1).max(120).optional().nullable(),
});

export type CreateMessageResult =
  | {
      ok: true;
      txid: string;
      message: ThreadMessageDto;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

/**
 * Validates, rate-limits, persists, and returns txid + DTO for a new direct message.
 */
export async function createDirectMessage(
  senderId: number,
  rawBody: unknown
): Promise<CreateMessageResult> {
  const parsed = sendMessageSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: `Message must be under ${MAX_MESSAGE_LENGTH} characters.`,
    };
  }

  const trimmedContent = parsed.data.content.trim();
  const requestedSlug = parsed.data.titleSlug?.trim() || null;

  if (!trimmedContent && !requestedSlug) {
    return { ok: false, status: 400, error: "Message cannot be empty." };
  }

  if (!allowMessageSend(senderId)) {
    return {
      ok: false,
      status: 429,
      error: "You are sending messages too quickly. Please pause a moment.",
    };
  }

  const partnerIdentifier = parsed.data.receiverId ?? parsed.data.receiverUsername;
  if (!partnerIdentifier) {
    return { ok: false, status: 400, error: "Invalid receiver." };
  }

  const recipient = await loadPartnerByIdentifier(partnerIdentifier);
  if (!recipient) {
    return { ok: false, status: 404, error: "Recipient not found." };
  }
  if (recipient.id === senderId) {
    return { ok: false, status: 400, error: "You cannot message yourself." };
  }

  let titleCard: TitleCardSummary | null = null;
  if (requestedSlug) {
    const cardMap = await loadTitleCardsBySlugs([requestedSlug]);
    titleCard = cardMap[requestedSlug] ?? null;
    if (!titleCard) {
      return { ok: false, status: 400, error: "Selected title does not exist." };
    }
  }

  const [inserted] = await db
    .insert(directMessages)
    .values({
      senderId,
      receiverId: recipient.id,
      content: trimmedContent,
      titleSlug: titleCard ? titleCard.slug : null,
      read: false,
    })
    .returning({
      id: directMessages.id,
      senderId: directMessages.senderId,
      receiverId: directMessages.receiverId,
      content: directMessages.content,
      titleSlug: directMessages.titleSlug,
      read: directMessages.read,
      createdAt: directMessages.createdAt,
      txid: sql<string>`pg_current_xact_id()::text`,
    });

  if (!inserted) {
    return { ok: false, status: 500, error: "Failed to send message." };
  }

  const messageDto: ThreadMessageDto = {
    id: inserted.id,
    senderId: inserted.senderId,
    receiverId: inserted.receiverId,
    content: inserted.content,
    titleSlug: inserted.titleSlug,
    read: inserted.read,
    createdAt: inserted.createdAt.toISOString(),
    titleCard,
  };

  const payload: LiveMessagePayload = {
    type: "new_message",
    message: messageDto,
  };

  try {
    broadcastMessage(recipient.id, payload);
    broadcastMessage(senderId, payload);
  } catch {
    // Best-effort local process notification; Neon Realtime is authoritative across instances
  }

  return {
    ok: true,
    txid: inserted.txid,
    message: messageDto,
  };
}
