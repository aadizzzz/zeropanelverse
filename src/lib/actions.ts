"use server";

import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  follows,
  panelVotes,
  panels,
  streamWaitlist,
  titles,
  users,
  watchlist,
  type ExperienceLevel,
  type PanelKind,
  type PanelRoom,
  type SpoilerGrade,
} from "@/db/schema";
import { destroySession, getCurrentUser, verifyPassword } from "@/lib/auth";
import { getAuth, getEmailOtpApi, hasNeonAuthConfig } from "@/lib/auth/server";
import { ensureSeeded } from "@/lib/db-init";
import { getLens } from "@/lib/lens";
import {
  LENS_COOKIE,
  LEVELS,
  defaultSpoilers,
  hasOpenAccess,
  normalizeLens,
} from "@/lib/lens-shared";
import { consumeRateLimit } from "@/lib/rate-limit";

export type ActionState = {
  ok: boolean;
  error?: string;
  message?: string;
  requiresVerification?: boolean;
  verificationEmail?: string;
  pendingProfile?: {
    username: string;
    displayName: string;
    experienceLevel: ExperienceLevel;
  };
};

const PENDING_SIGNUP_COOKIE = "zpv_pending_signup";
let ephemeralCookieKey: string | null = null;

function getPendingCookieSecret(): string {
  const secret = process.env.NEON_AUTH_COOKIE_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (!ephemeralCookieKey) {
    ephemeralCookieKey = randomBytes(32).toString("hex");
  }
  return ephemeralCookieKey;
}

const pendingProfileSchema = z.object({
  email: z.string().email(),
  username: z.string().regex(/^[a-z0-9_]{3,24}$/),
  displayName: z.string().trim().min(2).max(64),
  experienceLevel: z.enum(["beginner", "mediocre", "elite"]),
  exp: z.number().int().positive(),
});

function signPendingCookiePayload(payload: z.infer<typeof pendingProfileSchema>): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getPendingCookieSecret()).update(body).digest("hex");
  return `${body}.${sig}`;
}

function verifyPendingCookiePayload(
  raw: string | undefined,
  expectedEmail: string
): z.infer<typeof pendingProfileSchema> | null {
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 2) return null;
  const [body, sigHex] = parts;
  if (!body || !sigHex || !/^[a-f0-9]{64}$/i.test(sigHex)) return null;

  const expectedHex = createHmac("sha256", getPendingCookieSecret())
    .update(body)
    .digest("hex");
  const a = Buffer.from(sigHex, "hex");
  const b = Buffer.from(expectedHex, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    const parsed = pendingProfileSchema.safeParse(decoded);
    if (!parsed.success) return null;
    if (parsed.data.exp < Date.now()) return null;
    if (parsed.data.email.toLowerCase() !== expectedEmail.toLowerCase()) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

async function getActionClientIp(): Promise<string> {
  try {
    const h = await headers();
    const real = h.get("x-real-ip")?.trim();
    if (real) return real.slice(0, 64);
    const forwarded = h.get("x-forwarded-for");
    const first = forwarded?.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  } catch {
    // Ignore outside request context
  }
  return "unknown";
}

function str(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

/* ------------------------------- lens ------------------------------- */

const lensInputSchema = z.object({
  level: z.string().max(24),
  spoilers: z.string().max(24),
});

/**
 * Sets how deep (level) and how spoilery (spoilers) the reader wants the archive.
 * Signed-in readers save it on their profile; everyone also gets a cookie.
 */
export async function setLensAction(level: string, spoilers: string): Promise<{ ok: boolean }> {
  const parsed = lensInputSchema.safeParse({ level, spoilers });
  if (!parsed.success) return { ok: false };

  const lens = normalizeLens(parsed.data.level, parsed.data.spoilers);
  const user = await getCurrentUser();
  if (user) {
    await db
      .update(users)
      .set({ experienceLevel: lens.level, spoilerMode: lens.spoilers })
      .where(eq(users.id, user.id));
  }
  const jar = await cookies();
  jar.set(LENS_COOKIE, `${lens.level}.${lens.spoilers}`, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ------------------------------- auth ------------------------------- */

function isUnverifiedAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const anyErr = error as { code?: string; status?: number; message?: string };
  if (anyErr.code === "EMAIL_NOT_VERIFIED" || anyErr.status === 403) return true;
  return typeof anyErr.message === "string" && /not verified/i.test(anyErr.message);
}

function isAlreadyExistsAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const anyErr = error as { code?: string; message?: string };
  if (
    anyErr.code === "USER_ALREADY_EXISTS" ||
    anyErr.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
  ) {
    return true;
  }
  return typeof anyErr.message === "string" && /already exists/i.test(anyErr.message);
}

const signupSchema = z.object({
  displayName: z.string().trim().min(2, "Display name needs at least 2 characters.").max(64),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,24}$/, "Username must be 3-24 characters: lowercase letters, numbers or underscore."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(120),
  password: z.string().min(8, "Password must be at least 8 characters.").max(200),
  experienceLevel: z.enum(["beginner", "mediocre", "elite"]).catch("beginner"),
});

export async function signupAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await ensureSeeded();

  const parsed = signupSchema.safeParse({
    displayName: str(form, "displayName"),
    username: str(form, "username"),
    email: str(form, "email"),
    password: typeof form.get("password") === "string" ? String(form.get("password")) : "",
    experienceLevel: str(form, "experienceLevel"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || "Please check your sign-up details.",
    };
  }

  const { displayName, username, email, password, experienceLevel } = parsed.data;
  const ip = await getActionClientIp();

  const [ipRate, emailRate] = await Promise.all([
    consumeRateLimit({ key: `signup:ip:${ip}`, limit: 12, windowSeconds: 600 }),
    consumeRateLimit({ key: `signup:email:${email}`, limit: 5, windowSeconds: 600 }),
  ]);

  if (!ipRate.allowed || !emailRate.allowed) {
    return {
      ok: false,
      error: "Too many sign-up attempts. Please wait a few minutes before trying again.",
    };
  }

  const clash = await db
    .select({ username: users.username })
    .from(users)
    .where(sql`lower(${users.username}) = ${username} or lower(${users.email}) = ${email}`)
    .limit(1);

  if (clash.length > 0) {
    return {
      ok: false,
      error:
        clash[0].username.toLowerCase() === username
          ? "That username is already taken."
          : "Unable to create an account with those details. If you already registered, please log in.",
    };
  }

  if (!hasNeonAuthConfig()) {
    return {
      ok: false,
      error: "Authentication service is not configured on this deployment.",
    };
  }

  const pendingProfile = { username, displayName, experienceLevel };
  const jar = await cookies();
  const signedCookie = signPendingCookiePayload({
    email,
    ...pendingProfile,
    exp: Date.now() + 15 * 60 * 1000,
  });

  const authRes = await getAuth().signUp.email({
    email,
    password,
    name: displayName,
  });

  if (authRes.error || !authRes.data?.user?.id) {
    if (isAlreadyExistsAuthError(authRes.error)) {
      await getEmailOtpApi()
        .sendVerificationOtp({ email, type: "email-verification" })
        .catch(() => null);

      jar.set(PENDING_SIGNUP_COOKIE, signedCookie, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 900,
      });

      return {
        ok: false,
        requiresVerification: true,
        verificationEmail: email,
        pendingProfile,
        error:
          "If this email has an unverified registration, enter the 6-digit verification code sent to your inbox.",
      };
    }

    return {
      ok: false,
      error: "Could not create your account. Please verify your details and try again.",
    };
  }

  if (authRes.data.user.emailVerified !== true) {
    jar.set(PENDING_SIGNUP_COOKIE, signedCookie, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 900,
    });

    return {
      ok: true,
      requiresVerification: true,
      verificationEmail: email,
      pendingProfile,
      message: `Verification code sent to ${email}. Enter the 6-digit code from your inbox to complete sign up.`,
    };
  }

  const glyph = (Array.from(displayName)[0] || Array.from(username)[0] || "Z").toUpperCase();
  const spoilerMode = defaultSpoilers(experienceLevel);

  await db
    .insert(users)
    .values({
      username,
      email,
      displayName,
      passwordHash: "neon-auth-managed",
      experienceLevel,
      spoilerMode,
      avatarGlyph: glyph,
      neonAuthId: authRes.data.user.id,
    })
    .onConflictDoNothing();

  redirect("/profile");
}

const verifyOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email address.").max(120),
  otp: z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, ""))
    .pipe(z.string().regex(/^\d{6}$/, "Enter the 6-digit verification code from your email.")),
});

export async function verifyEmailOtpAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await ensureSeeded();
  const rawEmail = str(form, "email").toLowerCase();
  const rawOtp = str(form, "otp").replace(/\s+/g, "");

  const jar = await cookies();
  const cookieProfile = verifyPendingCookiePayload(
    jar.get(PENDING_SIGNUP_COOKIE)?.value,
    rawEmail
  );

  const pendingProfile = cookieProfile
    ? {
        username: cookieProfile.username,
        displayName: cookieProfile.displayName,
        experienceLevel: cookieProfile.experienceLevel,
      }
    : undefined;

  const parsed = verifyOtpSchema.safeParse({ email: rawEmail, otp: rawOtp });
  if (!parsed.success) {
    return {
      ok: false,
      requiresVerification: /^\S+@\S+\.\S+$/.test(rawEmail),
      verificationEmail: rawEmail,
      pendingProfile,
      error: parsed.error.issues[0]?.message || "Enter the 6-digit verification code.",
    };
  }

  const { email, otp } = parsed.data;
  const ip = await getActionClientIp();

  const [emailRate, ipRate] = await Promise.all([
    consumeRateLimit({ key: `otp:verify:email:${email}`, limit: 8, windowSeconds: 600 }),
    consumeRateLimit({ key: `otp:verify:ip:${ip}`, limit: 20, windowSeconds: 600 }),
  ]);

  if (!emailRate.allowed || !ipRate.allowed) {
    return {
      ok: false,
      requiresVerification: true,
      verificationEmail: email,
      pendingProfile,
      error: "Too many verification attempts. Request a fresh code in a few minutes.",
    };
  }

  if (!hasNeonAuthConfig()) {
    return {
      ok: false,
      error: "Authentication service is not configured on this deployment.",
    };
  }

  const verifyRes = await getEmailOtpApi().verifyEmail({ email, otp });
  if (
    verifyRes.error ||
    !verifyRes.data?.status ||
    verifyRes.data.user?.emailVerified !== true ||
    verifyRes.data.user.email.toLowerCase() !== email
  ) {
    return {
      ok: false,
      requiresVerification: true,
      verificationEmail: email,
      pendingProfile,
      error: "Invalid or expired verification code. Request a new code and try again.",
    };
  }

  const verifiedUser = verifyRes.data.user;

  const existingRows = await db
    .select({ id: users.id, neonAuthId: users.neonAuthId })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);

  if (existingRows[0]) {
    if (!existingRows[0].neonAuthId) {
      await db
        .update(users)
        .set({ neonAuthId: verifiedUser.id })
        .where(and(eq(users.id, existingRows[0].id), isNull(users.neonAuthId)));
    }
  } else if (cookieProfile) {
    const baseUsername = cookieProfile.username;
    const glyph = (
      Array.from(cookieProfile.displayName)[0] ||
      Array.from(baseUsername)[0] ||
      "Z"
    ).toUpperCase();
    const spoilerMode = defaultSpoilers(cookieProfile.experienceLevel);

    let candidateUsername = baseUsername;
    let provisioned = false;

    for (let attempt = 0; attempt < 3 && !provisioned; attempt++) {
      if (attempt > 0) {
        candidateUsername = `${baseUsername.slice(0, 17)}_${randomUUID().slice(0, 6)}`;
      }
      const inserted = await db
        .insert(users)
        .values({
          username: candidateUsername,
          email,
          displayName: cookieProfile.displayName.slice(0, 64),
          passwordHash: "neon-auth-managed",
          experienceLevel: cookieProfile.experienceLevel,
          spoilerMode,
          avatarGlyph: glyph,
          neonAuthId: verifiedUser.id,
        })
        .onConflictDoNothing()
        .returning({ id: users.id });

      if (inserted[0]) {
        provisioned = true;
        break;
      }

      const clashEmail = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1);
      if (clashEmail[0]) {
        provisioned = true;
        break;
      }
    }
  }

  jar.delete(PENDING_SIGNUP_COOKIE);
  redirect("/profile");
}

const emailOnlySchema = z.string().trim().toLowerCase().email("Enter a valid email address.").max(120);

export async function resendVerificationOtpAction(
  email: string
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const parsed = emailOnlySchema.safeParse(email);
  if (!parsed.success) {
    return { ok: false, error: "Enter a valid email address." };
  }
  const cleanEmail = parsed.data;
  const ip = await getActionClientIp();

  const [emailRate, ipRate] = await Promise.all([
    consumeRateLimit({ key: `otp:resend:email:${cleanEmail}`, limit: 4, windowSeconds: 600 }),
    consumeRateLimit({ key: `otp:resend:ip:${ip}`, limit: 12, windowSeconds: 600 }),
  ]);

  if (!emailRate.allowed || !ipRate.allowed) {
    return {
      ok: false,
      error: "Too many verification emails requested. Please wait a few minutes.",
    };
  }

  if (!hasNeonAuthConfig()) {
    return { ok: false, error: "Authentication service is not configured on this deployment." };
  }

  const res = await getEmailOtpApi().sendVerificationOtp({
    email: cleanEmail,
    type: "email-verification",
  });

  if (res.error) {
    return {
      ok: false,
      error: "Could not send verification email right now. Please try again shortly.",
    };
  }

  return {
    ok: true,
    message: `A fresh 6-digit verification code was sent to ${cleanEmail}.`,
  };
}

const loginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1).max(120),
  password: z.string().min(1).max(200),
});

export async function loginAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await ensureSeeded();

  const parsed = loginSchema.safeParse({
    identifier: str(form, "identifier"),
    password: typeof form.get("password") === "string" ? String(form.get("password")) : "",
  });

  if (!parsed.success) {
    return { ok: false, error: "Enter your username/email and password." };
  }

  const { identifier, password } = parsed.data;
  const ip = await getActionClientIp();

  const [idRate, ipRate] = await Promise.all([
    consumeRateLimit({ key: `login:id:${identifier}`, limit: 10, windowSeconds: 300 }),
    consumeRateLimit({ key: `login:ip:${ip}`, limit: 25, windowSeconds: 300 }),
  ]);

  if (!idRate.allowed || !ipRate.allowed) {
    return {
      ok: false,
      error: "Too many login attempts. Please wait a few minutes before trying again.",
    };
  }

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      passwordHash: users.passwordHash,
      neonAuthId: users.neonAuthId,
    })
    .from(users)
    .where(sql`lower(${users.username}) = ${identifier} or lower(${users.email}) = ${identifier}`)
    .limit(1);

  const account = rows[0];
  const loginEmail = account
    ? account.email.toLowerCase()
    : identifier.includes("@")
      ? identifier
      : null;

  if (!loginEmail) {
    return { ok: false, error: "Invalid credentials. Check your username and password." };
  }

  if (!hasNeonAuthConfig()) {
    return {
      ok: false,
      error: "Authentication service is not configured on this deployment.",
    };
  }

  const authRes = await getAuth().signIn.email({ email: loginEmail, password });

  if (isUnverifiedAuthError(authRes.error)) {
    return {
      ok: false,
      requiresVerification: true,
      verificationEmail: loginEmail,
      error:
        "Your email address is not verified yet. Enter the 6-digit verification code sent to your inbox.",
    };
  }

  // Migrate legacy pre-Neon scrypt account safely if missing in Neon Auth
  if (
    (authRes.error || !authRes.data?.user) &&
    account &&
    !account.neonAuthId &&
    (await verifyPassword(password, account.passwordHash))
  ) {
    const signUpRes = await getAuth().signUp.email({
      email: account.email.toLowerCase(),
      password,
      name: account.displayName,
    });
    if (!signUpRes.error && signUpRes.data?.user?.id) {
      if (signUpRes.data.user.emailVerified !== true) {
        return {
          ok: false,
          requiresVerification: true,
          verificationEmail: account.email.toLowerCase(),
          message:
            "Verification code sent to your email. Enter the 6-digit code to finish signing in.",
        };
      }
      await db
        .update(users)
        .set({ neonAuthId: signUpRes.data.user.id })
        .where(and(eq(users.id, account.id), isNull(users.neonAuthId)));
      redirect("/profile");
    }
  }

  if (authRes.error || !authRes.data?.user?.id) {
    return { ok: false, error: "Invalid credentials. Check your username and password." };
  }

  if (authRes.data.user.emailVerified !== true) {
    return {
      ok: false,
      requiresVerification: true,
      verificationEmail: loginEmail,
      error: "Please verify your email address with the 6-digit code sent to your inbox.",
    };
  }

  if (account && !account.neonAuthId) {
    await db
      .update(users)
      .set({ neonAuthId: authRes.data.user.id })
      .where(and(eq(users.id, account.id), isNull(users.neonAuthId)));
  }

  redirect("/profile");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/");
}

const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(2).max(64).optional(),
  bio: z.string().trim().max(600),
  avatarGlyph: z.string().trim().max(16).optional(),
  experienceLevel: z.string().optional(),
  spoilerMode: z.string().optional(),
});

export async function updateProfileAction(
  _prev: ActionState,
  form: FormData
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "You need to be signed in." };

  const rawDisplayName = str(form, "displayName");
  const parsed = profileUpdateSchema.safeParse({
    displayName: rawDisplayName || user.displayName,
    bio: str(form, "bio"),
    avatarGlyph: str(form, "avatarGlyph") || user.avatarGlyph,
    experienceLevel: str(form, "experienceLevel") || user.experienceLevel,
    spoilerMode: str(form, "spoilerMode") || user.spoilerMode,
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Display name must be 2-64 characters and bio up to 600 characters.",
    };
  }

  const displayName = (parsed.data.displayName || user.displayName).slice(0, 64);
  const bio = parsed.data.bio.slice(0, 600);
  const rawGlyph = parsed.data.avatarGlyph || user.avatarGlyph;
  const avatarGlyph = Array.from(rawGlyph).slice(0, 2).join("") || user.avatarGlyph;
  const rawLevel = parsed.data.experienceLevel as ExperienceLevel;
  const level = LEVELS.includes(rawLevel) ? rawLevel : user.experienceLevel;
  const lens = normalizeLens(level, parsed.data.spoilerMode || user.spoilerMode);

  await db
    .update(users)
    .set({
      displayName,
      bio,
      avatarGlyph,
      experienceLevel: lens.level,
      spoilerMode: lens.spoilers,
    })
    .where(eq(users.id, user.id));

  const jar = await cookies();
  jar.set(LENS_COOKIE, `${lens.level}.${lens.spoilers}`, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  revalidatePath("/", "layout");
  revalidatePath(`/u/${user.username}`);
  return { ok: true, message: "Panel profile updated." };
}

/* ------------------------------ panels ------------------------------ */

const createPanelSchema = z.object({
  titleId: z.coerce.number().int().positive("Unknown title."),
  headline: z.string().trim().min(4, "Give your panel a headline (4+ characters).").max(160),
  body: z.string().trim().min(20, "Share a bit more — at least 20 characters.").max(8000),
  kind: z.enum(["review", "view", "suggestion"]).catch("review"),
  rating: z.coerce.number().int().min(1).max(10).catch(8),
  room: z.string().optional(),
  spoilerGrade: z.string().optional(),
});

export async function createPanelAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to post in this panel." };

  const rate = await consumeRateLimit({
    key: `panel:create:${user.id}`,
    limit: 15,
    windowSeconds: 300,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      error: "You are posting too fast. Wait a few minutes before creating another panel.",
    };
  }

  const parsed = createPanelSchema.safeParse({
    titleId: str(form, "titleId"),
    headline: str(form, "headline"),
    body: str(form, "body"),
    kind: str(form, "kind"),
    rating: str(form, "rating") || "8",
    room: str(form, "room"),
    spoilerGrade: str(form, "spoilerGrade"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || "Please complete all panel fields.",
    };
  }

  const { titleId, headline, body, kind, rating, room: rawRoom, spoilerGrade: rawGrade } =
    parsed.data;

  const canUseOpen = user.experienceLevel !== "beginner";
  if (rawRoom === "open" && !canUseOpen) {
    return {
      ok: false,
      error:
        "The Open Floor is for Mediocre and Elite panelists. Change your level in the lens bar to post there.",
    };
  }
  const room: PanelRoom = rawRoom === "open" ? "open" : "lounge";

  const spoilerGrade: SpoilerGrade =
    room === "open" && (rawGrade === "mild" || rawGrade === "heavy") ? rawGrade : "none";

  const exists = await db
    .select({ id: titles.id, slug: titles.slug })
    .from(titles)
    .where(eq(titles.id, titleId))
    .limit(1);
  if (exists.length === 0) return { ok: false, error: "That title no longer exists." };

  try {
    await db.insert(panels).values({
      titleId,
      userId: user.id,
      kind: kind as PanelKind,
      room,
      spoilerGrade,
      authorLevel: user.experienceLevel,
      rating,
      headline: headline.slice(0, 160),
      body: body.slice(0, room === "open" ? 8000 : 4000),
      spoilerFree: spoilerGrade === "none",
    });
  } catch {
    return { ok: false, error: "You already posted a panel with that headline." };
  }

  revalidatePath(`/title/${exists[0].slug}`);
  revalidatePath("/panels");
  revalidatePath("/profile");
  return {
    ok: true,
    message:
      room === "open"
        ? "Posted to the Open Floor. No boundaries."
        : "Posted to the Beginner Lounge. Thanks for keeping it spoiler-safe.",
  };
}

export async function deletePanelAction(panelId: number): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  const parsedId = z.number().int().positive().safeParse(panelId);
  if (!parsedId.success) return;

  const deleted = await db
    .delete(panels)
    .where(and(eq(panels.id, parsedId.data), eq(panels.userId, user.id)))
    .returning({ titleId: panels.titleId });

  if (deleted[0]) {
    const titleRows = await db
      .select({ slug: titles.slug })
      .from(titles)
      .where(eq(titles.id, deleted[0].titleId))
      .limit(1);
    if (titleRows[0]?.slug) {
      revalidatePath(`/title/${titleRows[0].slug}`);
    }
  }

  revalidatePath("/panels");
  revalidatePath("/profile");
}

/** Reveals one veiled entry when the reader's lens has entered the room. */
export async function revealPanelAction(
  panelId: number
): Promise<{ ok: boolean; headline?: string; body?: string }> {
  const parsedId = z.number().int().positive().safeParse(panelId);
  if (!parsedId.success) return { ok: false };

  const user = await getCurrentUser();
  const lens = await getLens(user);

  const rows = await db
    .select({
      headline: panels.headline,
      body: panels.body,
      room: panels.room,
      spoilerGrade: panels.spoilerGrade,
    })
    .from(panels)
    .where(eq(panels.id, parsedId.data))
    .limit(1);

  const row = rows[0];
  if (!row) return { ok: false };

  if (row.room === "open" && !hasOpenAccess(lens)) {
    return { ok: false };
  }

  return { ok: true, headline: row.headline, body: row.body };
}

const voteSchema = z.object({
  panelId: z.number().int().positive(),
  value: z.union([z.literal(1), z.literal(-1)]),
});

export async function votePanelAction(
  panelId: number,
  value: 1 | -1
): Promise<{ ok: boolean; score: number; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, score: 0, error: "Sign in to upvote panels." };

  const parsed = voteSchema.safeParse({ panelId, value });
  if (!parsed.success) return { ok: false, score: 0, error: "Invalid vote." };

  const rate = await consumeRateLimit({
    key: `panel:vote:${user.id}`,
    limit: 60,
    windowSeconds: 60,
  });
  if (!rate.allowed) {
    return { ok: false, score: 0, error: "Voting too fast. Please wait a moment." };
  }

  const targetPanel = await db
    .select({ id: panels.id })
    .from(panels)
    .where(eq(panels.id, parsed.data.panelId))
    .limit(1);
  if (targetPanel.length === 0) {
    return { ok: false, score: 0, error: "Panel not found." };
  }

  const existing = await db
    .select({ id: panelVotes.id, value: panelVotes.value })
    .from(panelVotes)
    .where(and(eq(panelVotes.panelId, parsed.data.panelId), eq(panelVotes.userId, user.id)))
    .limit(1);

  if (existing.length > 0 && existing[0].value === parsed.data.value) {
    await db.delete(panelVotes).where(eq(panelVotes.id, existing[0].id));
  } else if (existing.length > 0) {
    await db
      .update(panelVotes)
      .set({ value: parsed.data.value })
      .where(eq(panelVotes.id, existing[0].id));
  } else {
    await db
      .insert(panelVotes)
      .values({ panelId: parsed.data.panelId, userId: user.id, value: parsed.data.value });
  }

  const scoreRows = await db
    .select({ score: sql<number>`coalesce(sum(${panelVotes.value}), 0)::int` })
    .from(panelVotes)
    .where(eq(panelVotes.panelId, parsed.data.panelId));
  return { ok: true, score: scoreRows[0]?.score ?? 0 };
}

/* ---------------------------- watchlist ----------------------------- */

const watchlistSchema = z.object({
  titleId: z.number().int().positive(),
  status: z.enum(["planned", "watching", "finished", "remove"]),
});

export async function watchlistAction(
  titleId: number,
  status: string
): Promise<{ ok: boolean; saved: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, saved: false, error: "Sign in to build your panel list." };

  const parsed = watchlistSchema.safeParse({ titleId, status });
  if (!parsed.success) return { ok: false, saved: false, error: "Invalid watchlist status." };

  const existing = await db
    .select({ id: watchlist.id, status: watchlist.status })
    .from(watchlist)
    .where(and(eq(watchlist.userId, user.id), eq(watchlist.titleId, parsed.data.titleId)))
    .limit(1);

  if (
    existing.length > 0 &&
    (existing[0].status === parsed.data.status || parsed.data.status === "remove")
  ) {
    await db.delete(watchlist).where(eq(watchlist.id, existing[0].id));
    revalidatePath("/profile");
    return { ok: true, saved: false };
  }

  if (parsed.data.status === "remove") {
    return { ok: true, saved: false };
  }

  const titleExists = await db
    .select({ id: titles.id })
    .from(titles)
    .where(eq(titles.id, parsed.data.titleId))
    .limit(1);
  if (titleExists.length === 0) {
    return { ok: false, saved: false, error: "Title not found." };
  }

  if (existing.length > 0) {
    await db
      .update(watchlist)
      .set({ status: parsed.data.status })
      .where(eq(watchlist.id, existing[0].id));
  } else {
    await db
      .insert(watchlist)
      .values({ userId: user.id, titleId: parsed.data.titleId, status: parsed.data.status });
  }

  revalidatePath("/profile");
  return { ok: true, saved: true };
}

/* --------------------------- streaming list -------------------------- */

const waitlistSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(120),
  region: z.string().trim().min(1).max(60).catch("Global"),
  interest: z.string().trim().min(1).max(24).catch("anime"),
});

export async function joinWaitlistAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await ensureSeeded();

  const parsed = waitlistSchema.safeParse({
    email: str(form, "email"),
    region: str(form, "region") || "Global",
    interest: str(form, "interest") || "anime",
  });

  if (!parsed.success) {
    return { ok: false, error: "Enter a valid email address." };
  }

  const { email, region, interest } = parsed.data;
  const ip = await getActionClientIp();

  const [ipRate, emailRate] = await Promise.all([
    consumeRateLimit({ key: `waitlist:ip:${ip}`, limit: 10, windowSeconds: 600 }),
    consumeRateLimit({ key: `waitlist:email:${email}`, limit: 3, windowSeconds: 600 }),
  ]);

  if (!ipRate.allowed || !emailRate.allowed) {
    return {
      ok: false,
      error: "Too many waitlist requests. Please try again in a few minutes.",
    };
  }

  const user = await getCurrentUser();

  await db
    .insert(streamWaitlist)
    .values({
      email,
      region,
      interest,
      userId: user?.id ?? null,
    })
    .onConflictDoNothing();

  const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(streamWaitlist);
  return {
    ok: true,
    message: `You are on the list — ${countRows[0]?.count ?? 1} viewers waiting for launch.`,
  };
}

/* ----------------------------- social / follow ---------------------------- */

export async function followUserAction(
  targetUserId: number
): Promise<{ ok: boolean; following: boolean; count?: number; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, following: false, error: "Sign in to follow other panelists." };

  const parsedTarget = z.number().int().positive().safeParse(targetUserId);
  if (!parsedTarget.success) {
    return { ok: false, following: false, error: "Invalid user." };
  }

  if (user.id === parsedTarget.data) {
    return { ok: false, following: false, error: "You cannot follow yourself." };
  }

  const rate = await consumeRateLimit({
    key: `follow:${user.id}`,
    limit: 30,
    windowSeconds: 60,
  });
  if (!rate.allowed) {
    return { ok: false, following: false, error: "Too many follow requests. Wait a moment." };
  }

  const targetRows = await db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(eq(users.id, parsedTarget.data))
    .limit(1);

  if (targetRows.length === 0) {
    return { ok: false, following: false, error: "Panelist not found." };
  }

  const existing = await db
    .select({ id: follows.id })
    .from(follows)
    .where(and(eq(follows.followerId, user.id), eq(follows.followingId, parsedTarget.data)))
    .limit(1);

  let following = false;
  if (existing.length > 0) {
    await db.delete(follows).where(eq(follows.id, existing[0].id));
    following = false;
  } else {
    await db
      .insert(follows)
      .values({ followerId: user.id, followingId: parsedTarget.data });
    following = true;
  }

  const countRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(follows)
    .where(eq(follows.followingId, parsedTarget.data));

  revalidatePath(`/u/${targetRows[0].username}`);
  revalidatePath("/library");
  return { ok: true, following, count: countRows[0]?.count ?? 0 };
}

/* ----------------------------- messenger / chat ---------------------------- */

const sendMsgSchema = z.object({
  receiverId: z.number().int().positive(),
  content: z.string().trim().min(1).max(2000),
  titleSlug: z.string().trim().max(120).optional(),
});

export async function sendMessageAction(
  receiverId: number,
  content: string,
  titleSlug?: string
): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to send direct messages." };

  const parsed = sendMsgSchema.safeParse({ receiverId, content, titleSlug });
  if (!parsed.success) {
    return { ok: false, error: "Message must be between 1 and 2000 characters." };
  }

  const { createDirectMessage } = await import("@/lib/messages-server");
  const result = await createDirectMessage(user.id, {
    receiverId: parsed.data.receiverId,
    content: parsed.data.content,
    titleSlug: parsed.data.titleSlug ?? null,
  });

  if (!result.ok) {
    return { ok: false, error: result.error };
  }
  return { ok: true, messageId: result.message.id };
}

export async function markMessagesReadAction(
  partnerId: number
): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false };

  const parsedPartner = z.number().int().positive().safeParse(partnerId);
  if (!parsedPartner.success) return { ok: false };

  const { markConversationRead } = await import("@/lib/messages-server");
  await markConversationRead(user.id, parsedPartner.data);
  return { ok: true };
}
