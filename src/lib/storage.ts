import { createHash, randomUUID } from "node:crypto";
import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";

export const AVATAR_BUCKET = "uploads";
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

let uploadsBucket: Files | null = null;

export function hasObjectStorageConfig(): boolean {
  return Boolean(
    process.env.AWS_ACCESS_KEY_ID &&
      process.env.AWS_SECRET_ACCESS_KEY &&
      process.env.AWS_ENDPOINT_URL_S3
  );
}

export function getUploadsBucket(): Files {
  if (!hasObjectStorageConfig()) {
    throw new Error(
      "Neon Object Storage env vars (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_ENDPOINT_URL_S3) are missing."
    );
  }
  if (!uploadsBucket) {
    uploadsBucket = new Files({
      adapter: neon({ bucket: AVATAR_BUCKET }),
    });
  }
  return uploadsBucket;
}

export function isAllowedAvatarMime(mime: string): boolean {
  return Object.prototype.hasOwnProperty.call(ALLOWED_MIME_EXT, mime.toLowerCase());
}

export function buildAvatarKey(userId: number, contentType: string): string {
  const ext = ALLOWED_MIME_EXT[contentType.toLowerCase()];
  if (!ext) {
    throw new Error(`Unsupported avatar content type: ${contentType}`);
  }
  return `avatars/user-${userId}-${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
}

export function avatarUrlForUser(
  username: string,
  avatarKey: string | null | undefined
): string | null {
  if (!avatarKey || !username) return null;
  const version = createHash("sha256").update(avatarKey).digest("hex").slice(0, 8);
  return `/api/avatars/${encodeURIComponent(username.toLowerCase())}?v=${version}`;
}

export async function uploadAvatarObject(
  userId: number,
  data: Buffer,
  contentType: string
): Promise<{ key: string }> {
  const bucket = getUploadsBucket();
  const key = buildAvatarKey(userId, contentType);
  await bucket.upload(key, data, {
    contentType,
    cacheControl: "private, max-age=31536000",
  });
  return { key };
}

export async function downloadStorageObject(key: string): Promise<{
  body: ReadableStream<Uint8Array>;
  contentType: string;
  size: number;
  etag?: string;
} | null> {
  if (!key || !key.startsWith("avatars/") || !hasObjectStorageConfig()) return null;
  try {
    const bucket = getUploadsBucket();
    const stored = await bucket.download(key, { as: "stream" });
    const rawType = (stored.contentType || "").toLowerCase();
    let contentType = isAllowedAvatarMime(rawType) ? rawType : "";
    if (!contentType) {
      if (key.endsWith(".png")) contentType = "image/png";
      else if (key.endsWith(".jpg") || key.endsWith(".jpeg")) contentType = "image/jpeg";
      else if (key.endsWith(".webp")) contentType = "image/webp";
      else if (key.endsWith(".gif")) contentType = "image/gif";
      else contentType = "application/octet-stream";
    }
    return {
      body: stored.stream(),
      contentType,
      size: stored.size,
      etag: stored.etag,
    };
  } catch {
    return null;
  }
}

export async function getSignedStorageUrl(
  key: string | null | undefined,
  expiresIn = 3600
): Promise<string | null> {
  if (!key || !hasObjectStorageConfig()) return null;
  try {
    const bucket = getUploadsBucket();
    return await bucket.url(key, { expiresIn });
  } catch {
    return null;
  }
}

export async function deleteStorageObject(
  key: string | null | undefined,
  expectedUserId?: number
): Promise<void> {
  if (!key || !key.startsWith("avatars/") || !hasObjectStorageConfig()) return;
  if (
    typeof expectedUserId === "number" &&
    !key.startsWith(`avatars/user-${expectedUserId}-`)
  ) {
    return;
  }
  try {
    const bucket = getUploadsBucket();
    await bucket.delete(key);
  } catch {
    // Best-effort cleanup of replaced or removed avatar objects
  }
}

export async function probeObjectStorage(): Promise<{
  configured: boolean;
  ok: boolean;
  error?: string;
}> {
  if (!hasObjectStorageConfig()) {
    return {
      configured: false,
      ok: false,
      error: "Object storage is not configured.",
    };
  }
  try {
    const bucket = getUploadsBucket();
    await bucket.list({ prefix: "avatars/" });
    return {
      configured: true,
      ok: true,
    };
  } catch {
    return {
      configured: true,
      ok: false,
      error: "Object storage probe failed.",
    };
  }
}
