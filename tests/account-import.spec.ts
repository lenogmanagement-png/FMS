import { test, expect } from "@playwright/test";

test("shared import previews existing workbook and supports reset and cancel without writes", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Chart of Accounts", exact: true }).click();
  await page.getByRole("button", { name: "Import accounts", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Import Chart of Accounts" });
  await expect(dialog).toContainText("All companies");
  await dialog.getByLabel("Excel workbook").setInputFiles("attached_assets/Chart_of_Account_(9)_1795493968389.xlsx");
  await dialog.getByRole("button", { name: "Preview upload", exact: true }).click();
  await expect(dialog.getByRole("table", { name: "Account import preview" }).locator("tbody tr")).toHaveCount(252);
  await expect(dialog.getByRole("button", { name: "Confirm import", exact: true })).toBeDisabled();
  await dialog.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(dialog.getByRole("table")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});
