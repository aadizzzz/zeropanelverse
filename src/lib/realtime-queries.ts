import { and, desc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { directMessages, panels } from "@/db/schema";

export const THREAD_MESSAGE_LIMIT = 150;
export const INBOX_MESSAGE_LIMIT = 200;

/**
 * NOTE: `@neon/realtime-drizzle`'s `assertResultNamesMatchSelection` requires
 * selected property keys to match exact PostgreSQL column names (`sender_id`,
 * `created_at`, etc.) rather than camelCase Drizzle schema property names.
 */

export interface LiveDirectMessageRow {
  id: number;
  sender_id: number;
  receiver_id: number;
  content: string;
  title_slug: string | null;
  read: boolean;
  created_at: Date;
}

export interface LivePanelRow {
  id: number;
  title_id: number;
  user_id: number;
  kind: string;
  room: string;
  spoiler_grade: string;
  author_level: string;
  rating: number | null;
  headline: string;
  body: string;
  spoiler_free: boolean;
  created_at: Date;
}

export function buildThreadMessagesLiveQuery(userId: number, partnerId: number) {
  return db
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
        and(
          eq(directMessages.senderId, userId),
          eq(directMessages.receiverId, partnerId)
        ),
        and(
          eq(directMessages.senderId, partnerId),
          eq(directMessages.receiverId, userId)
        )
      )
    )
    .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
    .limit(THREAD_MESSAGE_LIMIT);
}

export function buildInboxMessagesLiveQuery(userId: number) {
  return db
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
        eq(directMessages.senderId, userId),
        eq(directMessages.receiverId, userId)
      )
    )
    .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
    .limit(INBOX_MESSAGE_LIMIT);
}

export function buildTitlePanelsLiveQuery(titleId: number) {
  return db
    .select({
      id: panels.id,
      title_id: panels.titleId,
      user_id: panels.userId,
      kind: panels.kind,
      room: panels.room,
      spoiler_grade: panels.spoilerGrade,
      author_level: panels.authorLevel,
      rating: panels.rating,
      headline: panels.headline,
      body: panels.body,
      spoiler_free: panels.spoilerFree,
      created_at: panels.createdAt,
    })
    .from(panels)
    .where(eq(panels.titleId, titleId))
    .orderBy(desc(panels.createdAt));
}
