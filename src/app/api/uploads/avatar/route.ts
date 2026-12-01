import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import {
  MAX_AVATAR_BYTES,
  deleteStorageObject,
  hasObjectStorageConfig,
  isAllowedAvatarMime,
  uploadAvatarObject,
} from "@/lib/storage";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!hasObjectStorageConfig()) {
      return NextResponse.json(
        { error: "Neon Object Storage is not configured." },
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

    if (!isAllowedAvatarMime(file.type)) {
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
    const uploaded = await uploadAvatarObject(user.id, buffer, file.type);

    await db
      .update(users)
      .set({ avatarKey: uploaded.key })
      .where(eq(users.id, user.id));

    if (user.avatarKey && user.avatarKey !== uploaded.key) {
      await deleteStorageObject(user.avatarKey);
    }

    revalidatePath("/");
    revalidatePath("/profile");
    revalidatePath(`/u/${user.username}`);

    return NextResponse.json({
      ok: true,
      key: uploaded.key,
      url: uploaded.url,
    });
  } catch (err) {
    console.error("Avatar upload failed:", err);
    return NextResponse.json(
      { error: "Failed to upload avatar to Neon Object Storage." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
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
      await deleteStorageObject(previousKey);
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
