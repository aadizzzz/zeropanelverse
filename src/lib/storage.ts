import { randomUUID } from "node:crypto";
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

export async function uploadAvatarObject(
  userId: number,
  data: Buffer,
  contentType: string
): Promise<{ key: string; url: string }> {
  const bucket = getUploadsBucket();
  const key = buildAvatarKey(userId, contentType);
  await bucket.upload(key, data, {
    contentType,
    cacheControl: "private, max-age=31536000",
  });
  const url = await bucket.url(key, { expiresIn: 3600 });
  return { key, url };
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

export async function deleteStorageObject(key: string | null | undefined): Promise<void> {
  if (!key || !key.startsWith("avatars/") || !hasObjectStorageConfig()) return;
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
  bucket: string;
  objectCountSample: number;
  error?: string;
}> {
  if (!hasObjectStorageConfig()) {
    return {
      configured: false,
      ok: false,
      bucket: AVATAR_BUCKET,
      objectCountSample: 0,
      error: "Missing AWS S3 credentials for Neon Object Storage",
    };
  }
  try {
    const bucket = getUploadsBucket();
    const listed = await bucket.list({ prefix: "avatars/" });
    const count = Array.isArray(listed) ? listed.length : 0;
    return {
      configured: true,
      ok: true,
      bucket: AVATAR_BUCKET,
      objectCountSample: count,
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      bucket: AVATAR_BUCKET,
      objectCountSample: 0,
      error: err instanceof Error ? err.message : "Object Storage probe failed",
    };
  }
}
