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

// Caller holds the shared-chart lock and transaction. A dependency failure
// rolls back the entire operation, including all other companies.
export async function deleteSharedChart(db: PoolClient) {
  await db.query("DELETE FROM accounts");
  const deleted = await db.query("DELETE FROM shared_accounts RETURNING code");
  await db.query("DELETE FROM import_record_references WHERE entity='accounts'");
  await db.query("DELETE FROM account_import_previews");
  return deleted.rowCount ?? 0;
}
