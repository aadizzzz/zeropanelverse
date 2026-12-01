export type AllowedImageMime =
  | "image/png"
  | "image/jpeg"
  | "image/webp"
  | "image/gif";

const ALLOWED_POSTER_HOSTS = new Set([
  "s4.anilist.co",
  "s3.anilist.co",
  "s2.anilist.co",
  "s1.anilist.co",
  "anilist.co",
]);

/**
 * Escapes PostgreSQL LIKE/ILIKE wildcard characters so user search queries
 * cannot cause backtracking/wildcard scans.
 */
export function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Extracts the client IP from standard proxy headers without trusting spoofed
 * multi-hop entries.
 */
export function getClientIp(req: Request): string {
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return "unknown";
}

function resolveExpectedHosts(req: Request): Set<string> {
  const hosts = new Set<string>();

  const rawHost = req.headers.get("host")?.split(",")[0]?.trim().toLowerCase();
  if (rawHost) hosts.add(rawHost);

  const forwardedHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedHost && (hosts.size === 0 || forwardedHost === rawHost || forwardedHost.endsWith(".vercel.app"))) {
    hosts.add(forwardedHost);
  }

  for (const candidate of [process.env.NEXT_PUBLIC_SITE_URL, process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined]) {
    if (!candidate) continue;
    try {
      hosts.add(new URL(candidate).host.toLowerCase());
    } catch {
      // Ignore malformed optional URL env var
    }
  }

  return hosts;
}

/**
 * Verifies same-origin intent on mutating HTTP endpoints.
 * Rejects cross-site Sec-Fetch-Site headers and enforces matching Origin or Referer host.
 */
export function isSameOriginRequest(req: Request): boolean {
  const secFetchSite = req.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const expectedHosts = resolveExpectedHosts(req);
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return expectedHosts.size > 0 && expectedHosts.has(originHost);
    } catch {
      return false;
    }
  }

  const referer = req.headers.get("referer");
  if (referer) {
    try {
      const refererHost = new URL(referer).host.toLowerCase();
      return expectedHosts.size > 0 && expectedHosts.has(refererHost);
    } catch {
      return false;
    }
  }

  // If browser fetch metadata explicitly says cors/no-cors without Origin/Referer, fail closed
  const secFetchMode = req.headers.get("sec-fetch-mode")?.toLowerCase();
  if (secFetchMode && secFetchMode !== "same-origin" && secFetchMode !== "navigate") {
    return false;
  }

  return secFetchSite === "same-origin" || secFetchSite === "none" || !secFetchSite;
}

/**
 * Inspects leading binary magic bytes to determine the actual image format.
 */
export function sniffImageMime(buf: Buffer): AllowedImageMime | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // GIF: GIF87a or GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return "image/gif";
  }

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

/**
 * Validates that stored or rendered poster URLs use safe local paths or allowlisted HTTPS hosts.
 */
export function isAllowedPosterUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/posters/")) return trimmed;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" && ALLOWED_POSTER_HOSTS.has(parsed.hostname.toLowerCase())) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
