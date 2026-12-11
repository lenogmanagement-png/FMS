/**
 * Dummy data for the Finance module (Profit and Loss, Balance Sheet, Budget)
 * and the shared Chart of Accounts.
 *
 * The real figures come from AutoCount imports. Here they are generated from
 * a fixed formula per company, account and month, so every lesson run shows
 * the same numbers and a lesson can ask about them. The monthly report shape
 * and the totals follow server/profit-loss-monthly.ts and
 * server/balance-sheet-monthly.ts exactly; only the source of the figures is
 * different.
 */
import Decimal from "decimal.js";
import { ok, type Json, type Routes, type SandboxContext } from "../sandbox-kit";

export const DEMO_COMPANY_IDS = [900001, 900002, 900003, 900004];

// Category ids as in migrations (account_categories).
const CAT = {
  capital: 1, retained: 2, nonCurrentAsset: 3, otherAssets: 4, currentAsset: 5, currentLiability: 6,
  sales: 7, salesAdjustment: 8, cogs: 9, otherIncome: 10, expenses: 11, tax: 12, nonCurrentLiability: 13,
};
const PL = [CAT.sales, CAT.salesAdjustment, CAT.cogs, CAT.otherIncome, CAT.expenses, CAT.tax];
const BS = [CAT.capital, CAT.retained, CAT.nonCurrentAsset, CAT.otherAssets, CAT.currentAsset, CAT.currentLiability, CAT.nonCurrentLiability];

export type ChartRow = [code: string, name: string, type: string, category: number, parent: string | null, base: number];

/** The DEMO chart: code, name, engine type, category, parent, typical monthly amount for DEMO Alpha. */
export const CHART: ChartRow[] = [
  ["1000", "Cash at bank", "asset", CAT.currentAsset, null, 2_450_000],
  ["1100", "Trade receivables", "asset", CAT.currentAsset, null, 910_000],
  ["1150", "Intercompany receivables", "asset", CAT.currentAsset, null, 120_000],
  ["1200", "Deposits & prepayments", "asset", CAT.currentAsset, null, 85_000],
  ["1300", "Inventory", "asset", CAT.currentAsset, null, 64_000],
  ["1400", "Contract assets / WIP", "asset", CAT.currentAsset, null, 230_000],
  ["1500", "Property, plant & equipment", "asset", CAT.nonCurrentAsset, null, 1_250_000],
  ["1590", "Accumulated depreciation", "asset", CAT.nonCurrentAsset, "1500", -310_000],
  ["2000", "Trade payables", "liability", CAT.currentLiability, null, 760_000],
  ["2100", "Accrued expenses", "liability", CAT.currentLiability, null, 140_000],
  ["2150", "Intercompany payables", "liability", CAT.currentLiability, null, 95_000],
  ["2200", "SST payable", "liability", CAT.currentLiability, null, 42_000],
  ["2300", "Payroll liabilities", "liability", CAT.currentLiability, null, 118_000],
  ["2400", "Bank borrowings", "liability", CAT.nonCurrentLiability, null, 600_000],
  ["3000", "Share capital", "equity", CAT.capital, null, 1_000_000],
  ["3100", "Retained earnings", "equity", CAT.retained, null, 1_850_000],
  ["4000", "Engineering & construction revenue", "revenue", CAT.sales, null, 260_000],
  ["4100", "Maintenance & service revenue", "revenue", CAT.sales, null, 140_000],
  ["4200", "Manpower supply revenue", "revenue", CAT.sales, null, 95_000],
  ["4300", "Product trading revenue", "revenue", CAT.sales, null, 32_000],
  ["4500", "Sales discounts and rebates", "revenue", CAT.salesAdjustment, null, -6_500],
  ["4400", "Other income", "revenue", CAT.otherIncome, null, 4_200],
  ["5000", "Direct project manpower", "cost", CAT.cogs, null, 150_000],
  ["5100", "Direct materials", "cost", CAT.cogs, null, 62_000],
  ["5200", "Subcontractor charges", "cost", CAT.cogs, null, 48_000],
  ["5300", "Project equipment", "cost", CAT.cogs, null, 21_000],
  ["5400", "Direct logistics", "cost", CAT.cogs, null, 12_500],
  ["6000", "Corporate payroll", "expense", CAT.expenses, null, 0],
  ["6010", "Salaries and wages", "expense", CAT.expenses, "6000", 38_000],
  ["6020", "EPF, SOCSO and EIS", "expense", CAT.expenses, "6000", 5_900],
  ["6100", "Office rental", "expense", CAT.expenses, null, 12_400],
  ["6200", "Utilities & telecommunications", "expense", CAT.expenses, null, 3_600],
  ["6300", "Transportation & travel", "expense", CAT.expenses, null, 6_100],
  ["6400", "Insurance", "expense", CAT.expenses, null, 2_300],
  ["6500", "IT & software subscriptions", "expense", CAT.expenses, null, 2_800],
  ["6600", "Professional fees", "expense", CAT.expenses, null, 4_500],
  ["6700", "Bank charges & finance costs", "expense", CAT.expenses, null, 1_900],
  ["6800", "Administrative expenses", "expense", CAT.expenses, null, 5_200],
  ["6900", "Depreciation expense", "expense", CAT.expenses, null, 8_800],
  ["7000", "Income tax expense", "expense", CAT.tax, null, 9_500],
];

export function demoChart(): Json[] {
  return CHART.map(([code, name, type, category, parent], i) => ({
    id: 900501 + i,
    company_id: 900001,
    code,
    name,
    type,
    parent_code: parent,
    active: true,
    category_id: category,
    currency: "MYR",
  }));
}

/** Size of each company next to DEMO Alpha. */
const SCALE: Record<number, number> = { 900001: 1, 900002: 0.62, 900003: 0.38, 900004: 0.21 };
/**
 * The last month with imported figures. Fixed, not today's date, so lesson
 * questions keep their answers; LFMS itself opens on 2026 too (App's year).
 */
export const LAST_IMPORTED = { year: 2026, month: 10 };

const monthIndex = (year: number, month: number) => year * 12 + month;
const hasFigures = (year: number, month: number) =>
  monthIndex(year, month) <= monthIndex(LAST_IMPORTED.year, LAST_IMPORTED.month) && year >= LAST_IMPORTED.year - 1;

/** A fixed, gently varying figure: same inputs, same answer, every run. */
function figure(base: number, company: number, code: string, year: number, month: number, budget = false): Decimal {
  if (!base) return new Decimal(0);
  const seed = Number(code) % 97;
  const wave = 1 + 0.08 * Math.sin(month * 0.9 + seed) + 0.03 * Math.cos(year + seed);
  const growth = 1 + 0.015 * (month - 1) + (year - LAST_IMPORTED.year) * 0.06;
  const value = base * (SCALE[company] ?? 0.3) * wave * growth * (budget ? 1.07 : 1);
  return new Decimal(value).toDecimalPlaces(2);
}

type Period = {
  mode: string;
  yearEnd?: string;
  year: number;
  start: string;
  end: string;
  endExclusive: string;
  label: string;
  months: { month: number; start_date: string; end_date: string; label: string; year: number; calendarMonth: number }[];
};

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const iso = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-01`;

export function periodOf(from: { year: number; month: number }, count: number, mode: string, reportYear: number): Period {
  const months = Array.from({ length: count }, (_, i) => {
    const idx = monthIndex(from.year, from.month - 1) + i;
    const y = Math.floor(idx / 12), m = (idx % 12) + 1;
    const n = idx + 1;
    return { month: i + 1, start_date: iso(y, m), end_date: iso(Math.floor(n / 12), (n % 12) + 1), label: `${MON[m - 1]} ${y}`, year: y, calendarMonth: m };
  });
  const last = months[months.length - 1];
  const lastDay = new Date(Date.UTC(last.year, last.calendarMonth, 0)).getUTCDate();
  return {
    mode,
    year: reportYear,
    start: months[0].start_date,
    end: `${last.year}-${String(last.calendarMonth).padStart(2, "0")}-${lastDay}`,
    endExclusive: last.end_date,
    label: `1 ${months[0].label} – ${lastDay} ${last.label}`,
    months,
  };
}

/** Reads the same query parameters as monthlyReportRoute on the server. */
function periodFromQuery(q: URLSearchParams): Period {
  const from = q.get("from"), to = q.get("to");
  if (from && to) {
    const [fy, fm] = from.split("-").map(Number), [ty, tm] = to.split("-").map(Number);
    return periodOf({ year: fy, month: fm }, Math.max(1, monthIndex(ty, tm) - monthIndex(fy, fm) + 1), "custom", fy);
  }
  if (q.get("fiscalYear") === "true") {
    // Every DEMO company closes its year on 31 December.
    return { ...periodOf({ year: LAST_IMPORTED.year, month: 1 }, 12, "fiscal", LAST_IMPORTED.year), yearEnd: "31 Dec" };
  }
  const year = Number(q.get("year")) || LAST_IMPORTED.year;
  return periodOf({ year, month: 1 }, 12, "calendar", year);
}

const money = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
const companiesOf = (q: URLSearchParams) =>
  q.get("company") === "all" ? DEMO_COMPANY_IDS : [Number(q.get("company")) || DEMO_COMPANY_IDS[0]];

/** Same rollups and totals as buildMonthlyProfitLoss on the server. */
export function profitLossReport(companyIds: number[], period: Period, budget: boolean): Json {
  const accounts = CHART.filter((r) => PL.includes(r[3]));
  const cols = period.months.length;
  const own = new Map(accounts.map((a) => [a[0], Array.from({ length: cols }, () => new Decimal(0))]));
  const imported: Json[] = [];
  period.months.forEach((m, i) => {
    if (!budget && !hasFigures(m.year, m.calendarMonth)) return;
    if (budget && m.year !== LAST_IMPORTED.year) return;
    for (const company of companyIds) {
      for (const [code, , , category, , base] of accounts) {
        // Imported Sales Adjustment rows are stored negated, as the real import does.
        const v = figure(Math.abs(base), company, code, m.year, m.calendarMonth, budget);
        own.get(code)![i] = own.get(code)![i].plus(category === CAT.salesAdjustment ? v.neg() : v);
      }
      imported.push({
        month: m.month,
        versionId: budget ? 900702 : 900701,
        versionName: budget ? "DEMO Budget 2026" : "DEMO October close",
        importedAt: `${LAST_IMPORTED.year}-11-05T09:00:00.000Z`,
        ...(companyIds.length > 1 ? { companyId: company } : {}),
      });
    }
  });
  const children = new Map<string, string[]>();
  for (const a of accounts) if (a[4]) children.set(a[4], [...(children.get(a[4]) ?? []), a[0]]);
  const rollup = (code: string): Decimal[] => {
    const result = [...own.get(code)!];
    for (const child of children.get(code) ?? []) rollup(child).forEach((v, i) => (result[i] = result[i].plus(v)));
    return result;
  };
  const cat = (id: number) => {
    const totals = Array.from({ length: cols }, () => new Decimal(0));
    for (const a of accounts.filter((x) => x[3] === id)) own.get(a[0])!.forEach((v, i) => (totals[i] = totals[i].plus(v)));
    return totals;
  };
  const sales = cat(CAT.sales), adj = cat(CAT.salesAdjustment), cogs = cat(CAT.cogs);
  const other = cat(CAT.otherIncome), exp = cat(CAT.expenses), tax = cat(CAT.tax);
  const salesAndAdj = sales.map((v, i) => v.plus(adj[i]));
  const gross = salesAndAdj.map((v, i) => v.minus(cogs[i]));
  const npbt = gross.map((v, i) => v.plus(other[i]).minus(exp[i]));
  return {
    companyId: companyIds.length > 1 ? "all" : companyIds[0],
    ...(companyIds.length > 1 ? { companyIds } : {}),
    year: period.year,
    period: { ...period, months: period.months.map(({ month, start_date, end_date, label }) => ({ month, start_date, end_date, label })) },
    monthLabels: period.months.map((m) => m.label),
    source: budget ? "budget-import" : imported.length ? "posted-ledger+import" : "posted-ledger",
    importedMonths: imported,
    accounts: Object.fromEntries(accounts.map((a) => [a[0], rollup(a[0]).map(money)])),
    salesTotals: sales.map(money),
    salesAdjustmentTotals: adj.map(money),
    costOfGoodsSoldTotals: cogs.map(money),
    expenseTotals: exp.map(money),
    otherIncomeTotals: other.map(money),
    taxTotals: tax.map(money),
    salesAndAdjustmentsTotals: salesAndAdj.map(money),
    grossProfitTotals: gross.map(money),
    netProfitBeforeTaxTotals: npbt.map(money),
    netProfitAfterTaxTotals: npbt.map((v, i) => money(v.minus(tax[i]))),
  };
}

/** Same shape as loadMonthlyBalanceSheet: month end balances, null where nothing was imported. */
export function balanceSheetReport(companyIds: number[], period: Period): Json {
  const accounts = CHART.filter((r) => BS.includes(r[3]));
  const present = period.months.map((m) => hasFigures(m.year, m.calendarMonth));
  const blank = () => present.map((p) => (p ? new Decimal(0) : null));
  const own = new Map(accounts.map((a) => [a[0], blank()]));
  const profitLoss = blank();
  period.months.forEach((m, i) => {
    if (!present[i]) return;
    for (const company of companyIds) {
      for (const [code, , , , , base] of accounts) own.get(code)![i] = own.get(code)![i]!.plus(figure(base, company, code, m.year, m.calendarMonth));
      profitLoss[i] = profitLoss[i]!.plus(figure(140_000 * m.calendarMonth, company, "3999", m.year, m.calendarMonth));
    }
  });
  const children = new Map<string, string[]>();
  for (const a of accounts) if (a[4]) children.set(a[4], [...(children.get(a[4]) ?? []), a[0]]);
  const rollup = (code: string): (Decimal | null)[] => {
    const result = [...own.get(code)!];
    for (const child of children.get(code) ?? []) rollup(child).forEach((v, i) => { if (v && result[i]) result[i] = result[i]!.plus(v); });
    return result;
  };
  const out = (values: (Decimal | null)[]) => values.map((v) => (v === null ? null : money(v)));
  const categoryTotals: Record<number, (string | null)[]> = {};
  for (const id of BS) {
    const totals = blank();
    for (const a of accounts.filter((x) => x[3] === id)) own.get(a[0])!.forEach((v, i) => { if (v && totals[i]) totals[i] = totals[i]!.plus(v); });
    if (id === CAT.retained) profitLoss.forEach((v, i) => { if (v && totals[i]) totals[i] = totals[i]!.plus(v); });
    categoryTotals[id] = out(totals);
  }
  return {
    companyId: companyIds.length > 1 ? "all" : companyIds[0],
    ...(companyIds.length > 1 ? { companyIds } : {}),
    year: period.year,
    period: { ...period, months: period.months.map(({ month, start_date, end_date, label }) => ({ month, start_date, end_date, label })) },
    monthLabels: period.months.map((m) => m.label),
    importedMonths: period.months
      .filter((_, i) => present[i])
      .map((m) => ({ month: m.month, versionId: 900703, versionName: "DEMO October close", importedAt: `${LAST_IMPORTED.year}-11-05T09:00:00.000Z` })),
    accounts: { ...Object.fromEntries(accounts.map((a) => [a[0], out(rollup(a[0]))])), "": out(profitLoss) },
    categoryTotals,
  };
}

export function registerFinance(routes: Routes, ctx: SandboxContext): void {
  const chart = routes.collection<Json>("/api/accounts", demoChart(), { firstNewId: 990601, newestFirst: false, without: ["delete"] });
  ctx.chart = chart;
  routes
    .get("/api/profit-loss/monthly", (req) => profitLossReport(companiesOf(req.query), periodFromQuery(req.query), false))
    .get("/api/budget/monthly", (req) => profitLossReport(DEMO_COMPANY_IDS, periodFromQuery(req.query), true))
    .add("GET", "/api/balance-sheet/monthly", (req) => ok(balanceSheetReport(companiesOf(req.query), periodFromQuery(req.query))));
}

/** A Profit and Loss total as the screen shows it, e.g. "1,234.56", for lesson questions. */
export function plFigure(companyId: number | "all", month: number, key: string): string {
  const ids = companyId === "all" ? DEMO_COMPANY_IDS : [companyId];
  const report = profitLossReport(ids, periodOf({ year: LAST_IMPORTED.year, month: 1 }, 12, "calendar", LAST_IMPORTED.year), false);
  const value = Number((report[key] as string[])[month - 1]);
  return value.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** One account's own figure for a company and month, as the reports use it. */
export function accountFigure(companyId: number, code: string, year: number, month: number): Decimal {
  const row = CHART.find((r) => r[0] === code);
  return row ? figure(row[5], companyId, code, year, month) : new Decimal(0);
}
