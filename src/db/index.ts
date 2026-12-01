import { setDefaultResultOrder } from "node:dns";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

setDefaultResultOrder("ipv4first");

function normalizeNeonDatabaseUrl(url: string | undefined): string {
  if (!url) {
    return "postgresql://postgres:postgres@127.0.0.1:5432/placeholder_db";
  }

  // Strip surrounding quotes if present and upgrade sslmode=require to verify-full
  // to keep standard certificate verification without pg v9 deprecation warnings.
  return url
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace("sslmode=require", "sslmode=verify-full");
}

const databaseUrl = normalizeNeonDatabaseUrl(process.env.DATABASE_URL);

const globalForDb = globalThis as typeof globalThis & {
  __neonPgPool?: Pool;
};

export const pool =
  globalForDb.__neonPgPool ??
  new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 10000,
    max: 5,
    idleTimeoutMillis: 15000,
    allowExitOnIdle: true,
  });

if (!globalForDb.__neonPgPool) {
  // Prevent unhandled pool error events when Neon compute scales to zero.
  pool.on("error", (error) => {
    console.error("[pg pool] idle client error:", error);
  });
}

if (process.env.NODE_ENV !== "production") {
  globalForDb.__neonPgPool = pool;
}

export const db = drizzle(pool, { schema });
