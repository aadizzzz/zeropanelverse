import { createRealtime } from "@neon/realtime/server";
import { drizzleAdapter } from "@neon/realtime-drizzle";

export function getRealtimeUrl(): string | null {
  const candidates = [
    process.env.NEON_REALTIME_URL,
    process.env.NEXT_PUBLIC_NEON_REALTIME_URL,
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed && (trimmed.startsWith("wss://") || trimmed.startsWith("ws://"))) {
      return trimmed;
    }
  }
  return null;
}

export function hasRealtimeConfig(): boolean {
  return Boolean(
    process.env.NEON_REALTIME_SECRET &&
      process.env.DATABASE_URL &&
      getRealtimeUrl()
  );
}

export function getRealtimeDatabaseName(): string {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error("DATABASE_URL is not configured.");
  }
  try {
    const pathname = new URL(dbUrl).pathname.replace(/^\/+/, "");
    if (pathname) return decodeURIComponent(pathname);
  } catch {
    // fallback if connection string uses non-standard formatting
  }
  return "neondb";
}

function createRealtimeServer() {
  const secret = process.env.NEON_REALTIME_SECRET;
  if (!secret) {
    throw new Error("NEON_REALTIME_SECRET is not configured.");
  }
  return createRealtime({
    secret,
    db: getRealtimeDatabaseName(),
    adapter: drizzleAdapter(),
    debugMode: process.env.NODE_ENV === "development",
  });
}

type DrizzleRealtimeServer = ReturnType<typeof createRealtimeServer>;

let realtimeSingleton: DrizzleRealtimeServer | null = null;

export function getRealtime(): DrizzleRealtimeServer {
  if (!realtimeSingleton) {
    realtimeSingleton = createRealtimeServer();
  }
  return realtimeSingleton;
}
