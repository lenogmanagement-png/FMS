import { test, expect } from "@playwright/test";

// Preview only: never confirms, so no financial figures are written.
test("Profit and Loss import previews an AutoCount statement per company", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
  await page.getByRole("button", { name: "Import Profit and Loss" }).click();
  const dialog = page.getByRole("dialog", { name: "Import Profit and Loss" });
  await expect(dialog.getByRole("tab", { name: "Upload", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(dialog.getByRole("region", { name: "Upload versions" })).toHaveCount(0);
  await dialog.getByRole("tab", { name: "Upload versions" }).click();
  await expect(dialog.getByRole("region", { name: "Upload versions" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Preview upload" })).toHaveCount(0);
  await page.screenshot({ path: "/tmp/pl-versions-tab.png" });
  await dialog.getByRole("tab", { name: "Upload", exact: true }).click();
  await page.screenshot({ path: "/tmp/pl-upload-tab.png" });
  const rows = dialog.getByRole("table", { name: "Companies to import" });
  for (const name of ["LENOG SDN BHD", "LENOG SARAWAK", "SP PENGERANG"]) await expect(rows).toContainText(name);
  await expect(dialog.getByRole("button", { name: "Preview upload" })).toBeDisabled();
  await dialog.getByLabel("Upload version name").fill("Preview only name");
  await dialog.getByLabel("Upload file for LENOG SARAWAK").setInputFiles("attached_assets/Profit_and_Loss_Statement_(41)_1795659415218.xlsx");
  await expect(rows.getByRole("row", { name: /LENOG SARAWAK/ })).toContainText("Profit_and_Loss_Statement");
  await dialog.getByRole("button", { name: "Preview upload" }).click();
  const statements = dialog.getByRole("table", { name: "Profit and Loss import statements" });
  await expect(statements).toContainText("Jul 2026, Aug 2026, Sep 2026, Oct 2026, Nov 2026");
  await expect(statements).toContainText("Matches");
  await expect(statements).toContainText("LENOG SARAWAK");
  await expect(dialog.getByRole("table", { name: "AutoCount totals check" })).not.toContainText("✗");
  await expect(dialog.getByRole("button", { name: "Confirm import" })).toBeEnabled();
  await expect(dialog.getByLabel("Upload version name")).toHaveValue("Preview only name");

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});

// Preview only: a file with an account missing from Chart of Accounts must be blocked and listed.
test("Profit and Loss import blocks files with accounts missing from Chart of Accounts", async ({ page }) => {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile("attached_assets/Profit_and_Loss_Statement_(41)_1795659415218.xlsx");
  const sheet = workbook.worksheets[0];
  let codeColumn = 0, target = 0;
  sheet.eachRow((row, r) => row.eachCell((cell, c) => {
    const t = String(cell.value ?? "").trim().toLowerCase();
    if (["acc. no.", "acc no", "account no."].includes(t)) codeColumn = c;
    else if (codeColumn === c && !target && /^\d{3}-\d{4}$/.test(t)) target = r;
  }));
  sheet.getRow(target).getCell(codeColumn).value = "999-9999";
  const file = test.info().outputPath("missing-account.xlsx");
  await workbook.xlsx.writeFile(file);

  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
  await page.getByRole("button", { name: "Import Profit and Loss" }).click();
  const dialog = page.getByRole("dialog", { name: "Import Profit and Loss" });
  await dialog.getByLabel("Upload file for LENOG SARAWAK").setInputFiles(file);
  await dialog.getByRole("button", { name: "Preview upload" }).click();
  await expect(dialog.getByText("Import blocked.")).toBeVisible();
  const invalid = dialog.getByRole("table", { name: "Invalid line items" });
  await expect(invalid.locator("tbody tr")).toHaveCount(1);
  await expect(invalid).toContainText("999-9999");
  await expect(invalid).toContainText("is not in the Chart of Accounts");
  await expect(dialog.getByRole("button", { name: "Confirm import" })).toBeDisabled();
  await page.screenshot({ path: "/tmp/pl-import-blocked.png" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});
