import { Router } from "express";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import { z } from "zod";
import { query, transaction } from "./db";
import { lockSharedChart } from "./shared-accounts";
import { BS_CATEGORIES, PL_CATEGORIES, parseStatementWorkbook, suggestCompany, type ImportKind, type StatementEntry } from "./profit-loss-import-parser";

// Profit and Loss, Balance Sheet and Budget imports share one workflow; each has
// its own tables (and so its own version numbers) and route prefix.
const KINDS: Record<ImportKind, { table: string; route: string; label: string; fileHint: string }> = {
  profit_loss: { table: "profit_loss", route: "profit-loss-imports", label: "Profit and Loss", fileHint: "AutoCount Profit and Loss" },
  balance_sheet: { table: "balance_sheet", route: "balance-sheet-imports", label: "Balance Sheet", fileHint: "AutoCount Balance Sheet" },
  budget: { table: "budget", route: "budget-imports", label: "Budget", fileHint: "budget" },
};

// Budget is one consolidated group budget: its rows use company 0 (see migration 018).
export const GROUP_BUDGET_ID = 0;
const GROUP_BUDGET = { id: GROUP_BUDGET_ID, name: "Consolidated (all companies)", short_name: "Group" };

const MAX_FILES = 20;
const confirmSchema = z.object({
  versionId: z.number().int().positive().optional(),
  name: z.string().trim().max(80, "Keep the version name to 80 characters or fewer.").optional(),
  assignments: z.array(z.object({
    key: z.string(),
    companyId: z.number().int().nonnegative(),
    mtd: z.object({ year: z.number().int().min(2000).max(2100), month: z.number().int().min(1).max(12) }).nullable(),
  })).min(1),
});

export function profitLossImports(deps: any) {
  const router = Router();
  for (const kind of Object.keys(KINDS) as ImportKind[]) router.use(statementImports(kind, deps));
  return router;
}

function statementImports(kind: ImportKind, { access, writer, fail, upload, uploadGuard }: any) {
  const router = Router();
  const { table: t, route, label: reportLabel, fileHint } = KINDS[kind];
  // Table names come from the fixed KINDS map above, never from user input.
  const T = { previews: `${t}_import_previews`, versions: `${t}_import_versions`, periods: `${t}_import_periods`, values: `${t}_import_values` };
  const sql = (text: string) => text
    .replace(/profit_loss_import_(previews|versions|periods|values)/g, (_, part: keyof typeof T) => T[part])
    .replace(/profit_loss_import_version'/g, `${t}_import_version'`)
    .replace(/Profit and Loss/g, reportLabel);
  const q = (text: string, params?: any[]) => query(sql(text), params);
  const dbq = (db: any, text: string, params?: any[]): Promise<{ rows: any[] }> => db.query(sql(text), params);
  const group = kind === "budget";
  // Management sees every company; other roles only the company in scope.
  // The group budget needs group (management) access.
  const allowedCompanies = async (req: any): Promise<number[]> => group
    ? (await access({ ...req, query: { company: "all" } }, true), [GROUP_BUDGET_ID])
    : access({ ...req, query: { company: "all" } }, true).catch(() => access(req));
  const companyAccess = async (req: any, companyId: number) => {
    if (group) {
      if (companyId !== GROUP_BUDGET_ID) throw fail("Budget is a consolidated budget for all companies.");
      await access({ ...req, query: { company: "all" } }, true);
      return companyId;
    }
    const [id] = await access({ ...req, query: { company: String(companyId) } });
    return id as number;
  };
  // Audit rows reference a real company; group budget entries are logged without one.
  const auditCompany = (companyId: number) => group ? null : companyId;

  router.get(`/${route}`, async (req: any, res) => {
    const companies = await allowedCompanies(req);
    // Newest upload first. A period is "in use" when this version is the most
    // recently applied version for that company and month.
    res.json(await q(
      `WITH winners AS (
         SELECT DISTINCT ON (p.company_id,p.year,p.month) p.company_id,p.year,p.month,p.version_id
         FROM profit_loss_import_periods p JOIN profit_loss_import_versions v ON v.id=p.version_id
         ORDER BY p.company_id,p.year,p.month,v.applied_at DESC,v.id DESC)
       SELECT v.id,v.name,v.created_at,v.applied_at,v.edited_at,v.unlinked_at,v.filenames,u.name AS created_by,e.name AS edited_by,
         count(*)::int AS period_count,
         count(w.version_id) FILTER (WHERE v.unlinked_at IS NULL)::int AS active_count,
         (SELECT json_agg(x ORDER BY x.name) FROM (
            SELECT p2.company_id AS id, COALESCE(c.name,$2) AS name, string_agg(to_char(make_date(p2.year,p2.month,1),'Mon YYYY'),', ' ORDER BY p2.year,p2.month) AS months,
              array_agg(DISTINCT p2.filename) AS filenames
            FROM profit_loss_import_periods p2 LEFT JOIN companies c ON c.id=p2.company_id
            WHERE p2.version_id=v.id GROUP BY p2.company_id,c.name) x) AS companies
       FROM profit_loss_import_versions v
       JOIN users u ON u.id=v.created_by
       LEFT JOIN users e ON e.id=v.edited_by
       JOIN profit_loss_import_periods p ON p.version_id=v.id
       LEFT JOIN winners w ON w.version_id=v.id AND w.company_id=p.company_id AND w.year=p.year AND w.month=p.month
       WHERE NOT EXISTS (SELECT 1 FROM profit_loss_import_periods q WHERE q.version_id=v.id AND NOT q.company_id=ANY($1))
       GROUP BY v.id,u.name,e.name
       ORDER BY v.id DESC LIMIT 50`, [companies, GROUP_BUDGET.name]));
  });

  router.post(`/${route}/versions/:id/apply`, async (req: any, res) => {
    writer(req.user);
    const id = z.coerce.number().int().positive().parse(req.params.id);
    const companyIds = (await q("SELECT DISTINCT company_id FROM profit_loss_import_periods WHERE version_id=$1", [id])).map((r: any) => r.company_id);
    if (!companyIds.length) throw fail("Upload version not found.", 404);
    for (const companyId of companyIds) await companyAccess(req, companyId);
    await transaction(async db => {
      // Re-applying runs the same account checks as a new upload, against the current chart.
      await lockSharedChart(db);
      const problems = (await dbq(db, `SELECT DISTINCT v.account_code AS code, s.code IS NULL AS missing
        FROM profit_loss_import_values v LEFT JOIN shared_accounts s ON s.code=v.account_code
        WHERE v.version_id=$1 AND (s.code IS NULL OR s.category_id IS NULL OR NOT s.category_id=ANY($2)) ORDER BY 1`,
        [id, kind === "balance_sheet" ? BS_CATEGORIES : PL_CATEGORIES])).rows;
      if (problems.length) {
        const list = (rows: any[]) => rows.slice(0, 10).map(r => r.code).join(", ") + (rows.length > 10 ? ` and ${rows.length - 10} more` : "");
        const missing = problems.filter(p => p.missing), wrong = problems.filter(p => !p.missing);
        throw fail(`Version ${id} cannot be applied: ${[
          missing.length ? `account${missing.length > 1 ? "s" : ""} ${list(missing)} ${missing.length > 1 ? "are" : "is"} not in the Chart of Accounts` : "",
          wrong.length ? `account${wrong.length > 1 ? "s" : ""} ${list(wrong)} ${wrong.length > 1 ? "are" : "is"} not assigned to a ${kind === "balance_sheet" ? "Balance Sheet" : "Profit and Loss"} category` : "",
        ].filter(Boolean).join("; ")}. Update the Chart of Accounts, or upload a corrected file.`, 409);
      }
      await dbq(db, "UPDATE profit_loss_import_versions SET applied_at=now(), unlinked_at=NULL WHERE id=$1", [id]);
      for (const companyId of companyIds)
        await dbq(db, "INSERT INTO audit_logs(company_id,user_id,action,entity,entity_id) VALUES($1,$2,'Apply Profit and Loss import version','profit_loss_import_version',$3)",
          [auditCompany(companyId), req.user.id, String(id)]);
    });
    res.json({ ok: true, versionId: id });
  });

  // Unlink: the version stays the latest for its months but its figures stop being used,
  // so those months read as if no file was uploaded. Files are kept; Apply re-links.
  router.post(`/${route}/versions/:id/unlink`, async (req: any, res) => {
    writer(req.user);
    const id = z.coerce.number().int().positive().parse(req.params.id);
    const companyIds = (await q("SELECT DISTINCT company_id FROM profit_loss_import_periods WHERE version_id=$1", [id])).map((r: any) => r.company_id);
    if (!companyIds.length) throw fail("Upload version not found.", 404);
    for (const companyId of companyIds) await companyAccess(req, companyId);
    await transaction(async db => {
      await dbq(db, "UPDATE profit_loss_import_versions SET applied_at=now(), unlinked_at=now() WHERE id=$1", [id]);
      for (const companyId of companyIds)
        await dbq(db, "INSERT INTO audit_logs(company_id,user_id,action,entity,entity_id) VALUES($1,$2,'Unlink Profit and Loss import version','profit_loss_import_version',$3)",
          [auditCompany(companyId), req.user.id, String(id)]);
    });
    res.json({ ok: true, versionId: id });
  });

  // Rename only; figures are untouched. Blank name falls back to "Version N".
  router.patch(`/${route}/versions/:id`, async (req: any, res) => {
    writer(req.user);
    const id = z.coerce.number().int().positive().parse(req.params.id);
    const { name } = z.object({ name: confirmSchema.shape.name.unwrap() }).parse(req.body);
    const companyIds = (await q("SELECT DISTINCT company_id FROM profit_loss_import_periods WHERE version_id=$1", [id])).map((r: any) => r.company_id);
    if (!companyIds.length) throw fail("Upload version not found.", 404);
    for (const companyId of companyIds) await companyAccess(req, companyId);
    await transaction(async db => {
      await dbq(db, "UPDATE profit_loss_import_versions SET name=$2 WHERE id=$1", [id, name || null]);
      for (const companyId of companyIds)
        await dbq(db, "INSERT INTO audit_logs(company_id,user_id,action,entity,entity_id) VALUES($1,$2,'Rename Profit and Loss import version','profit_loss_import_version',$3)",
          [auditCompany(companyId), req.user.id, String(id)]);
    });
    res.json({ ok: true, versionId: id, name: name || null });
  });

  router.post(`/${route}/preview`, uploadGuard, upload.array("files", MAX_FILES), async (req: any, res) => {
    const files: any[] = req.files ?? [];
    try {
      writer(req.user);
      if (!files.length) throw fail(`Choose at least one ${fileHint} .xlsx file.`);
      if (files.some(f => !f.originalname.toLowerCase().endsWith(".xlsx"))) throw fail("Only .xlsx files are supported.");
      const chart = new Map((await q("SELECT code,name,category_id FROM shared_accounts")).map((a: any) => [a.code, a]));
      const allowed = await allowedCompanies(req);
      const companies = group ? [GROUP_BUDGET] : await q("SELECT id,name,short_name FROM companies WHERE id=ANY($1) ORDER BY id", [allowed]);
      // Optional company chosen per file in the dialog (parallel to files).
      let chosen: (number | null)[] = [];
      if (req.body?.companyIds) {
        const parsed = z.array(z.number().int().nonnegative()).safeParse(JSON.parse(String(req.body.companyIds)));
        if (!parsed.success || parsed.data.length !== files.length) throw fail("Each uploaded file must belong to one company.");
        if (parsed.data.some(id => !allowed.includes(id))) throw fail("Company access denied", 403);
        chosen = parsed.data;
      }
      const entries: StatementEntry[] = [];
      for (const [index, file] of files.entries()) {
        let sheets: StatementEntry[];
        try { sheets = await parseStatementWorkbook(file.path, file.originalname.slice(0, 180), chart as any, kind); }
        catch (e: any) { throw fail(`${file.originalname}: unable to read workbook (${e.message}).`); }
        for (const entry of sheets) {
          entry.key = crypto.randomUUID();
          entry.suggestedCompanyId = group ? GROUP_BUDGET_ID : chosen[index] ?? suggestCompany([entry.filename.replace(/\.xlsx$/i, ""), entry.sheet], companies);
          entries.push(entry);
        }
      }
      const id = crypto.randomUUID();
      await q("INSERT INTO profit_loss_import_previews(id,user_id,entries) VALUES($1,$2,$3)", [id, req.user.id, JSON.stringify(entries)]);
      res.json({ id, entries, companies });
    } finally {
      await Promise.all(files.map(f => fs.unlink(f.path).catch(() => {})));
    }
  });

  router.delete(`/${route}/:id`, async (req: any, res) => {
    await q("DELETE FROM profit_loss_import_previews WHERE id=$1 AND user_id=$2 AND result IS NULL", [req.params.id, req.user.id]);
    res.json({ ok: true });
  });

  router.post(`/${route}/:id/confirm`, async (req: any, res) => {
    writer(req.user);
    const { assignments, versionId, name } = confirmSchema.parse(req.body);
    const versionName = name || null;
    for (const a of assignments) await companyAccess(req, a.companyId);
    // Editing needs access to every company already in the version.
    if (versionId) {
      const existing = (await q("SELECT DISTINCT company_id FROM profit_loss_import_periods WHERE version_id=$1", [versionId])).map((r: any) => r.company_id);
      if (!existing.length) throw fail("Upload version not found.", 404);
      for (const companyId of existing) await companyAccess(req, companyId);
    }
    const result = await transaction(async db => {
      // Hold chart definitions steady while figures referencing them are written.
      await lockSharedChart(db);
      const preview = (await dbq(db, "SELECT * FROM profit_loss_import_previews WHERE id=$1 AND user_id=$2 FOR UPDATE",
        [req.params.id, req.user.id])).rows[0];
      if (!preview) throw fail("Preview not found. Upload the files again.", 404);
      if (preview.result) return preview.result;
      if (new Date(preview.expires_at).getTime() <= Date.now()) throw fail("Preview expired. Reset and upload again.", 409);
      const entries: StatementEntry[] = preview.entries;
      if (assignments.length !== entries.length || new Set(assignments.map(a => a.key)).size !== entries.length)
        throw fail("Assign a company to every uploaded statement.");
      const active = new Set((await dbq(db, "SELECT id FROM companies WHERE active")).rows.map((r: any) => r.id));
      const chart = new Map((await dbq(db, "SELECT code,category_id FROM shared_accounts")).rows.map((r: any) => [r.code, r.category_id]));
      const periods = new Map<string, { companyId: number; year: number; month: number; filename: string; entry: StatementEntry; index: number }>();
      for (const a of assignments) {
        const entry = entries.find(e => e.key === a.key);
        if (!entry) throw fail("Preview changed. Reset and upload again.", 409);
        const label = `${entry.filename} (${entry.sheet})`;
        if (entry.errors.length || entry.lines.some(l => l.errors.length)) throw fail(`${label} has errors. Correct the file, then Reset and upload again.`);
        if (!group && !active.has(a.companyId)) throw fail(`${label}: the selected company is disabled.`);
        if (entry.lines.some(l => chart.get(l.code) !== l.category_id))
          throw fail("Chart of Accounts changed after preview. Reset and upload again.", 409);
        const amountColumns = entry.columns.filter(c => c.kind !== "ignored");
        amountColumns.forEach((column, index) => {
          const period = column.kind === "mtd" ? a.mtd : { year: column.year!, month: column.month! };
          if (!period) throw fail(`${label}: choose the month for the M-T-D column.`);
          const key = `${a.companyId}-${period.year}-${period.month}`;
          if (periods.has(key)) throw fail(`${label}: the same company and month is included more than once in this upload.`);
          periods.set(key, { companyId: a.companyId, year: period.year, month: period.month, filename: entry.filename, entry, index });
        });
      }
      const replaced = [...new Set(assignments.map(a => a.companyId))];
      let version: { id: number };
      if (versionId) {
        version = (await dbq(db, "SELECT id FROM profit_loss_import_versions WHERE id=$1 FOR UPDATE", [versionId])).rows[0];
        if (!version) throw fail("Upload version not found.", 404);
        // Replace each re-uploaded company's statement in this version; other companies keep theirs.
        await dbq(db, "DELETE FROM profit_loss_import_values WHERE version_id=$1 AND company_id=ANY($2)", [versionId, replaced]);
        await dbq(db, "DELETE FROM profit_loss_import_periods WHERE version_id=$1 AND company_id=ANY($2)", [versionId, replaced]);
      } else {
        version = (await dbq(db, 
          "INSERT INTO profit_loss_import_versions(created_by,filenames,company_count,period_count,name) VALUES($1,$2,$3,$4,$5) RETURNING id",
          [req.user.id, [...new Set(entries.map(e => e.filename))], replaced.length, periods.size, versionName])).rows[0];
      }
      let values = 0;
      for (const p of periods.values()) {
        if (kind === "balance_sheet")
          await dbq(db, "INSERT INTO profit_loss_import_periods(version_id,company_id,year,month,filename,profit_loss) VALUES($1,$2,$3,$4,$5,$6)",
            [version.id, p.companyId, p.year, p.month, p.filename, p.entry.profitLoss?.[p.index] ?? null]);
        else await dbq(db, "INSERT INTO profit_loss_import_periods(version_id,company_id,year,month,filename) VALUES($1,$2,$3,$4,$5)",
          [version.id, p.companyId, p.year, p.month, p.filename]);
        const rows = p.entry.lines.filter(l => Number(l.ownAmounts[p.index]) !== 0);
        if (rows.length) {
          await dbq(db, 
            `INSERT INTO profit_loss_import_values(version_id,company_id,year,month,account_code,amount)
             SELECT $1,$2,$3,$4,code,amount FROM unnest($5::text[],$6::numeric[]) AS t(code,amount)`,
            [version.id, p.companyId, p.year, p.month, rows.map(l => l.code), rows.map(l => l.ownAmounts[p.index])]);
          values += rows.length;
        }
      }
      if (versionId) await dbq(db, 
        `UPDATE profit_loss_import_versions v SET edited_at=now(), edited_by=$2,
           name=CASE WHEN $3 THEN $4 ELSE v.name END,
           filenames=(SELECT array_agg(DISTINCT filename) FROM profit_loss_import_periods WHERE version_id=v.id),
           company_count=(SELECT count(DISTINCT company_id) FROM profit_loss_import_periods WHERE version_id=v.id),
           period_count=(SELECT count(*) FROM profit_loss_import_periods WHERE version_id=v.id)
         WHERE id=$1`, [versionId, req.user.id, name !== undefined, versionName]);
      for (const companyId of replaced)
        await dbq(db, "INSERT INTO audit_logs(company_id,user_id,action,entity,entity_id) VALUES($1,$2,$3,'profit_loss_import_version',$4)",
          [auditCompany(companyId), req.user.id, versionId ? `Edit ${reportLabel} import version` : `Import ${reportLabel}`, String(version.id)]);
      const outcome = { versionId: version.id, name: versionName ?? (versionId ? (await dbq(db, "SELECT name FROM profit_loss_import_versions WHERE id=$1", [version.id])).rows[0].name : null), edited: !!versionId, companies: replaced.length, months: periods.size, values };
      await dbq(db, "UPDATE profit_loss_import_previews SET result=$2 WHERE id=$1", [preview.id, JSON.stringify(outcome)]);
      return outcome;
    });
    res.json(result);
  });
  return router;
}
