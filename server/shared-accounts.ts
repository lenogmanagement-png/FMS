import type { PoolClient } from "pg";
import crypto from "node:crypto";

export function requireChartManager(user: { role: string }) {
  if (!["director", "admin"].includes(user.role))
    throw Object.assign(new Error("Only administrators and directors can change the shared Chart of Accounts for all companies."), { status: 403 });
}

export async function lockSharedChart(db: PoolClient) {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('lfms_shared_chart'))");
}

// Mirror definitions, not balances. Ledger IDs remain stable for old postings.
export async function syncSharedAccounts(db: PoolClient, companyId?: number) {
  await db.query(
    `INSERT INTO accounts(company_id,code,name,type,active,category_id,currency)
     SELECT c.id,s.code,s.name,s.type,s.active,s.category_id,s.currency
     FROM companies c CROSS JOIN shared_accounts s WHERE ($1::int IS NULL OR c.id=$1)
     ON CONFLICT(company_id,code) DO NOTHING`, [companyId ?? null]);
  await db.query(
    `UPDATE accounts a SET name=s.name,type=s.type,parent_code=s.parent_code,active=s.active,category_id=s.category_id,currency=s.currency
     FROM shared_accounts s WHERE a.code=s.code AND ($1::int IS NULL OR a.company_id=$1)`, [companyId ?? null]);
}

export async function validateSharedParent(db: PoolClient, code: string, type: string, parentCode: string | null) {
  if (!parentCode) return;
  const parent = (await db.query("SELECT type FROM shared_accounts WHERE code=$1", [parentCode])).rows[0];
  if (!parent || parent.type !== type) throw new Error("Parent must be a shared account in the same classification.");
  const ancestors = (await db.query(
    `WITH RECURSIVE parents AS (
      SELECT code,parent_code FROM shared_accounts WHERE code=$1
      UNION SELECT a.code,a.parent_code FROM shared_accounts a JOIN parents p ON a.code=p.parent_code
    ) SELECT code FROM parents`, [parentCode])).rows;
  if (ancestors.some(a => a.code === code)) throw new Error("Account hierarchy cannot contain a cycle.");
}

export async function sharedChartSnapshot(db: PoolClient) {
  const definitions = (await db.query("SELECT * FROM shared_accounts ORDER BY code")).rows;
  const accounts = (await db.query("SELECT * FROM accounts ORDER BY id")).rows;
  const companies = (await db.query("SELECT id,name,active FROM companies ORDER BY id")).rows;
  return {
    snapshot: crypto.createHash("sha256").update(JSON.stringify({ definitions, accounts, companies })).digest("hex"),
    count: definitions.length,
    companyCount: companies.length,
  };
}

// Accounts used by ledger records (journals, documents, bank accounts, budgets) and their
// parents cannot be removed; everything else in the shared chart can be reset.
const KEPT_CODES = `
  WITH RECURSIVE kept AS (
    SELECT a.code FROM journal_lines j JOIN accounts a ON a.id=j.account_id AND a.company_id=j.company_id
    UNION SELECT account_code FROM documents WHERE account_code IS NOT NULL
    UNION SELECT account_code FROM document_lines WHERE account_code IS NOT NULL
    UNION SELECT account_code FROM bank_accounts WHERE account_code IS NOT NULL
    UNION SELECT account_code FROM budgets WHERE account_code IS NOT NULL
    UNION SELECT p.parent_code FROM (SELECT code,parent_code FROM accounts UNION SELECT code,parent_code FROM shared_accounts) p
      JOIN kept k ON p.code=k.code WHERE p.parent_code IS NOT NULL)
  SELECT DISTINCT code FROM kept`;

export async function resettableAccountCount(db: PoolClient) {
  return Number((await db.query(`SELECT count(*) FROM shared_accounts WHERE code NOT IN (${KEPT_CODES})`)).rows[0].count);
}

// Uploaded Profit and Loss, Balance Sheet and Budget versions still in use read
// their figures through the chart, so they must be unlinked before a reset.
export async function linkedImportVersions(db: PoolClient) {
  const tables = [["profit_loss", "Profit and Loss"], ["balance_sheet", "Balance Sheet"], ["budget", "Budget"]];
  return (await db.query(tables.map(([t, label]) => `
    SELECT '${label}' AS report, v.id, v.name FROM ${t}_import_versions v
    WHERE v.unlinked_at IS NULL AND EXISTS (
      SELECT 1 FROM ${t}_import_periods p WHERE p.version_id=v.id AND p.version_id=(
        SELECT p2.version_id FROM ${t}_import_periods p2 JOIN ${t}_import_versions v2 ON v2.id=p2.version_id
        WHERE p2.company_id=p.company_id AND p2.year=p.year AND p2.month=p.month
        ORDER BY v2.applied_at DESC, v2.id DESC LIMIT 1))`).join(" UNION ALL ") + " ORDER BY report, id")).rows as { report: string; id: number; name: string | null }[];
}

// Caller holds the shared-chart lock and transaction. A dependency failure
// rolls back the entire operation, including all other companies.
export async function deleteSharedChart(db: PoolClient) {
  const kept = (await db.query(KEPT_CODES)).rows.map(r => r.code);
  // Detach hierarchy links into accounts about to be deleted.
  await db.query("UPDATE accounts SET parent_code=NULL WHERE code=ANY($1) AND parent_code IS NOT NULL AND NOT parent_code=ANY($1)", [kept]);
  await db.query("UPDATE shared_accounts SET parent_code=NULL WHERE code=ANY($1) AND parent_code IS NOT NULL AND NOT parent_code=ANY($1)", [kept]);
  await db.query("DELETE FROM accounts WHERE NOT code=ANY($1)", [kept]);
  const deleted = await db.query("DELETE FROM shared_accounts WHERE NOT code=ANY($1) RETURNING code", [kept]);
  await db.query("DELETE FROM import_record_references r WHERE entity='accounts' AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id=r.record_id)");
  await db.query("DELETE FROM account_import_previews");
  return deleted.rowCount ?? 0;
}
