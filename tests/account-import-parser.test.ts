import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseAccountWorkbook, categoryTypes } from "../server/account-import-parser";

const categories = Object.keys(categoryTypes).map((name, i) => ({ id: i + 1, name }));
const fixture = "attached_assets/Chart_of_Account_(9)_1795493968389.xlsx";
describe("Chart of Accounts workbook", () => {
  it("reads all supplied accounts, categories, parents and currencies", async () => {
    const rows = await parseAccountWorkbook(fixture, categories, []);
    expect(rows).toHaveLength(252);
    expect(rows.flatMap(r => r.errors)).toEqual([]);
    expect(new Set(rows.map(r => r.category)).size).toBe(12);
    expect(rows.find(r => r.code === "200-1000")?.parent_code).toBe("200-0000");
    expect(rows.find(r => r.code === "310-3000")?.currency).toBe("USD");
    expect(rows.find(r => r.code === "310-5000")?.currency).toBe("CNY");
  });
  it("flags missing columns and invalid, duplicate or cyclic rows", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "account-import-"));
    const file = path.join(dir, "test.xlsx");
    try {
      const wb = new ExcelJS.Workbook(), sheet = wb.addWorksheet("Accounts");
      sheet.addRow(["Acc. No.", "Parent Acc. No.", "Description", "Account Type", "Currency"]);
      sheet.addRow(["100-0000", "100-0001", "First Account", "Capital", "MYR"]);
      sheet.addRow(["100-0001", "100-0000", "Second Account", "Capital", "MYR"]);
      sheet.addRow(["300-0000", "", "Duplicate", "Unknown Category", "INVALID"]);
      sheet.addRow(["200-0000", "999-9999", "Missing Parent", "Expenses", "MYR"]);
      sheet.addRow(["300-0000", "", "Duplicate Again", "Capital", "MYR"]);
      await wb.xlsx.writeFile(file);
      const rows = await parseAccountWorkbook(file, categories, []);
      expect(rows[0].errors.join(" ")).toMatch(/Circular/);
      expect(rows[1].errors.join(" ")).toMatch(/Circular/);
      expect(rows[2].errors.join(" ")).toMatch(/Duplicate/);
      expect(rows[2].errors.join(" ")).toMatch(/Unknown Account Type/);
      expect(rows[2].errors.join(" ")).toMatch(/currency/);
      expect(rows[3].errors.join(" ")).toMatch(/not found/);
      sheet.getRow(1).getCell(4).value = "Wrong header";
      await wb.xlsx.writeFile(file);
      await expect(parseAccountWorkbook(file, categories, [])).rejects.toThrow("Missing column: Account Type");
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
  });
  it("marks existing codes as skipped without replacing their classification", async () => {
    const rows = await parseAccountWorkbook(fixture, categories, [{ code: "100-0000", type: "equity", parent_code: null }]);
    expect(rows.find(r => r.code === "100-0000")?.action).toBe("Skip");
  });
});
