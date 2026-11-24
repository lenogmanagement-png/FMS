import { test, expect } from "@playwright/test";
import { formatCompanyYearEnd } from "../client/src/company-year-end";

test("Companies displays year ends as month and current calendar year", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  const companies = await (await page.request.get("/api/companies")).json();
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Companies", exact: true }).click();
  for (const company of companies.slice(0, 4)) {
    const row = page.locator("main tbody tr").filter({ has: page.getByRole("cell", { name: company.code, exact: true }).first() });
    await expect(row.getByRole("cell", { name: formatCompanyYearEnd(company.year_end), exact: true })).toBeVisible();
    await row.getByRole("button", { name: "Fiscal Year", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Fiscal Year", exact: true });
    const [day, month] = company.year_end.split("/").map(Number);
    await expect(dialog.getByLabel("Financial year-end day")).toHaveValue(String(day));
    await expect(dialog.getByLabel("Financial year-end month")).toHaveValue(String(month));
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  }
  await page.screenshot({ path: "test-results/company-year-end.png" });
});
