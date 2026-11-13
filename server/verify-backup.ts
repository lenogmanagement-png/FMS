import pg from "pg";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
const source = process.env.DATABASE_URL;
if (!source) throw Error("DATABASE_URL is required");
await fs.mkdir("backups", { recursive: true });
const name = "lfms_restore_" + Date.now(),
  file = "backups/restore-verification.dump";
const sourcePool = new pg.Pool({ connectionString: source });
const url = new URL(source);
url.pathname = "/" + name;
const restoredUrl = url.toString();
let created = false;
function command(cmd: string, args: string[]) {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0)
    throw Error(cmd + " failed: " + r.stderr.replaceAll(source!, "[database]"));
}
try {
  command("pg_dump", ["--format=custom", "--file=" + file, source]);
  await sourcePool.query(`CREATE DATABASE "${name}"`);
  created = true;
  command("pg_restore", [
    "--exit-on-error",
    "--no-owner",
    "--no-privileges",
    "--dbname=" + restoredUrl,
    file,
  ]);
  const restored = new pg.Pool({ connectionString: restoredUrl });
  try {
    const sql =
      "SELECT (SELECT COUNT(*) FROM journal_entries)::text entries,(SELECT COUNT(*) FROM journal_lines)::text lines,(SELECT SUM(debit-credit) FROM journal_lines)::text difference,(SELECT COUNT(*) FROM attachments)::text attachments";
    const a = (await sourcePool.query(sql)).rows[0],
      b = (await restored.query(sql)).rows[0];
    if (JSON.stringify(a) !== JSON.stringify(b))
      throw Error("Restored ledger does not match source");
    if (Number(b.difference) !== 0)
      throw Error("Restored ledger is unbalanced");
    console.log(
      JSON.stringify({
        result: "Passed",
        source: a,
        restored: b,
        note: "Attachment metadata verified. File contents require a separate uploads volume backup.",
      }),
    );
  } finally {
    await restored.end();
  }
} finally {
  if (created) await sourcePool.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  await sourcePool.end();
}
