import pg from "pg";
import fs from "fs";
import path from "path";

// Read DATABASE_URL from .env.local
const envLocalPath = path.join(process.cwd(), ".env.local");
let dbUrl = process.env.DATABASE_URL;
if (!dbUrl && fs.existsSync(envLocalPath)) {
  const envContent = fs.readFileSync(envLocalPath, "utf-8");
  const match = envContent.match(/DATABASE_URL=["']?([^"'\r\n]+)["']?/);
  if (match) dbUrl = match[1];
}

if (!dbUrl) {
  console.log("No DATABASE_URL found. Skipping remote DB sync.");
  process.exit(0);
}

const pool = new pg.Pool({
  connectionString: dbUrl.replace("sslmode=require", "sslmode=verify-full"),
});

async function sync() {
  const countRes = await pool.query("SELECT count(*)::int AS count FROM titles;");
  console.log("Database connected! Current titles count:", countRes.rows[0].count);

  const existingJJK = await pool.query(
    "SELECT id FROM titles WHERE slug = 'jujutsu-kaisen-culling-game';",
  );
  console.log("JJK Culling Game in DB:", existingJJK.rows.length > 0 ? "Exists" : "Missing");
  await pool.end();
}

sync().catch(async (err) => {
  console.error("DB check failed:", err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
