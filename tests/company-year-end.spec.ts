import { test, expect } from "@playwright/test";
import { companyYearEndYear, formatCompanyYearEnd } from "../client/src/company-year-end";

test("Companies shows the financial year end as month and year, edited inside Edit", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  const companies = await (await page.request.get("/api/companies")).json();
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Companies", exact: true }).click();
  for (const company of companies.slice(0, 4)) {
    const row = page.locator("main tbody tr").filter({ has: page.getByRole("cell", { name: company.code, exact: true }).first() });
    await expect(row.getByRole("cell", { name: formatCompanyYearEnd(company.year_end, undefined, company.year_end_year), exact: true })).toBeVisible();
    await expect(row.getByRole("button", { name: "Fiscal Year", exact: true })).toHaveCount(0);
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    const month = Number(company.year_end.split("/")[1]);
    await expect(page.getByLabel("Financial year end month")).toHaveValue(String(month));
    await expect(page.getByLabel("Financial year end year")).toHaveValue(String(companyYearEndYear(company.year_end, company.year_end_year)));
    await expect(page.locator('.modal select[name="year_end_day"]')).toHaveCount(0);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
  }
  await page.screenshot({ path: "test-results/company-year-end.png" });
});
