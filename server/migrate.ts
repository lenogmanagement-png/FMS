import { pool } from "./db";
import fs from "node:fs/promises";

export async function migrate() {
  const db = await pool.connect();
  try {
    await db.query(
      "SELECT pg_advisory_lock(hashtext('lfms_schema_migrations'))",
    );
    await db.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY, applied_at timestamptz DEFAULT now())",
    );
    for (const version of (await fs.readdir("migrations"))
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      if (
        (
          await db.query("SELECT 1 FROM schema_migrations WHERE version=$1", [
            version,
          ])
        ).rowCount
      )
        continue;
      try {
        await db.query("BEGIN");
        await db.query(await fs.readFile("migrations/" + version, "utf8"));
        await db.query("INSERT INTO schema_migrations(version) VALUES($1)", [
          version,
        ]);
        await db.query("COMMIT");
      } catch (error) {
        await db.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    await db.query(
      "SELECT pg_advisory_unlock(hashtext('lfms_schema_migrations'))",
    );
    db.release();
  }
}
if (process.argv[1]?.endsWith("migrate.ts")) migrate().then(() => pool.end());
