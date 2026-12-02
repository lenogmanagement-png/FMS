import { Router } from "express";
import { z } from "zod";
import { transaction } from "./db";
import type { PoolClient } from "pg";
import { Decimal, money } from "./money";
import { customPeriod, reportPeriod } from "./report-period";

type ReportAccount = { code: string; parent_code: string | null; category_id: number };
type Amount = { code: string; month: number; amount: string };

export function buildMonthlyProfitLoss(accounts: ReportAccount[], amounts: Amount[], columns = 12) {
  const own = new Map(accounts.map(a => [a.code, Array.from({ length: columns }, () => new Decimal(0))]));
  for (const row of amounts) {
    const values = own.get(row.code);
    if (values && row.month >= 1 && row.month <= columns) values[row.month - 1] = values[row.month - 1].plus(row.amount);
  }
  const children = new Map<string, ReportAccount[]>();
  const byCode = new Map(accounts.map(a => [a.code, a]));
  for (const a of accounts) {
    if (a.parent_code && byCode.get(a.parent_code)?.category_id === a.category_id)
      children.set(a.parent_code, [...(children.get(a.parent_code) ?? []), a]);
  }
  function rollup(code: string, ancestors: Set<string>): Decimal[] {
    if (ancestors.has(code)) throw new Error("Account hierarchy contains a cycle.");
    const next = new Set(ancestors).add(code);
    const result = [...own.get(code)!];
    for (const child of children.get(code) ?? []) {
      const values = rollup(child.code, next);
      values.forEach((value, month) => { result[month] = result[month].plus(value); });
    }
    return result;
  }
  // Sum direct postings exactly once. Parent display values already include
  // descendants and must not be added again to the category subtotal.
  function categoryTotals(categoryId: number) {
    const totals = Array.from({ length: columns }, () => new Decimal(0));
    for (const account of accounts.filter(a => a.category_id === categoryId))
      own.get(account.code)!.forEach((value, month) => { totals[month] = totals[month].plus(value); });
    return totals.map(money);
  }
  const salesTotals = categoryTotals(7);
  const salesAdjustmentTotals = categoryTotals(8);
  const costOfGoodsSoldTotals = categoryTotals(9);
  const salesAndAdjustmentsTotals = salesTotals.map((value, month) => money(new Decimal(value).plus(salesAdjustmentTotals[month])));
  const grossProfitTotals = salesAndAdjustmentsTotals.map((value, month) => money(new Decimal(value).minus(costOfGoodsSoldTotals[month])));
  const otherIncomeTotals = categoryTotals(10);
  const expenseTotals = categoryTotals(11);
  const taxTotals = categoryTotals(12);
  const netProfitBeforeTaxTotals = grossProfitTotals.map((value, month) =>
    money(new Decimal(value).plus(otherIncomeTotals[month]).minus(expenseTotals[month])));
  return {
    accounts: Object.fromEntries(accounts.map(a => [a.code, rollup(a.code, new Set()).map(money)])),
    salesTotals,
    salesAdjustmentTotals,
    costOfGoodsSoldTotals,
    expenseTotals,
    otherIncomeTotals,
    taxTotals,
    salesAndAdjustmentsTotals,
    grossProfitTotals,
    netProfitBeforeTaxTotals,
    netProfitAfterTaxTotals: netProfitBeforeTaxTotals.map((value, month) =>
      money(new Decimal(value).minus(taxTotals[month]))),
  };
}

// fiscalEndYear: which fiscal year (by the calendar year it ends in); default is the company's current one.
export type ReportOptions = { fiscalYear?: boolean; fiscalEndYear?: number; now?: Date; range?: { from: { year: number; month: number }; to: { year: number; month: number } } };

// Report columns for a company: calendar year, its fiscal year, or a custom month range.
export async function resolvePeriod(db: PoolClient, companyId: number, year: number, options: ReportOptions) {
    let yearEnd: string | undefined;
    let endYear: number | null = null;
    if (options.fiscalYear && !options.range) {
      const company = (await db.query("SELECT year_end,year_end_year FROM companies WHERE id=$1", [companyId])).rows[0];
      if (!company?.year_end) throw new Error("Set the company's financial year end in Workspace → Companies first.");
      yearEnd = company.year_end;
      endYear = options.fiscalEndYear ?? company.year_end_year;
    }
    return options.range ? customPeriod(options.range.from, options.range.to) : reportPeriod(year, yearEnd, options.now, endYear);
}

// Imported figures cover whole calendar months only.
export function calendarMonthsOf(period: Awaited<ReturnType<typeof resolvePeriod>>) {
    return period.months.flatMap(m => {
      const [y, mo, d] = m.start_date.split("-").map(Number);
      const [ey, emo, ed] = m.end_date.split("-").map(Number);
      return d === 1 && ed === 1 && ey * 12 + emo === y * 12 + mo + 1 ? [{ month: m.month, year: y, calendarMonth: mo }] : [];
    });
}

// source "budget" reads only Budget imports (there is no budget ledger).
// periodCompanyId: whose financial year end sets the columns (the group budget has no company of its own).
export async function loadMonthlyProfitLoss(db: PoolClient, companyId: number, year: number, options: ReportOptions & { source?: "profit_loss" | "budget"; periodCompanyId?: number } = {}) {
    const source = options.source ?? "profit_loss";
    const period = await resolvePeriod(db, options.periodCompanyId ?? companyId, year, options);
    const accounts = (await db.query("SELECT code,parent_code,category_id FROM shared_accounts WHERE category_id IN (7,8,9,10,11,12)")).rows;
    const amounts = source === "budget" ? [] : (await db.query(
      `SELECT a.code,p.month,
        sum(CASE WHEN s.category_id IN (7,8,10) THEN l.credit-l.debit ELSE l.debit-l.credit END)::text AS amount
       FROM journal_lines l
       JOIN journal_entries j ON j.id=l.journal_id AND j.company_id=l.company_id
       JOIN accounts a ON a.id=l.account_id AND a.company_id=l.company_id
       JOIN shared_accounts s ON s.code=a.code
       JOIN jsonb_to_recordset($4::jsonb) AS p(month int,start_date date,end_date date)
         ON j.date >= p.start_date AND j.date < p.end_date
       WHERE l.company_id=$1 AND j.date >= $2::date AND j.date < $3::date
         AND s.category_id IN (7,8,9,10,11,12)
       GROUP BY a.code,p.month`,
      [companyId, period.start, period.endExclusive, JSON.stringify(period.months)])).rows;
    // Imported AutoCount figures cover whole calendar months; the newest
    // version applied most recently for a month replaces the ledger figures.
    const calendarMonths = calendarMonthsOf(period);
    const imported = (await db.query(
      `WITH wanted AS (SELECT * FROM jsonb_to_recordset($2::jsonb) AS w(month int,year int,"calendarMonth" int)),
       latest AS (
         SELECT DISTINCT ON (w.month) w.month,p.version_id,p.year,p.month AS cm,v.created_at,v.name,v.unlinked_at
         FROM wanted w JOIN ${source}_import_periods p ON p.company_id=$1 AND p.year=w.year AND p.month=w."calendarMonth"
         JOIN ${source}_import_versions v ON v.id=p.version_id
         ORDER BY w.month,v.applied_at DESC,p.version_id DESC)
       SELECT l.month,l.version_id,l.created_at,l.name,
         COALESCE(json_agg(json_build_object('code',iv.account_code,'amount',iv.amount::text)) FILTER (WHERE iv.account_code IS NOT NULL),'[]') AS rows
       FROM latest l LEFT JOIN ${source}_import_values iv
         ON iv.version_id=l.version_id AND iv.company_id=$1 AND iv.year=l.year AND iv.month=l.cm
       WHERE l.unlinked_at IS NULL -- unlinked: the month reads as if nothing was uploaded
       GROUP BY l.month,l.version_id,l.created_at,l.name`,
      [companyId, JSON.stringify(calendarMonths)])).rows;
    const importedMonths = new Set(imported.map(r => r.month));
    const combined = [
      ...amounts.filter(a => !importedMonths.has(a.month)),
      ...imported.flatMap(r => r.rows.map((v: any) => ({ code: v.code, month: r.month, amount: v.amount }))),
    ];
    return { companyId, year: period.year, period, monthLabels: period.months.map(m => m.label),
      source: source === "budget" ? "budget-import" : imported.length ? "posted-ledger+import" : "posted-ledger",
      importedMonths: imported.map(r => ({ month: r.month, versionId: r.version_id, versionName: r.name ?? `Version ${r.version_id}`, importedAt: r.created_at }))
        .sort((a, b) => a.month - b.month),
      ...buildMonthlyProfitLoss(accounts, combined, period.months.length) };
}

const monthParam = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month in YYYY-MM format.")
  .transform(v => ({ year: Number(v.slice(0, 4)), month: Number(v.slice(5)) }))
  .refine(v => v.year >= 2000 && v.year <= 2100, "Choose a year between 2000 and 2100.");

type LoadOptions = Parameters<typeof loadMonthlyProfitLoss>[3];

export async function checkConsolidatedFiscal(db: PoolClient, companyIds: number[], options: ReportOptions = {}) {
  if (options?.fiscalYear && !options.range) {
    const ends = (await db.query("SELECT DISTINCT year_end,year_end_year FROM companies WHERE id=ANY($1)", [companyIds])).rows.map(r => r.year_end);
    if (ends.some(e => !e)) throw new RangeError("Set every company's financial year end in Workspace → Companies to view a consolidated fiscal year.");
    if (ends.length > 1) throw new RangeError("The companies have different financial year ends, so a consolidated fiscal year can't be shown. Untick Fiscal Year or use Custom.");
  }
}

// Consolidated = straight sum of each company's report (no intercompany eliminations).
export async function loadConsolidatedProfitLoss(db: PoolClient, companyIds: number[], year: number, options: LoadOptions = {}) {
  await checkConsolidatedFiscal(db, companyIds, options);
  const reports: Awaited<ReturnType<typeof loadMonthlyProfitLoss>>[] = [];
  for (const id of companyIds) reports.push(await loadMonthlyProfitLoss(db, id, year, options));
  const [first] = reports;
  const sum = (lists: string[][]) => lists[0].map((_, i) => money(lists.reduce((t, l) => t.plus(l[i]), new Decimal(0))));
  const result: any = { ...first, companyId: "all", companyIds,
    source: reports.some(r => r.source !== "posted-ledger") ? "posted-ledger+import" : "posted-ledger",
    importedMonths: reports.flatMap(r => r.importedMonths.map(m => ({ ...m, companyId: r.companyId }))),
    accounts: Object.fromEntries(Object.keys(first.accounts).map(code => [code, sum(reports.map(r => r.accounts[code]))])) };
  for (const key of Object.keys(first)) if (key.endsWith("Totals")) result[key] = sum(reports.map(r => (r as any)[key]));
  return result;
}

type Loader = (db: PoolClient, companyIds: number[], year: number, options: ReportOptions) => Promise<any>;

// GET <path>?company=<id|all>&year= | fiscalYear=true | from=&to= — shared by all monthly reports.
export function monthlyReportRoute(router: Router, path: string, load: { single: Loader; consolidated: Loader }, { access, accessibleCompanies, fail }: any) {
  router.get(path, async (req: any, res) => {
    // "all" consolidates every active company the user can already open individually.
    const consolidated = req.query.company === "all";
    const companyIds: number[] = consolidated ? await accessibleCompanies(req) : await access(req);
    if (!companyIds.length) throw fail("No companies available.", 404);
    const run = (year: number, options: ReportOptions) => transaction(db => (consolidated ? load.consolidated : load.single)(db, companyIds, year, options));
    try {
      if (req.query.from !== undefined || req.query.to !== undefined) {
        const range = { from: monthParam.parse(req.query.from), to: monthParam.parse(req.query.to) };
        return res.json(await run(range.from.year, { range }));
      }
      const fiscalYear = z.enum(["true", "false"]).default("false").parse(req.query.fiscalYear) === "true";
      const yearParam = z.coerce.number().int().min(2000).max(2100);
      const year = fiscalYear ? 0 : yearParam.parse(req.query.year);
      const fiscalEndYear = fiscalYear && req.query.fiscalEndYear !== undefined ? yearParam.parse(req.query.fiscalEndYear) : undefined;
      res.json(await run(year, { fiscalYear, fiscalEndYear }));
    } catch (e) { if (e instanceof RangeError) throw fail(e.message); throw e; }
  });
}

// Budget is one consolidated group budget (stored under company 0), so it is only served for company=all.
const GROUP_BUDGET_ID = 0;

export function profitLossMonthly(deps: any) {
  const router = Router();
  monthlyReportRoute(router, "/profit-loss/monthly", {
    single: (db, ids, year, options) => loadMonthlyProfitLoss(db, ids[0], year, options),
    consolidated: (db, ids, year, options) => loadConsolidatedProfitLoss(db, ids, year, options),
  }, deps);
  monthlyReportRoute(router, "/budget/monthly", {
    single: async () => { throw new RangeError("Budget is a consolidated budget for all companies. Use company=all."); },
    consolidated: async (db, ids, year, options) => {
      await checkConsolidatedFiscal(db, ids, options);
      return { ...await loadMonthlyProfitLoss(db, GROUP_BUDGET_ID, year, { ...options, source: "budget", periodCompanyId: ids[0] }), companyId: "all", companyIds: ids };
    },
  }, deps);
  return router;
}
