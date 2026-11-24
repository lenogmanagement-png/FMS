import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../server/db";
import { initCompany, journal } from "../server/accounting";
import { buildMonthlyProfitLoss, loadMonthlyProfitLoss } from "../server/profit-loss-monthly";
import { deleteSharedChart, requireChartManager, sharedChartSnapshot, syncSharedAccounts, validateSharedParent } from "../server/shared-accounts";
import { parseAccountWorkbook } from "../server/account-import-parser";

// All writes occur in a temporary schema inside a transaction that is rolled
// back. Never create or reset shared test accounts in the working companies.
let db: PoolClient;
beforeEach(async () => {
  db = await pool.connect();
  await db.query("BEGIN");
  const schema = `test_shared_${crypto.randomBytes(6).toString("hex")}`;
  await db.query(`CREATE SCHEMA ${schema}`);
  await db.query(`SET LOCAL search_path TO ${schema},public`);
  for (const name of (await fs.readdir("migrations")).filter(f => f.endsWith(".sql")).sort()) {
    if (name.startsWith("011")) {
      await db.query("INSERT INTO users(id,email,name,password_hash,role) VALUES(1,'test@example.invalid','Test','unused','director')");
      await db.query("INSERT INTO companies(id,code,name,short_name) VALUES(1,'AA','Company A','AA'),(2,'BB','Company B','BB')");
      await db.query(`INSERT INTO accounts(company_id,code,name,type,category_id,parent_code) VALUES
        (1,'1000','Cash','asset',5,NULL),
        (1,'980-0000','Sales parent','revenue',7,NULL),
        (1,'980-1000','Sales child','revenue',7,'980-0000'),
        (1,'980-1100','Sales grandchild','revenue',7,'980-1000'),
        (1,'980-2000','Sales sibling','revenue',7,NULL),
        (1,'980-3000','Adjustment','revenue',8,NULL),
        (2,'1000','Cash','asset',5,NULL)`);
    }
    await db.query(await fs.readFile(`migrations/${name}`, "utf8"));
  }
}, 30000);
afterEach(async () => {
  if (db) { await db.query("ROLLBACK"); db.release(); }
});

describe("universal Chart of Accounts", () => {
  it("preserves ledger IDs and shares imports, edits and future company definitions", async () => {
    const a = (await db.query("SELECT * FROM accounts WHERE company_id=1 ORDER BY code")).rows;
    const b = (await db.query("SELECT * FROM accounts WHERE company_id=2 ORDER BY code")).rows;
    expect(a.map(r => r.code)).toEqual(b.map(r => r.code));
    expect(a.find(r => r.code === "980-0000").id).toBe(2);
    const snapshot = await sharedChartSnapshot(db);
    const categories = (await db.query("SELECT * FROM account_categories")).rows;
    const existing = (await db.query("SELECT * FROM shared_accounts")).rows;
    const uploaded = await parseAccountWorkbook("attached_assets/Chart_of_Account_(9)_1795493968389.xlsx", categories, existing);
    expect(uploaded).toHaveLength(252);
    expect(uploaded.flatMap(r => r.errors)).toEqual([]);
    for (const row of uploaded) {
      await db.query("INSERT INTO shared_accounts(code,name,type,parent_code,category_id,currency) VALUES($1,$2,$3,$4,$5,$6)",
        [row.code, row.name, row.type, row.parent_code, row.category_id, row.currency]);
    }
    await syncSharedAccounts(db);
    expect((await sharedChartSnapshot(db)).snapshot).not.toBe(snapshot.snapshot);
    expect((await db.query("SELECT count(*)::int AS n FROM accounts WHERE company_id=2")).rows[0].n).toBe(258);
    expect((await db.query("SELECT parent_code,currency FROM accounts WHERE company_id=2 AND code='310-3000'")).rows[0].currency).toBe("USD");
    await db.query("UPDATE shared_accounts SET name='Shared edited name',category_id=8 WHERE code='980-2000'");
    await syncSharedAccounts(db);
    expect((await db.query("SELECT name FROM accounts WHERE code='980-2000'")).rows.every(r => r.name === "Shared edited name")).toBe(true);
    await db.query("INSERT INTO companies(id,code,name,short_name) VALUES(3,'CC','Company C','CC')");
    await initCompany(db, 3);
    expect((await db.query("SELECT count(*)::int AS n FROM accounts WHERE company_id=3")).rows[0].n).toBe(258);
    await expect(validateSharedParent(db, "980-0000", "revenue", "980-1100")).rejects.toThrow("cycle");
    await expect(validateSharedParent(db, "980-0000", "revenue", "1000")).rejects.toThrow("classification");
    expect(() => requireChartManager({ role: "finance" })).toThrow();
    expect(() => requireChartManager({ role: "auditor" })).toThrow();
    expect(() => requireChartManager({ role: "director" })).not.toThrow();
  });

  it("resets every company atomically and refuses linked financial records", async () => {
    await db.query("INSERT INTO bank_accounts(company_id,name,masked_number,account_code) VALUES(2,'Linked bank','test','1000')");
    const before = await sharedChartSnapshot(db);
    await db.query("SAVEPOINT blocked_reset");
    await expect(deleteSharedChart(db)).rejects.toMatchObject({ code: "23503" });
    await db.query("ROLLBACK TO SAVEPOINT blocked_reset");
    expect(await sharedChartSnapshot(db)).toEqual(before);
    await db.query("DELETE FROM bank_accounts");
    expect(await deleteSharedChart(db)).toBe(6);
    expect((await db.query("SELECT count(*)::int AS n FROM accounts")).rows[0].n).toBe(0);
    expect((await db.query("SELECT count(*)::int AS n FROM account_categories")).rows[0].n).toBe(13);
    await db.query("INSERT INTO companies(id,code,name,short_name) VALUES(3,'CC','Company C','CC')");
    await initCompany(db, 3);
    expect((await db.query("SELECT count(*)::int AS n FROM accounts")).rows[0].n).toBe(0);
  });
});

describe("Total Sales", () => {
  it("loads company fiscal balances across years and excludes dates outside the period", async () => {
    await db.query("UPDATE companies SET year_end=CASE WHEN id=1 THEN '30/06' ELSE '31/03' END");
    for (const [companyId, date, amount] of [
      [1, "2026-06-30", "900"], [1, "2026-07-01", "10"],
      [1, "2027-01-01", "20"], [1, "2027-06-30", "30"], [1, "2027-07-01", "800"],
      [2, "2026-04-01", "40"], [2, "2027-03-31", "50"], [2, "2027-04-01", "700"],
    ] as const) {
      await journal(db, companyId, `${companyId}-${date}`, date, "Fiscal test", [
        { code: "980-1000", debit: "0", credit: amount }, { code: "1000", debit: amount, credit: "0" },
      ], 1);
    }
    const options = { fiscalYear: true, now: new Date("2026-11-24T12:00:00Z") };
    const first = await loadMonthlyProfitLoss(db, 1, 2000, options);
    expect(first.period.start).toBe("2026-07-01");
    expect(first.salesTotals).toEqual(["10.00", ...Array(5).fill("0.00"), "20.00", ...Array(4).fill("0.00"), "30.00"]);
    expect(first.netProfitAfterTaxTotals).toEqual(first.salesTotals);
    expect((await loadMonthlyProfitLoss(db, 1, 2100, options)).salesTotals).toEqual(first.salesTotals);
    const second = await loadMonthlyProfitLoss(db, 2, 2000, options);
    expect(second.period.start).toBe("2026-04-01");
    expect(second.salesTotals).toEqual(["40.00", ...Array(10).fill("0.00"), "50.00"]);
    const calendar = await loadMonthlyProfitLoss(db, 1, 2026);
    expect(calendar.salesTotals[5]).toBe("900.00");
    expect(calendar.salesTotals[6]).toBe("10.00");
  });
  it("totals tax direct postings once across parent and child accounts", () => {
    const result = buildMonthlyProfitLoss([
      { code: "tax-parent", parent_code: null, category_id: 12 },
      { code: "tax-child", parent_code: "tax-parent", category_id: 12 },
      { code: "tax-grandchild", parent_code: "tax-child", category_id: 12 },
      { code: "other-tax", parent_code: null, category_id: 12 },
      { code: "expense", parent_code: null, category_id: 11 },
    ], [
      { code: "tax-parent", month: 1, amount: "10.10" },
      { code: "tax-child", month: 1, amount: "20.20" },
      { code: "tax-grandchild", month: 1, amount: "-5.15" },
      { code: "other-tax", month: 1, amount: "2.25" },
      { code: "tax-child", month: 2, amount: "-3.50" },
      { code: "expense", month: 1, amount: "1000" },
    ]);
    expect(result.taxTotals).toEqual(["27.40", "-3.50", ...Array(10).fill("0.00")]);
    expect(result.accounts["tax-parent"][0]).toBe("25.15");
    expect(buildMonthlyProfitLoss([], []).taxTotals).toEqual(Array(12).fill("0.00"));
  });
  it("calculates gross profit as signed sales plus adjustments minus costs", () => {
    const result = buildMonthlyProfitLoss([
      { code: "sales", parent_code: null, category_id: 7 },
      { code: "adjustment", parent_code: null, category_id: 8 },
      { code: "cost", parent_code: null, category_id: 9 },
      { code: "expense", parent_code: null, category_id: 11 },
      { code: "income", parent_code: null, category_id: 10 },
      { code: "tax", parent_code: null, category_id: 12 },
    ], [
      { code: "sales", month: 1, amount: "100.20" },
      { code: "adjustment", month: 1, amount: "-10.10" },
      { code: "cost", month: 1, amount: "30.05" },
      { code: "expense", month: 1, amount: "999" },
      { code: "income", month: 1, amount: "888" },
      { code: "tax", month: 1, amount: "500" },
      { code: "cost", month: 2, amount: "20.10" },
      { code: "cost", month: 3, amount: "-5.15" },
    ]);
    expect(result.grossProfitTotals).toEqual(["60.05", "-20.10", "5.15", ...Array(9).fill("0.00")]);
    expect(result.netProfitBeforeTaxTotals).toEqual(["-50.95", "-20.10", "5.15", ...Array(9).fill("0.00")]);
    expect(result.netProfitAfterTaxTotals).toEqual(["-550.95", "-20.10", "5.15", ...Array(9).fill("0.00")]);
    expect(buildMonthlyProfitLoss([], []).netProfitAfterTaxTotals).toEqual(Array(12).fill("0.00"));
    const credit = buildMonthlyProfitLoss([
      { code: "sales", parent_code: null, category_id: 7 },
      { code: "tax", parent_code: null, category_id: 12 },
    ], [
      { code: "sales", month: 1, amount: "100.30" },
      { code: "tax", month: 1, amount: "20.10" },
      { code: "tax", month: 2, amount: "-5.25" },
    ]);
    expect(credit.netProfitAfterTaxTotals).toEqual(["80.20", "5.25", ...Array(10).fill("0.00")]);
    expect(buildMonthlyProfitLoss([], []).netProfitBeforeTaxTotals).toEqual(Array(12).fill("0.00"));
    expect(buildMonthlyProfitLoss([], []).grossProfitTotals).toEqual(Array(12).fill("0.00"));
  });
  it("totals all expense branches once, including nested accounts and credits", async () => {
    await db.query(`INSERT INTO shared_accounts(code,name,type,category_id,parent_code) VALUES
      ('900-0000','Expense parent','expense',11,NULL),
      ('900-1000','Expense child','expense',11,'900-0000'),
      ('900-1100','Expense grandchild','expense',11,'900-1000'),
      ('909-0000','CSR','expense',11,NULL),
      ('909-1000','CSR child','expense',11,'909-0000')`);
    await syncSharedAccounts(db);
    for (const [code, value] of [["900-0000", "10.10"], ["900-1000", "20.20"], ["900-1100", "5.50"], ["909-1000", "100"]]) {
      await journal(db, 1, code, "2026-03-01", "Expense test", [
        { code, debit: value, credit: "0" }, { code: "1000", debit: "0", credit: value },
      ], 1);
    }
    await journal(db, 1, "expense-credit", "2026-03-02", "Expense credit", [
      { code: "900-1000", debit: "0", credit: "2.25" }, { code: "1000", debit: "2.25", credit: "0" },
    ], 1);
    const report = await loadMonthlyProfitLoss(db, 1, 2026);
    expect(report.accounts["900-0000"][2]).toBe("33.55");
    expect(report.accounts["909-0000"][2]).toBe("100.00");
    expect(report.expenseTotals).toEqual(["0.00", "0.00", "133.55", ...Array(9).fill("0.00")]);
    expect(report.costOfGoodsSoldTotals).toEqual(Array(12).fill("0.00"));
    expect((await loadMonthlyProfitLoss(db, 2, 2026)).expenseTotals).toEqual(Array(12).fill("0.00"));
    expect((await loadMonthlyProfitLoss(db, 1, 2025)).expenseTotals).toEqual(Array(12).fill("0.00"));
  });
  it("sums direct and child postings once, by company and calendar month", async () => {
    const post = async (company: number, reference: string, date: string, code: string, value: string, reverse = false) =>
      journal(db, company, reference, date, reference, [
        { code: "1000", debit: reverse ? "0" : value, credit: reverse ? value : "0" },
        { code, debit: reverse ? value : "0", credit: reverse ? "0" : value },
      ], 1);
    await post(1, "parent", "2026-01-01", "980-0000", "10");
    await post(1, "child", "2026-01-02", "980-1000", "100");
    await post(1, "grandchild", "2026-01-03", "980-1100", "20");
    await post(1, "refund", "2026-01-04", "980-1000", "2", true);
    await post(1, "other category", "2026-01-05", "980-3000", "1000");
    await post(1, "February", "2026-02-01", "980-1000", "5");
    await post(1, "prior year", "2025-01-01", "980-1000", "50");
    await post(2, "other company", "2026-01-01", "980-1000", "777");
    const report = await loadMonthlyProfitLoss(db, 1, 2026);
    expect(report.salesTotals).toEqual(["128.00", "5.00", ...Array(10).fill("0.00")]);
    expect(report.salesAndAdjustmentsTotals).toEqual(["1128.00", "5.00", ...Array(10).fill("0.00")]);
    expect(report.accounts["980-0000"][0]).toBe("128.00");
    expect(report.accounts["980-1000"][0]).toBe("118.00");
    expect(report.accounts["980-1100"][0]).toBe("20.00");
    expect((await loadMonthlyProfitLoss(db, 2, 2026)).salesTotals[0]).toBe("777.00");
    expect((await loadMonthlyProfitLoss(db, 1, 2025)).salesTotals[0]).toBe("50.00");
  });
  it("handles fractional amounts exactly and produces zero for empty Sales", () => {
    const combined = buildMonthlyProfitLoss([
      { code: "sale", parent_code: null, category_id: 7 },
      { code: "adjustment", parent_code: null, category_id: 8 },
      { code: "other", parent_code: null, category_id: 10 },
    ], [
      { code: "sale", month: 1, amount: "100.20" },
      { code: "adjustment", month: 1, amount: "-10.10" },
      { code: "sale", month: 2, amount: "0.10" },
      { code: "adjustment", month: 2, amount: "0.20" },
      { code: "other", month: 1, amount: "999" },
    ]);
    expect(combined.salesAndAdjustmentsTotals).toEqual(["90.10", "0.30", ...Array(10).fill("0.00")]);
    expect(buildMonthlyProfitLoss([], []).salesAndAdjustmentsTotals).toEqual(Array(12).fill("0.00"));
    expect(buildMonthlyProfitLoss([], []).salesTotals).toEqual(Array(12).fill("0.00"));
    const result = buildMonthlyProfitLoss([{ code: "1", parent_code: null, category_id: 7 }],
      [{ code: "1", month: 1, amount: "0.1" }, { code: "1", month: 1, amount: "0.2" }]);
    expect(result.salesTotals[0]).toBe("0.30");
    expect(buildMonthlyProfitLoss([], []).salesAdjustmentTotals).toEqual(Array(12).fill("0.00"));
  });
  it("totals Sales Adjustment separately with signed parent and child postings", async () => {
    await db.query(`INSERT INTO shared_accounts(code,name,type,category_id,parent_code) VALUES
      ('980-3100','Adjustment child','revenue',8,'980-3000'),
      ('980-3110','Adjustment grandchild','revenue',8,'980-3100')`);
    await syncSharedAccounts(db);
    for (const [code, value] of [["980-3000", "10.10"], ["980-3100", "20.20"], ["980-3110", "30.30"]]) {
      await journal(db, 1, code, "2026-04-01", "Sales adjustment", [
        { code, debit: value, credit: "0" }, { code: "1000", debit: "0", credit: value },
      ], 1);
    }
    await journal(db, 1, "adjustment-credit", "2026-05-01", "Adjustment credit", [
      { code: "980-3100", debit: "0", credit: "5" }, { code: "1000", debit: "5", credit: "0" },
    ], 1);
    const report = await loadMonthlyProfitLoss(db, 1, 2026);
    expect(report.salesAdjustmentTotals).toEqual(["0.00", "0.00", "0.00", "-60.60", "5.00", ...Array(7).fill("0.00")]);
    expect(report.accounts["980-3000"][3]).toBe("-60.60");
    expect(report.accounts["980-3100"][3]).toBe("-50.50");
    expect(report.salesTotals).toEqual(Array(12).fill("0.00"));
    expect((await loadMonthlyProfitLoss(db, 2, 2026)).salesAdjustmentTotals).toEqual(Array(12).fill("0.00"));
    expect((await loadMonthlyProfitLoss(db, 1, 2025)).salesAdjustmentTotals).toEqual(Array(12).fill("0.00"));
  });
  it("totals only the machinery branch using cost debits without double-counting", async () => {
    await db.query(`INSERT INTO shared_accounts(code,name,type,category_id,parent_code) VALUES
      ('602-0000','Operations','cost',9,NULL),
      ('602-2000','Motor Vehicle, Plant and Machinery','cost',9,'602-0000'),
      ('602-2100','Vehicle hire','cost',9,'602-2000'),
      ('602-2110','Nested hire','cost',9,'602-2100'),
      ('602-3000','Other Operations costs','cost',9,'602-0000')`);
    await syncSharedAccounts(db);
    for (const [code, value] of [["602-2000", "10"], ["602-2100", "20"], ["602-2110", "5"], ["602-3000", "1000"]]) {
      await journal(db, 1, code, "2026-03-01", "Cost test", [
        { code, debit: value, credit: "0" }, { code: "1000", debit: "0", credit: value },
      ], 1);
    }
    const report = await loadMonthlyProfitLoss(db, 1, 2026);
    expect(report.accounts["602-2000"]).toEqual(["0.00", "0.00", "35.00", ...Array(9).fill("0.00")]);
    expect(report.accounts["602-2100"][2]).toBe("25.00");
    expect(report.accounts["602-0000"][2]).toBe("1035.00");
    expect(report.costOfGoodsSoldTotals).toEqual(["0.00", "0.00", "1035.00", ...Array(9).fill("0.00")]);
    expect((await loadMonthlyProfitLoss(db, 2, 2026)).costOfGoodsSoldTotals).toEqual(Array(12).fill("0.00"));
    expect((await loadMonthlyProfitLoss(db, 1, 2025)).costOfGoodsSoldTotals).toEqual(Array(12).fill("0.00"));
    expect((await loadMonthlyProfitLoss(db, 2, 2026)).accounts["602-2000"][2]).toBe("0.00");
    expect((await loadMonthlyProfitLoss(db, 1, 2025)).accounts["602-2000"][2]).toBe("0.00");
  });
});
