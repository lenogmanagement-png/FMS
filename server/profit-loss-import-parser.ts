import ExcelJS from "exceljs";
import { Decimal, money } from "./money";

// Parses AutoCount "Profit and Loss Statement" Excel exports.
// Layout: a "Description" / "Acc. No." header row followed by amount columns
// labelled "M-T-D" (month to date) and "Mmm yyyy". Child accounts are indented
// under their parent, and AutoCount parent rows already include their children.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export const PL_CATEGORIES = [7, 8, 9, 10, 11, 12];
export const BS_CATEGORIES = [1, 2, 3, 4, 5, 6, 13];
const ASSET_CATEGORIES = [3, 4, 5];
export type StatementKind = "profit_loss" | "balance_sheet";
const SALES_ADJUSTMENT = 8;

export type ChartAccount = { code: string; name: string; category_id: number | null };
export type PeriodColumn = { column: number; label: string; kind: "month" | "mtd" | "ignored"; year?: number; month?: number };
export type ImportLine = {
  row: number; code: string; name: string; depth: number; category_id: number | null;
  fileAmounts: string[]; ownAmounts: string[]; errors: string[];
};
export type Check = { label: string; column: string; file: string; calculated: string; matches: boolean };
export type StatementEntry = {
  key: string; filename: string; sheet: string;
  columns: PeriodColumn[]; mtdDefault: { year: number; month: number } | null;
  lines: ImportLine[]; errors: string[]; warnings: string[]; checks: Check[];
  suggestedCompanyId: number | null;
  // Balance Sheet only: AutoCount's uncoded PROFIT/(LOSS) row, one value per amount column.
  profitLoss?: string[];
};

const text = (cell: ExcelJS.Cell) => {
  const v: any = cell.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "object" && "richText" in v) return v.richText.map((r: any) => r.text).join("");
  if (typeof v === "object" && "result" in v) return String(v.result ?? "");
  return String(v);
};
function amount(cell: ExcelJS.Cell): Decimal | null | "invalid" {
  let v: any = cell.value;
  if (v && typeof v === "object" && "result" in v) v = v.result;
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return new Decimal(v);
  const s = String(v).trim().replace(/,/g, "");
  const negative = /^\(.*\)$/.test(s);
  const core = negative ? s.slice(1, -1) : s;
  if (!/^-?\d+(\.\d+)?$/.test(core)) return "invalid";
  return negative ? new Decimal(core).neg() : new Decimal(core);
}
export function parsePeriodLabel(label: string): Omit<PeriodColumn, "column" | "label"> {
  const clean = label.trim().toLowerCase();
  if (clean === "m-t-d" || clean === "mtd") return { kind: "mtd" };
  const match = /^([a-z]{3})[a-z]*[\s-]+(\d{4})$/.exec(clean);
  if (match && MONTHS.includes(match[1])) return { kind: "month", year: Number(match[2]), month: MONTHS.indexOf(match[1]) + 1 };
  return { kind: "ignored" };
}
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function suggestCompany(names: string[], companies: { id: number; name: string; short_name: string }[]) {
  const haystack = norm(names.join(" "));
  // Prefer the longest matching name so "LENOG SDN BHD" does not capture "LENOG SARAWAK".
  const hits = companies.flatMap(c => [c.name, c.short_name].filter(n => n && norm(n).length >= 2)
    .filter(n => haystack.includes(norm(n))).map(n => ({ id: c.id, length: norm(n).length })));
  hits.sort((a, b) => b.length - a.length);
  return hits[0]?.id ?? null;
}

// Balance Sheet exports have one "This Year" / "Balance" column with no date; the user picks its month.
function balanceSheetPeriod(label: string): Omit<PeriodColumn, "column" | "label"> {
  const parsed = parsePeriodLabel(label);
  if (parsed.kind !== "ignored") return parsed;
  return ["this year", "balance", "current", "as at"].includes(label.trim().toLowerCase()) ? { kind: "mtd" } : { kind: "ignored" };
}

export function parseStatementSheet(sheet: ExcelJS.Worksheet, filename: string, chart: Map<string, ChartAccount>, kind: StatementKind = "profit_loss"): StatementEntry {
  const balanceSheet = kind === "balance_sheet";
  const reportName = balanceSheet ? "Balance Sheet" : "Profit and Loss";
  const entry: StatementEntry = { key: "", filename, sheet: sheet.name, columns: [], mtdDefault: null,
    lines: [], errors: [], warnings: [], checks: [], suggestedCompanyId: null };
  let headerRow = 0, codeColumn = 0, descriptionColumn = 0;
  for (let r = 1; r <= Math.min(sheet.rowCount, 20) && !headerRow; r++) {
    sheet.getRow(r).eachCell((cell, c) => {
      const t = text(cell).trim().toLowerCase();
      if (t === "acc. no." || t === "acc no" || t === "account no.") codeColumn = c;
      if (t === "description") descriptionColumn = c;
    });
    if (codeColumn && descriptionColumn) headerRow = r;
    else { codeColumn = 0; descriptionColumn = 0; }
  }
  if (!headerRow) { entry.errors.push(`Not an AutoCount ${reportName} statement: no Description / Acc. No. header row found.`); return entry; }
  sheet.getRow(headerRow).eachCell((cell, c) => {
    if (c === codeColumn || c === descriptionColumn) return;
    const label = text(cell).trim();
    if (label) entry.columns.push({ column: c, label, ...(balanceSheet ? balanceSheetPeriod(label) : parsePeriodLabel(label)) });
  });
  if (balanceSheet && entry.columns.filter(c => c.kind === "mtd").length > 1)
    entry.errors.push("More than one undated balance column was found. Export one balance column per file.");
  const dated = entry.columns.filter(c => c.kind === "month");
  const seen = new Set<string>();
  for (const c of dated) {
    const key = `${c.year}-${c.month}`;
    if (seen.has(key)) entry.errors.push(`Month ${c.label} appears in more than one column.`);
    seen.add(key);
  }
  if (!entry.columns.some(c => c.kind !== "ignored")) entry.errors.push(balanceSheet ? "No balance column was found." : "No month or M-T-D amount columns were found.");
  if (dated.length) {
    // AutoCount lists earlier months after M-T-D, so M-T-D is the month after the latest dated column.
    const latest = dated.reduce((a, b) => (a.year! * 12 + a.month! >= b.year! * 12 + b.month! ? a : b));
    const next = latest.year! * 12 + latest.month!;
    entry.mtdDefault = { year: Math.floor(next / 12), month: (next % 12) + 1 };
  }
  const amountColumns = entry.columns.filter(c => c.kind !== "ignored");
  const ignored = entry.columns.filter(c => c.kind === "ignored");
  if (ignored.length) entry.warnings.push(`Ignored columns: ${ignored.map(c => c.label).join(", ")}.`);

  // Walk rows; indentation defines the AutoCount hierarchy within a section.
  const stack: { line: ImportLine; indent: number; children: ImportLine[] }[] = [];
  const allNodes: { line: ImportLine; children: ImportLine[] }[] = [];
  const summaries = new Map<string, Decimal[]>();
  const codes = new Map<string, number>();
  for (let r = headerRow + 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const rawDescription = text(row.getCell(descriptionColumn));
    const description = rawDescription.trim();
    const code = text(row.getCell(codeColumn)).trim();
    const values = amountColumns.map(c => amount(row.getCell(c.column)));
    if (description.toLowerCase() === "description") continue; // second header row
    if (!code) {
      stack.length = 0;
      if (description && values.some(v => v !== null && v !== "invalid"))
        summaries.set(description.toUpperCase().replace(/\s+/g, " "), values.map(v => (v instanceof Decimal ? v : new Decimal(0))));
      continue;
    }
    const indent = rawDescription.length - rawDescription.trimStart().length;
    const account = chart.get(code);
    const line: ImportLine = { row: r, code, name: description, depth: 0, category_id: account?.category_id ?? null,
      fileAmounts: [], ownAmounts: [], errors: [] };
    if (!account) line.errors.push(`Account ${code} is not in the Chart of Accounts.`);
    else if (!(balanceSheet ? BS_CATEGORIES : PL_CATEGORIES).includes(account.category_id ?? -1))
      line.errors.push(`Account ${code} is not assigned to a ${reportName} category in Chart of Accounts.`);
    if (codes.has(code)) line.errors.push(`Account ${code} appears more than once (also row ${codes.get(code)}).`);
    codes.set(code, r);
    if (values.some(v => v === "invalid")) line.errors.push("Contains a non-numeric amount.");
    line.fileAmounts = values.map(v => money(v instanceof Decimal ? v : 0));
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    line.depth = stack.length;
    const node = { line, indent, children: [] as ImportLine[] };
    stack[stack.length - 1]?.children.push(line);
    stack.push(node);
    allNodes.push(node);
    entry.lines.push(line);
  }
  if (!entry.lines.length && !entry.errors.length) entry.errors.push("No account rows were found.");

  // Own figure = AutoCount figure minus direct children, so report rollups never double-count.
  for (const { line, children } of allNodes) {
    line.ownAmounts = line.fileAmounts.map((value, i) => {
      let own = new Decimal(value);
      for (const child of children) own = own.minus(child.fileAmounts[i]);
      // AutoCount shows sales adjustments as positive deductions; the report adds them as signed values.
      if (!balanceSheet && line.category_id === SALES_ADJUSTMENT) own = own.neg();
      return money(own);
    });
  }

  if (balanceSheet) return reconcileBalanceSheet(entry, summaries, amountColumns);
  // Reconcile against AutoCount's own summary rows.
  const total = (ids: number[]) => amountColumns.map((_, i) => entry.lines
    .filter(l => ids.includes(l.category_id ?? -1))
    .reduce((sum, l) => sum.plus(l.ownAmounts[i]), new Decimal(0)));
  const sales = total([7, 8]), cogs = total([9]), other = total([10]), expenses = total([11]), tax = total([12]);
  const gross = sales.map((v, i) => v.minus(cogs[i]));
  const net = gross.map((v, i) => v.plus(other[i]).minus(expenses[i]));
  const after = net.map((v, i) => v.minus(tax[i]));
  const checks: [string, string, Decimal[]][] = [
    ["Net sales", "NET SALES", sales], ["Gross profit", "GROSS PROFIT", gross],
    ["Net profit before tax", "NET PROFIT", net], ["Net profit after tax", "NET PROFIT AFTER TAXATION", after]];
  for (const [label, source, calculated] of checks) {
    const file = summaries.get(source);
    if (!file) continue;
    amountColumns.forEach((column, i) => entry.checks.push({ label, column: column.label, file: money(file[i]),
      calculated: money(calculated[i]), matches: money(file[i]) === money(calculated[i]) }));
  }
  if (entry.checks.some(c => !c.matches))
    entry.warnings.push("Some calculated totals differ from the AutoCount totals in this file. Check the account categories in Chart of Accounts.");
  return entry;
}

function reconcileBalanceSheet(entry: StatementEntry, summaries: Map<string, Decimal[]>, amountColumns: PeriodColumn[]) {
  const profitLossKey = [...summaries.keys()].find(k => k.replace(/\s/g, "") === "PROFIT/(LOSS)");
  const profitLoss = profitLossKey ? summaries.get(profitLossKey)! : amountColumns.map(() => new Decimal(0));
  entry.profitLoss = profitLoss.map(money);
  const total = (match: (categoryId: number) => boolean) => amountColumns.map((_, i) => entry.lines
    .filter(l => l.category_id !== null && match(l.category_id))
    .reduce((sum, l) => sum.plus(l.ownAmounts[i]), new Decimal(0)));
  const assets = total(id => ASSET_CATEGORIES.includes(id));
  const liabilitiesAndEquity = total(id => !ASSET_CATEGORIES.includes(id)).map((v, i) => v.plus(profitLoss[i]));
  const checks: [string, string | undefined, Decimal[]][] = [
    ["Total assets", "TOTAL ASSETS", assets],
    ["Total liabilities and shareholders' equity", [...summaries.keys()].find(k => k.startsWith("TOTAL LIABILITIES")), liabilitiesAndEquity]];
  for (const [label, source, calculated] of checks) {
    const file = source ? summaries.get(source) : undefined;
    if (!file) continue;
    amountColumns.forEach((column, i) => entry.checks.push({ label, column: column.label, file: money(file[i]),
      calculated: money(calculated[i]), matches: money(file[i]) === money(calculated[i]) }));
  }
  if (entry.checks.some(c => !c.matches))
    entry.warnings.push("Some calculated totals differ from the AutoCount totals in this file. Check the account categories in Chart of Accounts.");
  return entry;
}

// Budget files are the user's own layout: an "Acc. Code" column, an unlabelled
// description column, and one column per month (Excel dates or "Mmm yyyy").
// Rows are flat, so each row's amount is that account's own figure.
export function parseBudgetSheet(sheet: ExcelJS.Worksheet, filename: string, chart: Map<string, ChartAccount>): StatementEntry {
  const entry: StatementEntry = { key: "", filename, sheet: sheet.name, columns: [], mtdDefault: null,
    lines: [], errors: [], warnings: [], checks: [], suggestedCompanyId: null };
  let headerRow = 0, codeColumn = 0, descriptionColumn = 0;
  for (let r = 1; r <= Math.min(sheet.rowCount, 20) && !headerRow; r++) {
    sheet.getRow(r).eachCell((cell, c) => {
      const t = text(cell).trim().toLowerCase();
      if (["acc. code", "acc code", "account code", "acc. no.", "acc no", "account no."].includes(t)) codeColumn = c;
      if (["description", "account name", "account"].includes(t)) descriptionColumn = c;
    });
    if (codeColumn) headerRow = r;
  }
  if (!headerRow) { entry.errors.push("Not a budget file: no Acc. Code header row found."); return entry; }
  if (!descriptionColumn) descriptionColumn = codeColumn > 1 ? codeColumn - 1 : 0;
  sheet.getRow(headerRow).eachCell((cell, c) => {
    if (c === codeColumn || c === descriptionColumn) return;
    let v: any = cell.value;
    if (v && typeof v === "object" && "result" in v) v = v.result;
    if (v instanceof Date) {
      entry.columns.push({ column: c, label: `${MONTHS[v.getUTCMonth()][0].toUpperCase()}${MONTHS[v.getUTCMonth()].slice(1)} ${v.getUTCFullYear()}`,
        kind: "month", year: v.getUTCFullYear(), month: v.getUTCMonth() + 1 });
      return;
    }
    const label = text(cell).trim();
    if (!label) return;
    const parsed = parsePeriodLabel(label);
    entry.columns.push({ column: c, label, ...(parsed.kind === "mtd" ? { kind: "ignored" as const } : parsed) });
  });
  const dated = entry.columns.filter(c => c.kind === "month");
  const seen = new Set<string>();
  for (const c of dated) {
    const key = `${c.year}-${c.month}`;
    if (seen.has(key)) entry.errors.push(`Month ${c.label} appears in more than one column.`);
    seen.add(key);
  }
  if (!dated.length) entry.errors.push("No month columns were found. Use a date or \"Mmm yyyy\" heading for each month.");
  const ignored = entry.columns.filter(c => c.kind === "ignored");
  if (ignored.length) entry.warnings.push(`Ignored columns: ${ignored.map(c => c.label).join(", ")}.`);
  const codes = new Map<string, number>();
  for (let r = headerRow + 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const code = text(row.getCell(codeColumn)).trim();
    if (!code) continue;
    const description = descriptionColumn ? text(row.getCell(descriptionColumn)).trim() : "";
    const values = dated.map(c => amount(row.getCell(c.column)));
    const account = chart.get(code);
    const line: ImportLine = { row: r, code, name: description || account?.name || "", depth: 0, category_id: account?.category_id ?? null,
      fileAmounts: [], ownAmounts: [], errors: [] };
    if (!account) line.errors.push(`Account ${code} is not in the Chart of Accounts.`);
    else if (!PL_CATEGORIES.includes(account.category_id ?? -1))
      line.errors.push(`Account ${code} is not assigned to a Profit and Loss category in Chart of Accounts.`);
    if (codes.has(code)) line.errors.push(`Account ${code} appears more than once (also row ${codes.get(code)}).`);
    codes.set(code, r);
    if (values.some(v => v === "invalid")) line.errors.push("Contains a non-numeric amount.");
    line.fileAmounts = values.map(v => money(v instanceof Decimal ? v : 0));
    // Same sign convention as Profit and Loss imports: sales adjustments are entered as positive deductions.
    line.ownAmounts = line.fileAmounts.map(v => line.category_id === SALES_ADJUSTMENT ? money(new Decimal(v).neg()) : v);
    entry.lines.push(line);
  }
  // Only dated columns carry amounts; drop the rest so column indexes line up with amounts.
  entry.columns = dated;
  if (!entry.lines.length && !entry.errors.length) entry.errors.push("No account rows were found.");
  return entry;
}

export type ImportKind = StatementKind | "budget";
// The tutorial's practice files carry this line so they can never reach real figures.
export const PRACTICE_FILE_MARK = "DEMO PRACTICE FILE";
export const PRACTICE_FILE_ERROR = "This is the LFMS tutorial practice file with dummy figures. It can only be used inside a tutorial lesson.";
function isPracticeSheet(sheet: ExcelJS.Worksheet) {
  for (let r = 1; r <= Math.min(sheet.rowCount, 10); r++)
    if (text(sheet.getRow(r).getCell(1)).toUpperCase().includes(PRACTICE_FILE_MARK)) return true;
  return false;
}
export async function parseStatementWorkbook(path: string, filename: string, chart: Map<string, ChartAccount>, kind: ImportKind = "profit_loss",
  { allowPractice = false }: { allowPractice?: boolean } = {}) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(path);
  if (!workbook.worksheets.length) throw new Error(`${filename}: no worksheet found.`);
  return workbook.worksheets.filter(s => s.rowCount > 0).map(s => {
    const entry = kind === "budget" ? parseBudgetSheet(s, filename, chart) : parseStatementSheet(s, filename, chart, kind);
    if (!allowPractice && isPracticeSheet(s)) entry.errors.unshift(PRACTICE_FILE_ERROR);
    return entry;
  });
}
