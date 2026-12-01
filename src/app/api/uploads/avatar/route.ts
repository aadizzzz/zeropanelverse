import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest, sniffImageMime } from "@/lib/security";
import {
  MAX_AVATAR_BYTES,
  avatarUrlForUser,
  deleteStorageObject,
  hasObjectStorageConfig,
  isAllowedAvatarMime,
  uploadAvatarObject,
} from "@/lib/storage";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rate = await consumeRateLimit({
      key: `avatar:${user.id}`,
      limit: 10,
      windowSeconds: 300,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many avatar updates. Please wait a few minutes." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
      );
    }

    if (!hasObjectStorageConfig()) {
      return NextResponse.json(
        { error: "Avatar storage is not configured." },
        { status: 503 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Upload a PNG, JPEG, WebP, or GIF file in the 'file' field." },
        { status: 400 }
      );
    }

    const declaredMime = file.type.toLowerCase();
    if (!isAllowedAvatarMime(declaredMime)) {
      return NextResponse.json(
        { error: "Unsupported image format. Use PNG, JPEG, WebP, or GIF." },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { error: "Avatar image must be between 1 byte and 2 MB." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const sniffedMime = sniffImageMime(buffer);
    if (!sniffedMime || sniffedMime !== declaredMime) {
      return NextResponse.json(
        { error: "Invalid image contents. File header must match PNG, JPEG, WebP, or GIF." },
        { status: 400 }
      );
    }

    const uploaded = await uploadAvatarObject(user.id, buffer, sniffedMime);

    try {
      await db
        .update(users)
        .set({ avatarKey: uploaded.key })
        .where(eq(users.id, user.id));
    } catch (dbErr) {
      await deleteStorageObject(uploaded.key, user.id);
      throw dbErr;
    }

    if (user.avatarKey && user.avatarKey !== uploaded.key) {
      await deleteStorageObject(user.avatarKey, user.id);
    }

    const avatarUrl = avatarUrlForUser(user.username, uploaded.key);

    revalidatePath("/");
    revalidatePath("/profile");
    revalidatePath(`/u/${user.username}`);

    return NextResponse.json({
      ok: true,
      avatarUrl,
      url: avatarUrl,
    });
  } catch (err) {
    console.error("Avatar upload failed:", err);
    return NextResponse.json(
      { error: "Failed to upload avatar." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const previousKey = user.avatarKey;
    await db
      .update(users)
      .set({ avatarKey: null })
      .where(eq(users.id, user.id));

    if (previousKey) {
      await deleteStorageObject(previousKey, user.id);
    }

    revalidatePath("/");
    revalidatePath("/profile");
    revalidatePath(`/u/${user.username}`);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Avatar delete failed:", err);
    return NextResponse.json(
      { error: "Failed to delete stored avatar." },
      { status: 500 }
    );
  }
}
