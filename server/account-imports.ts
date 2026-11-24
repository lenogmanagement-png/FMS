import { Router } from "express";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import { query, transaction } from "./db";
import { parseAccountWorkbook, type ImportAccount } from "./account-import-parser";
import { requireChartManager, lockSharedChart, syncSharedAccounts } from "./shared-accounts";

export function accountImports({ access, writer, fail, upload, uploadGuard }: any) {
  const router = Router();
  router.post("/account-imports/preview", uploadGuard, upload.single("file"), async (req: any, res) => {
    try {
      requireChartManager(req.user);
      if (req.query.company === "all") throw fail("Select one company before importing.");
      const [cid] = await access(req);
      if (!req.file || !req.file.originalname.toLowerCase().endsWith(".xlsx")) throw fail("Choose an .xlsx file.");
      const rows = await parseAccountWorkbook(req.file.path,
        await query("SELECT id,name FROM account_categories ORDER BY sort_order"),
        await query("SELECT code,type,parent_code FROM shared_accounts"));
      const id = crypto.randomUUID();
      await query("INSERT INTO account_import_previews(id,company_id,user_id,filename,rows) VALUES($1,$2,$3,$4,$5)",
        [id, cid, req.user.id, req.file.originalname.slice(0, 180), JSON.stringify(rows)]);
      res.json({ id, companyId: cid, filename: req.file.originalname, rows });
    } finally {
      if (req.file) await fs.unlink(req.file.path).catch(() => {});
    }
  });
  router.delete("/account-imports/:id", async (req: any, res) => {
    requireChartManager(req.user);
    const [cid] = await access(req);
    await query("DELETE FROM account_import_previews WHERE id=$1 AND company_id=$2 AND user_id=$3 AND result IS NULL",
      [req.params.id, cid, req.user.id]);
    res.json({ ok: true });
  });
  router.post("/account-imports/:id/confirm", async (req: any, res) => {
    requireChartManager(req.user);
    if (req.query.company === "all") throw fail("Select one company before importing.");
    const [cid] = await access(req);
    const result = await transaction(async db => {
      await lockSharedChart(db);
      const preview = (await db.query(
        "SELECT * FROM account_import_previews WHERE id=$1 AND company_id=$2 AND user_id=$3 FOR UPDATE",
        [req.params.id, cid, req.user.id])).rows[0];
      if (!preview) throw fail("Preview not found. Upload the file again.", 404);
      if (preview.result) return preview.result;
      if (new Date(preview.expires_at).getTime() <= Date.now()) throw fail("Preview expired. Reset and upload again.");
      const rows: ImportAccount[] = preview.rows;
      if (rows.some(r => r.errors.length)) throw fail("Resolve all preview errors before importing.");
      // Prevent account edits/creation from changing the reviewed hierarchy during commit.
      const existing = (await db.query("SELECT code,type,parent_code FROM shared_accounts")).rows;
      const existingCodes = new Set(existing.map(a => a.code));
      if (rows.some(r => (r.action === "Skip") !== existingCodes.has(r.code)))
        throw fail("Shared accounts changed after preview. Reset and preview the file again.", 409);
      const hierarchy = new Map<string, any>(rows.map(r => [r.code, r]));
      existing.forEach(a => hierarchy.set(a.code, a));
      for (const row of rows.filter(r => r.action === "Create")) {
        const seen = new Set([row.code]);
        let parent = row.parent_code;
        while (parent) {
          const p = hierarchy.get(parent);
          if (!p || p.type !== row.type || seen.has(parent))
            throw fail("Account hierarchy changed. Reset and preview again.", 409);
          seen.add(parent); parent = p.parent_code;
        }
      }
      const batch = (await db.query(
        "INSERT INTO import_batches(company_id,module,filename,created_by,record_count) VALUES($1,'accounts',$2,$3,$4) RETURNING id",
        [cid, preview.filename, req.user.id, rows.length])).rows[0];
      let inserted = 0;
      for (const row of rows.filter(r => r.action === "Create")) {
        await db.query(
          "INSERT INTO shared_accounts(code,name,type,parent_code,category_id,currency) VALUES($1,$2,$3,$4,$5,$6)",
          [row.code, row.name, row.type, row.parent_code, row.category_id, row.currency]);
        inserted++;
      }
      await syncSharedAccounts(db);
      await db.query(`INSERT INTO import_record_references(batch_id,company_id,entity,record_id)
        SELECT $1,a.company_id,'accounts',a.id FROM accounts a WHERE a.code=ANY($2::text[])`,
        [batch.id, rows.filter(r => r.action === "Create").map(r => r.code)]);
      const result = { inserted, skipped: rows.length - inserted, batchId: batch.id };
      await db.query("INSERT INTO audit_logs(company_id,user_id,action,entity,entity_id) VALUES($1,$2,'Import accounts','import_batch',$3)",
        [cid, req.user.id, batch.id]);
      await db.query("UPDATE account_import_previews SET result=$1 WHERE id=$2", [JSON.stringify(result), preview.id]);
      return result;
    });
    res.json(result);
  });
  return router;
}
