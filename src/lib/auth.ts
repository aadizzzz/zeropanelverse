import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cache } from "react";
import { cookies } from "next/headers";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users, type ExperienceLevel, type User } from "@/db/schema";
import { getAuth, hasNeonAuthConfig } from "@/lib/auth/server";
import { avatarUrlForUser } from "@/lib/storage";

const scryptAsync = promisify(scrypt) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number
) => Promise<Buffer>;

export const SESSION_COOKIE = "zpv_session";
const SESSION_DAYS = 30;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, salt, 64);
  return `${salt}:${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!stored || stored === "neon-auth-managed" || stored === "!disabled!") {
    return false;
  }
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, key] = parts;
  if (!salt || !key || !/^[a-f0-9]+$/i.test(key)) return false;

  const derived = await scryptAsync(password, salt, 64);
  const expected = Buffer.from(key, "hex");
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(derived, expected);
}

export async function createSession(userId: number): Promise<void> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({ id: token, userId, expiresAt });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  if (hasNeonAuthConfig()) {
    try {
      await getAuth().signOut();
    } catch {
      // Ignore upstream sign-out failure when clearing local cookies
    }
  }
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.delete(sessions).where(eq(sessions.id, token));
  }
  jar.delete(SESSION_COOKIE);
}

export type SessionUser = Pick<
  User,
  | "id"
  | "username"
  | "displayName"
  | "email"
  | "experienceLevel"
  | "spoilerMode"
  | "avatarGlyph"
  | "avatarKey"
  | "neonAuthId"
  | "bio"
  | "createdAt"
> & {
  avatarUrl?: string | null;
};

export type PublicSelfUser = Pick<
  SessionUser,
  | "id"
  | "username"
  | "displayName"
  | "experienceLevel"
  | "spoilerMode"
  | "avatarGlyph"
  | "bio"
  | "createdAt"
  | "avatarUrl"
>;

export function toPublicSelfUser(user: SessionUser): PublicSelfUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    experienceLevel: user.experienceLevel,
    spoilerMode: user.spoilerMode,
    avatarGlyph: user.avatarGlyph,
    bio: user.bio,
    createdAt: user.createdAt,
    avatarUrl: user.avatarUrl ?? null,
  };
}

async function buildUniqueUsername(email: string, name?: string | null): Promise<string> {
  const raw = (name || email.split("@")[0] || "archivist")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 18);
  const base = raw.length >= 3 ? raw : `user_${raw || "zpv"}`;

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.username}) = ${base}`)
    .limit(1);

  if (existing.length === 0) return base;
  return `${base.slice(0, 17)}_${randomUUID().slice(0, 6)}`;
}

async function resolveOrProvisionSessionUser(neonUser: {
  id: string;
  email: string;
  name?: string | null;
}): Promise<SessionUser | null> {
  const emailLower = neonUser.email.toLowerCase();
  const selectFields = {
    id: users.id,
    username: users.username,
    displayName: users.displayName,
    email: users.email,
    experienceLevel: users.experienceLevel,
    spoilerMode: users.spoilerMode,
    avatarGlyph: users.avatarGlyph,
    avatarKey: users.avatarKey,
    neonAuthId: users.neonAuthId,
    bio: users.bio,
    createdAt: users.createdAt,
  };

  let rows = await db
    .select(selectFields)
    .from(users)
    .where(
      sql`${users.neonAuthId} = ${neonUser.id} or lower(${users.email}) = ${emailLower}`
    )
    .limit(1);

  let row = rows[0];
  if (row && !row.neonAuthId) {
    await db
      .update(users)
      .set({ neonAuthId: neonUser.id })
      .where(and(eq(users.id, row.id), isNull(users.neonAuthId)));
    row = { ...row, neonAuthId: neonUser.id };
  }

  if (!row) {
    let candidateUsername = await buildUniqueUsername(emailLower, neonUser.name);
    const displayName = (neonUser.name || candidateUsername).trim().slice(0, 40) || candidateUsername;

    for (let attempt = 0; attempt < 3 && !row; attempt++) {
      if (attempt > 0) {
        candidateUsername = `${candidateUsername.slice(0, 17)}_${randomUUID().slice(0, 6)}`;
      }
      const inserted = await db
        .insert(users)
        .values({
          username: candidateUsername,
          email: emailLower,
          displayName,
          passwordHash: "neon-auth-managed",
          experienceLevel: "beginner",
          spoilerMode: "safe",
          avatarGlyph: "Z",
          neonAuthId: neonUser.id,
        })
        .onConflictDoNothing()
        .returning(selectFields);

      if (inserted[0]) {
        row = inserted[0];
        break;
      }

      rows = await db
        .select(selectFields)
        .from(users)
        .where(
          sql`${users.neonAuthId} = ${neonUser.id} or lower(${users.email}) = ${emailLower}`
        )
        .limit(1);
      row = rows[0];
    }
  }

  if (!row) return null;
  const avatarUrl = avatarUrlForUser(row.username, row.avatarKey);
  return { ...row, avatarUrl };
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  if (!process.env.DATABASE_URL || !hasNeonAuthConfig()) return null;
  try {
    const { data } = await getAuth().getSession();
    const neonUser = data?.user;
    if (neonUser?.id && neonUser.email && neonUser.emailVerified === true) {
      return await resolveOrProvisionSessionUser({
        id: neonUser.id,
        email: neonUser.email,
        name: neonUser.name,
      });
    }
    return null;
  } catch {
    return null;
  }
});

export const LEVEL_LABELS: Record<ExperienceLevel, string> = {
  beginner: "Beginner",
  mediocre: "Mediocre",
  elite: "Elite",
};
