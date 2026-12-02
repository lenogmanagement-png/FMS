import { Router } from "express";
import type { PoolClient } from "pg";
import { Decimal, money } from "./money";
import { calendarMonthsOf, checkConsolidatedFiscal, monthlyReportRoute, resolvePeriod, type ReportOptions } from "./profit-loss-monthly";

const BS_CATEGORIES = [1, 2, 3, 4, 5, 6, 13];
const RETAINED_EARNINGS = 2;
// Key for AutoCount's uncoded PROFIT/(LOSS) row, shown under Retained Earnings.
export const PROFIT_LOSS_KEY = "";

type Values = (string | null)[];

// Balance Sheet figures are month-end balances from imports only. A month with
// no applied import has no figures (null), never zero.
export async function loadMonthlyBalanceSheet(db: PoolClient, companyId: number, year: number, options: ReportOptions = {}) {
  const period = await resolvePeriod(db, companyId, year, options);
  const columns = period.months.length;
  const accounts: { code: string; parent_code: string | null; category_id: number }[] =
    (await db.query("SELECT code,parent_code,category_id FROM shared_accounts WHERE category_id = ANY($1)", [BS_CATEGORIES])).rows;
  const imported = (await db.query(
    `WITH wanted AS (SELECT * FROM jsonb_to_recordset($2::jsonb) AS w(month int,year int,"calendarMonth" int)),
     latest AS (
       SELECT DISTINCT ON (w.month) w.month,p.version_id,p.year,p.month AS cm,p.profit_loss,v.created_at,v.name,v.unlinked_at
       FROM wanted w JOIN balance_sheet_import_periods p ON p.company_id=$1 AND p.year=w.year AND p.month=w."calendarMonth"
       JOIN balance_sheet_import_versions v ON v.id=p.version_id
       ORDER BY w.month,v.applied_at DESC,p.version_id DESC)
     SELECT l.month,l.version_id,l.created_at,l.name,l.profit_loss::text,
       COALESCE(json_agg(json_build_object('code',iv.account_code,'amount',iv.amount::text)) FILTER (WHERE iv.account_code IS NOT NULL),'[]') AS rows
     FROM latest l LEFT JOIN balance_sheet_import_values iv
       ON iv.version_id=l.version_id AND iv.company_id=$1 AND iv.year=l.year AND iv.month=l.cm
     WHERE l.unlinked_at IS NULL -- unlinked: the month reads as if nothing was uploaded
     GROUP BY l.month,l.version_id,l.created_at,l.name,l.profit_loss`,
    [companyId, JSON.stringify(calendarMonthsOf(period))])).rows;
  const present = new Set(imported.map(r => r.month as number));
  const blank = () => Array.from({ length: columns }, (_, i) => present.has(i + 1) ? new Decimal(0) : null);
  const own = new Map(accounts.map(a => [a.code, blank()]));
  const profitLoss = blank();
  for (const r of imported) {
    if (r.profit_loss !== null) profitLoss[r.month - 1] = new Decimal(r.profit_loss);
    for (const v of r.rows) { const values = own.get(v.code); if (values) values[r.month - 1] = values[r.month - 1]!.plus(v.amount); }
  }
  const byCode = new Map(accounts.map(a => [a.code, a]));
  const children = new Map<string, string[]>();
  for (const a of accounts) if (a.parent_code && byCode.get(a.parent_code)?.category_id === a.category_id)
    children.set(a.parent_code, [...(children.get(a.parent_code) ?? []), a.code]);
  const rollup = (code: string, seen: Set<string>): (Decimal | null)[] => {
    if (seen.has(code)) throw new Error("Account hierarchy contains a cycle.");
    const next = new Set(seen).add(code);
    const result = [...own.get(code)!];
    for (const child of children.get(code) ?? []) rollup(child, next).forEach((v, i) => { if (v && result[i]) result[i] = result[i]!.plus(v); });
    return result;
  };
  const out = (values: (Decimal | null)[]): Values => values.map(v => v === null ? null : money(v));
  const categoryTotals: Record<number, Values> = {};
  for (const id of BS_CATEGORIES) {
    const totals = blank();
    for (const a of accounts.filter(x => x.category_id === id)) own.get(a.code)!.forEach((v, i) => { if (v && totals[i]) totals[i] = totals[i]!.plus(v); });
    if (id === RETAINED_EARNINGS) profitLoss.forEach((v, i) => { if (v && totals[i]) totals[i] = totals[i]!.plus(v); });
    categoryTotals[id] = out(totals);
  }
  return {
    companyId, year: period.year, period, monthLabels: period.months.map(m => m.label),
    importedMonths: imported.map(r => ({ month: r.month, versionId: r.version_id, versionName: r.name ?? `Version ${r.version_id}`, importedAt: r.created_at }))
      .sort((a, b) => a.month - b.month),
    accounts: <Record<string, Values>>{ ...Object.fromEntries(accounts.map(a => [a.code, out(rollup(a.code, new Set()))])),
      ...(profitLoss.some(v => v !== null && !v.isZero()) ? { [PROFIT_LOSS_KEY]: out(profitLoss) } : {}) },
    categoryTotals,
  };
}

// Consolidated = straight sum of each company's balances (no eliminations). A month
// stays blank only when no company has figures for it.
export async function loadConsolidatedBalanceSheet(db: PoolClient, companyIds: number[], year: number, options: ReportOptions = {}) {
  await checkConsolidatedFiscal(db, companyIds, options);
  const reports: Awaited<ReturnType<typeof loadMonthlyBalanceSheet>>[] = [];
  for (const id of companyIds) reports.push(await loadMonthlyBalanceSheet(db, id, year, options));
  const [first] = reports;
  const sum = (lists: (Values | undefined)[]): Values => first.monthLabels.map((_, i) => {
    const present = lists.map(l => l?.[i]).filter((v): v is string => v !== null && v !== undefined);
    return present.length ? money(present.reduce((t, v) => t.plus(v), new Decimal(0))) : null;
  });
  const codes = new Set(reports.flatMap(r => Object.keys(r.accounts)));
  return { ...first, companyId: "all", companyIds,
    importedMonths: reports.flatMap(r => r.importedMonths.map(m => ({ ...m, companyId: r.companyId }))),
    accounts: Object.fromEntries([...codes].map(code => [code, sum(reports.map(r => r.accounts[code]))])),
    categoryTotals: Object.fromEntries(Object.keys(first.categoryTotals).map(id =>
      [id, sum(reports.map(r => r.categoryTotals[Number(id)]))])) };
}

export function balanceSheetMonthly(deps: any) {
  const router = Router();
  monthlyReportRoute(router, "/balance-sheet/monthly", {
    single: (db, ids, year, options) => loadMonthlyBalanceSheet(db, ids[0], year, options),
    consolidated: loadConsolidatedBalanceSheet,
  }, deps);
  return router;
}
