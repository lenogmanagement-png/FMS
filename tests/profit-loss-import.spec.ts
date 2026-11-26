import { test, expect } from "@playwright/test";

// Preview only: never confirms, so no financial figures are written.
test("Profit and Loss import previews an AutoCount statement per company", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
  await page.getByRole("button", { name: "Import Profit and Loss" }).click();
  const dialog = page.getByRole("dialog", { name: "Import Profit and Loss" });
  await dialog.getByLabel("AutoCount Excel files").setInputFiles("attached_assets/Profit_and_Loss_Statement_(41)_1795659415218.xlsx");
  await dialog.getByRole("button", { name: "Preview upload" }).click();
  const statements = dialog.getByRole("table", { name: "Profit and Loss import statements" });
  await expect(statements).toContainText("Jul 2026, Aug 2026, Sep 2026, Oct 2026, Nov 2026");
  await expect(statements).toContainText("Matches");
  await expect(dialog.getByRole("table", { name: "AutoCount totals check" })).not.toContainText("✗");
  await expect(dialog.getByRole("button", { name: "Confirm import" })).toBeEnabled();
  await page.screenshot({ path: "test-results/pl-import-preview.png" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});
