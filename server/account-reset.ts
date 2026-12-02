import { Router } from "express";
import crypto from "node:crypto";
import { transaction } from "./db";
import { requireChartManager, lockSharedChart, sharedChartSnapshot, deleteSharedChart, linkedImportVersions, resettableAccountCount } from "./shared-accounts";

export function accountReset({ access, writer, fail }: any) {
  const router = Router();
  const versionLabel = (v: { report: string; id: number; name: string | null }) => `${v.report} Version ${v.id}${v.name ? ` (${v.name})` : ""}`;
  const blockIfLinked = async (db: any) => {
    const linked = await linkedImportVersions(db);
    if (linked.length) throw fail(`Reset is unavailable while uploaded figures use the Chart of Accounts. Unlink ${linked.map(versionLabel).join(", ")} first.`, 409);
  };
  // Whether Reset can be used: blocked while any uploaded version is still linked.
  router.get("/accounts/reset-status", async (req: any, res) => {
    await access(req);
    const linked = await transaction(async db => linkedImportVersions(db));
    res.json({ linked, available: !linked.length, message: linked.length
      ? `Unlink ${linked.map(versionLabel).join(", ")} before resetting the Chart of Accounts.` : null });
  });
  router.post("/accounts/reset-preview", async (req: any, res) => {
    requireChartManager(req.user);
    const [cid] = await access(req);
    const preview = await transaction(async db => {
      await lockSharedChart(db);
      await blockIfLinked(db);
      const summary = await sharedChartSnapshot(db);
      const count = await resettableAccountCount(db);
      if (!count) throw fail("There are no shared accounts to reset.");
      const id = crypto.randomUUID();
      await db.query("INSERT INTO account_reset_previews(id,company_id,user_id,snapshot) VALUES($1,$2,$3,$4)",
        [id, cid, req.user.id, summary.snapshot]);
      return { id, count, kept: summary.count - count, companyCount: summary.companyCount, scope: "all-companies" };
    });
    res.json(preview);
  });
  router.post("/accounts/reset", async (req: any, res) => {
    requireChartManager(req.user);
    const [cid] = await access(req);
    if (req.body.confirmation !== "RESET ALL COMPANIES" || req.body.scope !== "all-companies" || !/^[0-9a-f-]{36}$/.test(req.body.previewId ?? ""))
      throw fail("Review the all-company warning and type RESET ALL COMPANIES to confirm.");
    try {
      const result = await transaction(async db => {
        await lockSharedChart(db);
        const preview = (await db.query("SELECT * FROM account_reset_previews WHERE id=$1 AND company_id=$2 AND user_id=$3 FOR UPDATE",
          [req.body.previewId, cid, req.user.id])).rows[0];
        if (!preview) throw fail("Reset confirmation not found. Start again.", 404);
        if (preview.result) return preview.result;
        if (new Date(preview.expires_at).getTime() <= Date.now()) throw fail("Confirmation expired. Cancel and start again.", 409);
        // Match import lock ordering: previews before accounts.
        await db.query("LOCK TABLE account_import_previews IN SHARE ROW EXCLUSIVE MODE");
        await db.query("LOCK TABLE accounts IN SHARE ROW EXCLUSIVE MODE");
        await blockIfLinked(db);
        const summary = await sharedChartSnapshot(db);
        if (summary.snapshot !== preview.snapshot) throw fail("Accounts or companies changed after the warning. Cancel and review the reset again.", 409);
        // Foreign keys deliberately prevent deleting accounts used by financial records.
        const deleted = await deleteSharedChart(db);
        await db.query("INSERT INTO audit_logs(company_id,user_id,action,entity,entity_id) VALUES($1,$2,$3,'accounts',$4)",
          [cid, req.user.id, `Reset shared Chart of Accounts for ALL companies: deleted ${deleted} definitions`, String(cid)]);
        const outcome = { deleted, scope: "all-companies" };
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
