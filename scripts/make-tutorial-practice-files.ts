/**
 * Builds the tutorial's practice files and the import previews the tutorial
 * shows for them.
 *
 *   npx tsx scripts/make-tutorial-practice-files.ts
 *
 * Writes:
 *   client/public/tutorial/*.xlsx, *.csv   files a learner downloads and uploads
 *   client/src/tutorial/fixtures/practice-previews.json
 *
 * The workbooks follow AutoCount's export layout and every figure is dummy,
 * taken from the same formula as the tutorial's DEMO reports. Each workbook is
 * then read by the real import parser (server/profit-loss-import-parser.ts),
 * and the parser's own preview is what the tutorial shows after an upload, so
 * the lesson screens match what LFMS shows for a real file. The script fails
 * if the parser finds any error or any total that does not match.
 *
 * Run it again only when the DEMO chart or figures change; the output is
 * committed.
 */
import ExcelJS from "exceljs";
import Decimal from "decimal.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PRACTICE_FILE_MARK, parseStatementWorkbook, type ChartAccount, type StatementEntry } from "../server/profit-loss-import-parser";
import { CHART, accountFigure } from "../client/src/tutorial/fixtures/finance";
import { PRACTICE_FILES, PRACTICE_STATEMENT } from "../client/src/tutorial/fixtures/practice";

const ROOT = join(import.meta.dirname, "..");
const PUBLIC = join(ROOT, "client/public/tutorial");
const COMPANY = { id: 900003, name: "DEMO GAMMA ENGINEERING SDN BHD" };
const YEAR = 2026;
const PRACTICE = PRACTICE_FILES;

const CAT = { capital: 1, retained: 2, nonCurrentAsset: 3, otherAssets: 4, currentAsset: 5, currentLiability: 6, sales: 7, salesAdjustment: 8, cogs: 9, otherIncome: 10, expenses: 11, tax: 12, nonCurrentLiability: 13 };
const chart = new Map<string, ChartAccount>(CHART.map(([code, name, , category]) => [code, { code, name, category_id: category }]));
const accountsIn = (category: number) => CHART.filter((r) => r[3] === category);
const childrenOf = (code: string) => CHART.filter((r) => r[4] === code);
const sum = (values: Decimal[]) => values.reduce((a, b) => a.plus(b), new Decimal(0));

/** AutoCount figure for an account: its own amount plus its children's (parents include children). */
function fileFigure(code: string, month: number): Decimal {
  return accountFigure(COMPANY.id, code, YEAR, month).plus(sum(childrenOf(code).map((c) => fileFigure(c[0], month))));
}

type Row = { description: string; code?: string; indent?: number; amounts?: Decimal[] };

function sheetWith(title: string, period: string, header: string[], rows: Row[]): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(COMPANY.name.slice(0, 31));
  ws.addRow([COMPANY.name]).font = { bold: true };
  ws.addRow([title]).font = { bold: true };
  ws.addRow([period]);
  ws.addRow([`${PRACTICE_FILE_MARK} · DUMMY FIGURES · FOR THE LFMS TUTORIAL ONLY`]).font = { italic: true, color: { argb: "FFB45309" } };
  ws.addRow([]);
  ws.addRow(header).font = { bold: true };
  for (const r of rows) {
    const row = ws.addRow([" ".repeat(r.indent ?? 0) + r.description, r.code ?? "", ...(r.amounts ?? []).map((v) => v.toNumber())]);
    if (!r.code) row.font = { bold: true };
    row.eachCell((cell, c) => { if (c > 2) cell.numFmt = "#,##0.00;(#,##0.00)"; });
  }
  ws.getColumn(1).width = 44;
  ws.getColumn(2).width = 12;
  for (let c = 3; c <= header.length; c++) ws.getColumn(c).width = 16;
  return wb;
}

/** Account rows with their children indented under them, as AutoCount lists them. */
function accountRows(category: number, months: number[], sign = 1): Row[] {
  const rows: Row[] = [];
  const add = (code: string, name: string, indent: number) => {
    rows.push({ description: name, code, indent, amounts: months.map((m) => fileFigure(code, m).times(sign)) });
    for (const child of childrenOf(code)) add(child[0], child[1], indent + 2);
  };
  for (const [code, name, , , parent] of accountsIn(category)) if (!parent) add(code, name, 0);
  return rows;
}

function total(rows: Row[], months: number[]): Decimal[] {
  return months.map((_, i) => sum(rows.filter((r) => r.code && !(r.indent ?? 0)).map((r) => r.amounts![i])));
}

function profitLossWorkbook(): ExcelJS.Workbook {
  // AutoCount lists the month to date first, then the earlier months.
  const months = [11, 10, 9, 8];
  const header = ["Description", "Acc. No.", "M-T-D", "Oct 2026", "Sep 2026", "Aug 2026"];
  const sales = accountRows(CAT.sales, months);
  const adjustments = accountRows(CAT.salesAdjustment, months, -1); // shown as a positive deduction
  const cogs = accountRows(CAT.cogs, months);
  const other = accountRows(CAT.otherIncome, months);
  const expenses = accountRows(CAT.expenses, months);
  const tax = accountRows(CAT.tax, months);
  const netSales = total(sales, months).map((v, i) => v.minus(total(adjustments, months)[i]));
  const gross = netSales.map((v, i) => v.minus(total(cogs, months)[i]));
  const net = gross.map((v, i) => v.plus(total(other, months)[i]).minus(total(expenses, months)[i]));
  const after = net.map((v, i) => v.minus(total(tax, months)[i]));
  return sheetWith("Profit and Loss Statement", "From 01/08/2026 To 30/11/2026", header, [
    { description: "SALES" }, ...sales,
    { description: "LESS: SALES ADJUSTMENT" }, ...adjustments,
    { description: "NET SALES", amounts: netSales },
    { description: "LESS: COST OF GOODS SOLD" }, ...cogs,
    { description: "GROSS PROFIT", amounts: gross },
    { description: "ADD: OTHER INCOMES" }, ...other,
    { description: "LESS: EXPENSES" }, ...expenses,
    { description: "NET PROFIT", amounts: net },
    { description: "LESS: TAXATION" }, ...tax,
    { description: "NET PROFIT AFTER TAXATION", amounts: after },
  ]);
}

function balanceSheetWorkbook(): ExcelJS.Workbook {
  const months = [11];
  const header = ["Description", "Acc. No.", "This Year"];
  const section = (category: number) => accountRows(category, months);
  const nonCurrent = section(CAT.nonCurrentAsset), current = section(CAT.currentAsset), other = section(CAT.otherAssets);
  const currentLiab = section(CAT.currentLiability), nonCurrentLiab = section(CAT.nonCurrentLiability);
  const capital = section(CAT.capital), retained = section(CAT.retained);
  const assets = sum([nonCurrent, current, other].map((r) => total(r, months)[0]));
  const liabilitiesAndEquity = sum([currentLiab, nonCurrentLiab, capital, retained].map((r) => total(r, months)[0]));
  // The year's result so far is what makes the two sides agree.
  const profit = assets.minus(liabilitiesAndEquity);
  return sheetWith("Balance Sheet", "As at 30/11/2026", header, [
    { description: "NON-CURRENT ASSETS" }, ...nonCurrent,
    { description: "CURRENT ASSETS" }, ...current, ...other,
    { description: "TOTAL ASSETS", amounts: [assets] },
    { description: "CURRENT LIABILITIES" }, ...currentLiab,
    { description: "NON-CURRENT LIABILITIES" }, ...nonCurrentLiab,
    { description: "SHAREHOLDERS' EQUITY" }, ...capital, ...retained,
    { description: "PROFIT/(LOSS)", amounts: [profit] },
    { description: "TOTAL LIABILITIES AND SHAREHOLDERS' EQUITY", amounts: [liabilitiesAndEquity.plus(profit)] },
  ]);
}

// Every line is marked TUTORIAL PRACTICE: the real statement import refuses these rows.
const BANK_STATEMENT = ["date,description,amount", ...PRACTICE_STATEMENT.rows.map((r) => `${r.date},${r.description},${r.amount}`), ""].join("\n");

async function parsed(wb: ExcelJS.Workbook, filename: string, kind: "profit_loss" | "balance_sheet"): Promise<StatementEntry> {
  const path = join(tmpdir(), `lfms-practice-${process.pid}-${filename}`);
  await wb.xlsx.writeFile(path);
  const [entry, ...rest] = await parseStatementWorkbook(path, filename, chart, kind, { allowPractice: true });
  const problems = [...entry.errors, ...entry.lines.flatMap((l) => l.errors.map((e) => `row ${l.row}: ${e}`)), ...entry.checks.filter((c) => !c.matches).map((c) => `${c.label} ${c.column}: file ${c.file}, calculated ${c.calculated}`)];
  if (rest.length || problems.length || !entry.checks.length) throw new Error(`${filename} does not import cleanly:\n${problems.join("\n") || "no totals checked"}`);
  writeFileSync(join(PUBLIC, filename), Buffer.from(await wb.xlsx.writeBuffer()));
  return { ...entry, key: `practice-${kind}`, suggestedCompanyId: COMPANY.id };
}

mkdirSync(PUBLIC, { recursive: true });
const previews = {
  profit_loss: await parsed(profitLossWorkbook(), PRACTICE.profitLoss, "profit_loss"),
  balance_sheet: await parsed(balanceSheetWorkbook(), PRACTICE.balanceSheet, "balance_sheet"),
};
writeFileSync(join(PUBLIC, PRACTICE.bankStatement), BANK_STATEMENT);
writeFileSync(join(ROOT, "client/src/tutorial/fixtures/practice-previews.json"), JSON.stringify({ files: PRACTICE, ...previews }));
for (const [kind, e] of Object.entries(previews))
  console.log(`${kind}: ${e.filename}, ${e.lines.length} accounts, ${e.checks.length} totals checked, all match`);
