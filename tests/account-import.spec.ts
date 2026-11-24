import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import ExcelJS from "exceljs";
import { query } from "../server/db";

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
    await expect(table.locator('[data-account-code="200-0000"]')).toHaveAttribute("data-depth", "0");
    await expect(table.locator('[data-account-code="200-1000"]')).toHaveAttribute("data-depth", "1");
    await expect(table.locator('[data-account-code="200-1001"]')).toHaveAttribute("data-depth", "1");
    await expect(table.locator('[data-account-code="200-1001"]')).toContainText("Child of 200-0000");
    expect((await (await page.request.post(`/api/account-imports/${third.id}/confirm?${scope}`)).json()).inserted).toBe(252);
    expect((await getAccounts()).length).toBe(accounts.length);
    await page.getByRole("button", { name: "Import accounts", exact: true }).click();
    const duplicate = await preview();
    expect(duplicate.rows.every((r: any) => r.action === "Skip")).toBe(true);
    await expect(dialog.getByRole("button", { name: "Confirm import", exact: true })).toBeDisabled();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await table.getByRole("button", { name: "Add child account under 200-1000", exact: true }).click();
    await expect(page.locator('.modal select[name="parent_code"]')).toHaveValue("200-1000");
    await expect(page.locator('.modal select[name="category_id"]')).toHaveValue("3");
    await expect(page.locator('.modal select[name="type"]')).toHaveValue("asset");
    await page.locator('.modal input[name="code"]').fill("200-1099");
    await page.locator('.modal input[name="name"]').fill("Test Child Account");
    await page.locator('.modal button[type="submit"]').click();
    await expect(page.locator(".modal")).toHaveCount(0);
    await expect(table.locator('[data-account-code="200-1099"]')).toHaveAttribute("data-depth", "2");
    const created = (await getAccounts()).find((a: any) => a.code === "200-1099");
    expect(created.parent_code).toBe("200-1000");
    const collapseParent = (code: string) => table.getByRole("button", { name: `Collapse account ${code}`, exact: true });
    const expandParent = (code: string) => table.getByRole("button", { name: `Expand account ${code}`, exact: true });
    await collapseParent("200-1000").click();
    await expect(expandParent("200-1000")).toHaveAttribute("aria-expanded", "false");
    await expect(table.locator('[data-account-code="200-1099"]')).toHaveCount(0);
    await expect(table.locator('[data-account-code="200-1001"]')).toBeVisible();
    await collapseParent("200-0000").click();
    await expect(table.locator('[data-account-code="200-1000"]')).toHaveCount(0);
    await expect(table.locator('[data-account-code="200-1001"]')).toHaveCount(0);
    await expandParent("200-0000").focus();
    await page.keyboard.press("Enter");
    await expect(expandParent("200-1000")).toBeVisible();
    await expect(table.locator('[data-account-code="200-1099"]')).toHaveCount(0);
    await expandParent("200-1000").focus();
    await page.keyboard.press("Space");
    await expect(table.locator('[data-account-code="200-1099"]')).toBeVisible();
    await collapseParent("200-1000").click();
    await table.getByRole("button", { name: "Collapse Non-Current Asset", exact: true }).click();
    await table.getByRole("button", { name: "Expand Non-Current Asset", exact: true }).click();
    await expect(expandParent("200-1000")).toBeVisible();
    await table.getByRole("button", { name: "Add child account under 200-1000", exact: true }).click();
    await page.locator(".modal").getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(table.locator('[data-account-code="200-1099"]')).toBeVisible();
    const badParent = await page.request.post(`/api/accounts?${scope}`, {
      data: { code: "200-1098", name: "Invalid Parent Test", type: "equity", parent_code: "200-1000", category_id: 3 },
    });
    expect(badParent.ok()).toBe(false);
    const cycle = await page.request.patch(`/api/accounts/${accounts.find((a: any) => a.code === "200-1000").id}?${scope}`, {
      data: { name: "ERP SOFTWARE DEVELOPMENT", parent_code: "200-1099", active: true, category_id: 3 },
    });
    expect(cycle.ok()).toBe(false);
    await page.screenshot({ path: "test-results/account-hierarchy.png" });
    await request.post("/api/auth/login", { data: { email: "auditor@lenog.demo", password: "LenogDemo2026!" } });
    const forbidden = await request.post("/api/account-imports/preview?company=1", {
      multipart: { file: { name: "accounts.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: await fs.readFile(fixture) } },
    });
    expect(forbidden.status()).toBe(403);
    await page.reload();
    expect((await getAccounts()).length).toBe(accounts.length + 1);
    await page.locator(".company-selector").click();
    await page.locator(".company-dropdown").getByRole("button", { name: new RegExp(code) }).click();
    await page.locator("nav").getByRole("button", { name: "Chart of Accounts", exact: true }).click();
    const reset = page.getByRole("button", { name: "Reset", exact: true });
    await reset.click();
    const warning = page.getByRole("alertdialog");
    await expect(warning).toContainText(company.name);
    await warning.getByRole("button", { name: "Cancel", exact: true }).click();
    expect((await getAccounts()).length).toBe(accounts.length + 1);
    await reset.click();
    await warning.getByRole("button", { name: "Continue to confirmation" }).click();
    await expect(warning.getByRole("button", { name: "Delete all accounts" })).toBeDisabled();
    await warning.getByLabel(/Type RESET/).fill("RESET");
    await page.screenshot({ path: "test-results/account-reset-confirmation.png" });
    await warning.getByRole("button", { name: "Delete all accounts" }).click();
    await expect(warning.getByRole("alert")).toContainText("Reset blocked");
    expect((await getAccounts()).length).toBe(accounts.length + 1);
    await warning.getByRole("button", { name: "Cancel", exact: true }).click();
    // Remove only the unused default bank link in this isolated test fixture.
    await query("DELETE FROM bank_accounts WHERE company_id=$1", [company.id]);
    const otherBefore = await (await page.request.get("/api/accounts?company=1")).json();
    const categoriesBefore = await (await page.request.get("/api/account-categories")).json();
    expect((await request.post(`/api/accounts/reset-preview?${scope}`)).status()).toBe(403);
    expect((await page.request.post("/api/accounts/reset-preview?company=all")).ok()).toBe(false);
    await reset.click();
    await warning.getByRole("button", { name: "Continue to confirmation" }).click();
    await warning.getByRole("button", { name: "Cancel", exact: true }).click();
    expect((await getAccounts()).length).toBe(accounts.length + 1);
    await reset.click();
    const previewResponse = page.waitForResponse(r => r.url().includes("/accounts/reset-preview"));
    await warning.getByRole("button", { name: "Continue to confirmation" }).click();
    const resetPreview = await (await previewResponse).json();
    expect((await page.request.post(`/api/accounts/reset?${scope}`, {
      data: { previewId: resetPreview.id, confirmation: "no" },
    })).ok()).toBe(false);
    await warning.getByLabel(/Type RESET/).fill("RESET");
    await warning.getByRole("button", { name: "Delete all accounts" }).click();
    await expect(warning).toHaveCount(0);
    await expect(reset).toBeDisabled();
    expect(await getAccounts()).toEqual([]);
    expect(await (await page.request.get("/api/accounts?company=1")).json()).toEqual(otherBefore);
    expect(await (await page.request.get("/api/account-categories")).json()).toEqual(categoriesBefore);
    expect((await page.request.post(`/api/accounts/reset?${scope}`, {
      data: { previewId: resetPreview.id, confirmation: "RESET" },
    })).ok()).toBe(true);
    expect((await page.request.post(`/api/account-imports/${third.id}/confirm?${scope}`)).status()).toBe(404);
    await page.reload();
    expect(await getAccounts()).toEqual([]);
  } finally {
    const archived = await page.request.patch(`/api/companies/${company.id}`, { data: { ...company, active: false } });
    expect(archived.ok()).toBe(true);
  }
});
