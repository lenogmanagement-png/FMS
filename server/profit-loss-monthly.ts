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

export async function loadMonthlyProfitLoss(db: PoolClient, companyId: number, year: number, options: { fiscalYear?: boolean; now?: Date; range?: { from: { year: number; month: number }; to: { year: number; month: number } } } = {}) {
    let yearEnd: string | undefined;
    if (options.fiscalYear && !options.range) {
      const company = (await db.query("SELECT year_end FROM companies WHERE id=$1", [companyId])).rows[0];
      if (!company?.year_end) throw new Error("Set the company's financial year end in Workspace → Companies first.");
      yearEnd = company.year_end;
    }
    const period = options.range ? customPeriod(options.range.from, options.range.to) : reportPeriod(year, yearEnd, options.now);
    const accounts = (await db.query("SELECT code,parent_code,category_id FROM shared_accounts WHERE category_id IN (7,8,9,10,11,12)")).rows;
    const amounts = (await db.query(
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
    const calendarMonths = period.months.flatMap(m => {
      const [y, mo, d] = m.start_date.split("-").map(Number);
      const [ey, emo, ed] = m.end_date.split("-").map(Number);
      return d === 1 && ed === 1 && ey * 12 + emo === y * 12 + mo + 1 ? [{ month: m.month, year: y, calendarMonth: mo }] : [];
    });
    const imported = (await db.query(
      `WITH wanted AS (SELECT * FROM jsonb_to_recordset($2::jsonb) AS w(month int,year int,"calendarMonth" int)),
       latest AS (
         SELECT DISTINCT ON (w.month) w.month,p.version_id,p.year,p.month AS cm,v.created_at
         FROM wanted w JOIN profit_loss_import_periods p ON p.company_id=$1 AND p.year=w.year AND p.month=w."calendarMonth"
         JOIN profit_loss_import_versions v ON v.id=p.version_id
         ORDER BY w.month,v.applied_at DESC,p.version_id DESC)
       SELECT l.month,l.version_id,l.created_at,
         COALESCE(json_agg(json_build_object('code',iv.account_code,'amount',iv.amount::text)) FILTER (WHERE iv.account_code IS NOT NULL),'[]') AS rows
       FROM latest l LEFT JOIN profit_loss_import_values iv
         ON iv.version_id=l.version_id AND iv.company_id=$1 AND iv.year=l.year AND iv.month=l.cm
       GROUP BY l.month,l.version_id,l.created_at`,
      [companyId, JSON.stringify(calendarMonths)])).rows;
    const importedMonths = new Set(imported.map(r => r.month));
    const combined = [
      ...amounts.filter(a => !importedMonths.has(a.month)),
      ...imported.flatMap(r => r.rows.map((v: any) => ({ code: v.code, month: r.month, amount: v.amount }))),
    ];
    return { companyId, year: period.year, period, monthLabels: period.months.map(m => m.label),
      source: imported.length ? "posted-ledger+import" : "posted-ledger",
      importedMonths: imported.map(r => ({ month: r.month, versionId: r.version_id, importedAt: r.created_at }))
        .sort((a, b) => a.month - b.month),
      ...buildMonthlyProfitLoss(accounts, combined, period.months.length) };
}

const monthParam = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month in YYYY-MM format.")
  .transform(v => ({ year: Number(v.slice(0, 4)), month: Number(v.slice(5)) }))
  .refine(v => v.year >= 2000 && v.year <= 2100, "Choose a year between 2000 and 2100.");

export function profitLossMonthly({ access, fail }: any) {
  const router = Router();
  router.get("/profit-loss/monthly", async (req: any, res) => {
    const [companyId] = await access(req);
    if (req.query.from !== undefined || req.query.to !== undefined) {
      const range = { from: monthParam.parse(req.query.from), to: monthParam.parse(req.query.to) };
      try {
        return res.json(await transaction(db => loadMonthlyProfitLoss(db, companyId, range.from.year, { range })));
      } catch (e) { if (e instanceof RangeError) throw fail(e.message); throw e; }
    }
    const fiscalYear = z.enum(["true", "false"]).default("false").parse(req.query.fiscalYear) === "true";
    const year = fiscalYear ? 0 : z.coerce.number().int().min(2000).max(2100).parse(req.query.year);
    res.json(await transaction(db => loadMonthlyProfitLoss(db, companyId, year, { fiscalYear })));
  });
  return router;
}
