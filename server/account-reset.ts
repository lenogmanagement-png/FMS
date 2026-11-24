import { Router } from "express";
import crypto from "node:crypto";
import { query, transaction } from "./db";

const fingerprint = (rows: unknown[]) => crypto.createHash("sha256").update(JSON.stringify(rows)).digest("hex");

export function accountReset({ access, writer, fail }: any) {
  const router = Router();
  router.post("/accounts/reset-preview", async (req: any, res) => {
    writer(req.user);
    const [cid] = await access(req);
    const accounts = await query("SELECT * FROM accounts WHERE company_id=$1 ORDER BY id", [cid]);
    if (!accounts.length) throw fail("There are no accounts to reset.");
    const id = crypto.randomUUID();
    await query("INSERT INTO account_reset_previews(id,company_id,user_id,snapshot) VALUES($1,$2,$3,$4)",
      [id, cid, req.user.id, fingerprint(accounts)]);
    res.json({ id, count: accounts.length });
  });
  router.post("/accounts/reset", async (req: any, res) => {
    writer(req.user);
    const [cid] = await access(req);
    if (req.body.confirmation !== "RESET" || !/^[0-9a-f-]{36}$/.test(req.body.previewId ?? ""))
      throw fail("Review the warning and type RESET to confirm.");
    try {
      const result = await transaction(async db => {
        const preview = (await db.query("SELECT * FROM account_reset_previews WHERE id=$1 AND company_id=$2 AND user_id=$3 FOR UPDATE",
          [req.body.previewId, cid, req.user.id])).rows[0];
        if (!preview) throw fail("Reset confirmation not found. Start again.", 404);
        if (preview.result) return preview.result;
        if (new Date(preview.expires_at).getTime() <= Date.now()) throw fail("Confirmation expired. Cancel and start again.", 409);
        // Match import lock ordering: previews before accounts.
        await db.query("LOCK TABLE account_import_previews IN SHARE ROW EXCLUSIVE MODE");
        await db.query("LOCK TABLE accounts IN SHARE ROW EXCLUSIVE MODE");
        const accounts = (await db.query("SELECT * FROM accounts WHERE company_id=$1 ORDER BY id", [cid])).rows;
        if (fingerprint(accounts) !== preview.snapshot) throw fail("Accounts changed after the warning. Cancel and review the reset again.", 409);
        // Foreign keys deliberately prevent deleting accounts used by financial records.
        const deleted = await db.query("DELETE FROM accounts WHERE company_id=$1 RETURNING id", [cid]);
        await db.query("DELETE FROM import_record_references WHERE company_id=$1 AND entity='accounts'", [cid]);
        await db.query("DELETE FROM account_import_previews WHERE company_id=$1", [cid]);
        await db.query("INSERT INTO audit_logs(company_id,user_id,action,entity,entity_id) VALUES($1,$2,$3,'accounts',$4)",
          [cid, req.user.id, `Reset Chart of Accounts: deleted ${deleted.rowCount} accounts`, String(cid)]);
        const outcome = { deleted: deleted.rowCount };
        await db.query("UPDATE account_reset_previews SET result=$2 WHERE id=$1", [preview.id, JSON.stringify(outcome)]);
        return outcome;
      });
      res.json(result);
    } catch (error: any) {
      if (error.code === "23503") throw fail("Reset blocked: accounts are linked to financial records, budgets or bank accounts. No accounts were deleted. Resolve those links before resetting.", 409);
      throw error;
    }
  });
  return router;
}
