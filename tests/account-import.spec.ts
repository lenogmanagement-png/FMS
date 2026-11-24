import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import ExcelJS from "exceljs";

const fixture = "attached_assets/Chart_of_Account_(9)_1795493968389.xlsx";
test("preview, reset, cancel and confirmed categorized import using the supplied workbook", async ({ page, request }) => {
  test.setTimeout(120000);
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  const code = `I${Date.now().toString(36)}`.slice(0, 10).toUpperCase();
  const company = await (await page.request.post("/api/companies", { data: { code, short_name: code, name: `Import Test ${code}` } })).json();
  const scope = `company=${company.id}`;
  const getAccounts = async () => (await page.request.get(`/api/accounts?${scope}`)).json();
  const initial = await getAccounts();
  try {
    await page.goto("/");
    await page.locator(".company-selector").click();
    await page.locator(".company-dropdown").getByRole("button", { name: new RegExp(code) }).click();
    await page.locator("nav").getByRole("button", { name: "Chart of Accounts", exact: true }).click();
    await page.getByRole("button", { name: "Import accounts", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Import Chart of Accounts" });
    const invalidWorkbook = new ExcelJS.Workbook();
    const invalidSheet = invalidWorkbook.addWorksheet("Accounts");
    invalidSheet.addRow(["Acc. No.", "Parent Acc. No.", "Description", "Account Type", "Currency"]);
    invalidSheet.addRow(["999-0000", "", "Invalid Category Account", "Unknown category", "MYR"]);
    await dialog.getByLabel("Excel workbook").setInputFiles({
      name: "invalid.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: Buffer.from(await invalidWorkbook.xlsx.writeBuffer()),
    });
    const invalidResponse = page.waitForResponse(r => r.url().includes("/account-imports/preview"));
    await dialog.getByRole("button", { name: "Preview upload", exact: true }).click();
    const invalidPreview = await (await invalidResponse).json();
    await expect(dialog.getByRole("button", { name: "Confirm import", exact: true })).toBeDisabled();
    await expect(dialog.getByRole("table")).toContainText("Unknown Account Type");
    expect((await page.request.post(`/api/account-imports/${invalidPreview.id}/confirm?${scope}`)).ok()).toBe(false);
    expect((await getAccounts()).length).toBe(initial.length);
    await dialog.getByRole("button", { name: "Reset", exact: true }).click();
    const preview = async () => {
      await dialog.getByLabel("Excel workbook").setInputFiles(fixture);
      const response = page.waitForResponse(r => r.url().includes("/account-imports/preview"));
      await dialog.getByRole("button", { name: "Preview upload", exact: true }).click();
      const result = await (await response).json();
      await expect(dialog.getByRole("table", { name: "Account import preview" }).locator("tbody tr")).toHaveCount(252);
      return result;
    };
    const first = await preview();
    expect((await getAccounts()).length).toBe(initial.length);
    await dialog.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(dialog.getByRole("table")).toHaveCount(0);
    expect((await page.request.post(`/api/account-imports/${first.id}/confirm?${scope}`)).status()).toBe(404);
    await preview();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect((await getAccounts()).length).toBe(initial.length);
    await page.getByRole("button", { name: "Import accounts", exact: true }).click();
    const third = await preview();
    await page.screenshot({ path: "test-results/account-import-preview.png" });
    // Other users cannot confirm a preview owned by the uploader.
    await request.post("/api/auth/login", { data: { email: "finance@lenog.demo", password: "LenogDemo2026!" } });
    expect((await request.post(`/api/account-imports/${third.id}/confirm?${scope}`)).ok()).toBe(false);
    const committed = page.waitForResponse(r => r.url().includes(`/${third.id}/confirm`));
    await dialog.getByRole("button", { name: "Confirm import", exact: true }).click();
    expect((await (await committed).json()).inserted).toBe(252);
    await expect(dialog).toHaveCount(0);
    const accounts = await getAccounts();
    expect(accounts.length).toBe(initial.length + 252);
    expect(accounts.find((a: any) => a.code === "310-3000").currency).toBe("USD");
    expect(accounts.find((a: any) => a.code === "200-1000").parent_code).toBe("200-0000");
    const table = page.getByRole("table", { name: "Chart of accounts by category" });
    await expect(table.locator('tbody[aria-label="Capital"]')).toContainText("100-0000");
    await expect(table.locator('tbody[aria-label="Tax"]')).toContainText("TAX");
    expect((await (await page.request.post(`/api/account-imports/${third.id}/confirm?${scope}`)).json()).inserted).toBe(252);
    expect((await getAccounts()).length).toBe(accounts.length);
    await page.getByRole("button", { name: "Import accounts", exact: true }).click();
    const duplicate = await preview();
    expect(duplicate.rows.every((r: any) => r.action === "Skip")).toBe(true);
    await expect(dialog.getByRole("button", { name: "Confirm import", exact: true })).toBeDisabled();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await request.post("/api/auth/login", { data: { email: "auditor@lenog.demo", password: "LenogDemo2026!" } });
    const forbidden = await request.post("/api/account-imports/preview?company=1", {
      multipart: { file: { name: "accounts.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: await fs.readFile(fixture) } },
    });
    expect(forbidden.status()).toBe(403);
    await page.reload();
    expect((await getAccounts()).length).toBe(accounts.length);
  } finally {
    const archived = await page.request.patch(`/api/companies/${company.id}`, { data: { ...company, active: false } });
    expect(archived.ok()).toBe(true);
  }
});
