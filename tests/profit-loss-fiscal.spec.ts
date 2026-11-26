import { test, expect } from "@playwright/test";
import { reportPeriod } from "../server/report-period";

test("Fiscal Year disables the calendar dropdown and follows each company's year end", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  const companies = await (await page.request.get("/api/companies")).json();
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
  const year = page.getByLabel("Financial year", { exact: true });
  const fiscal = page.getByRole("checkbox", { name: "Fiscal Year", exact: true });
  const table = page.getByRole("table", { name: "Profit and Loss account categories" });
  await expect(fiscal).not.toBeChecked();
  await year.selectOption("2020");
  await expect(table.locator("thead th.account-month-cell").first()).toHaveText("Jan 2020");
  await fiscal.check();
  await expect(year).toBeDisabled();
  await expect(year).toHaveCSS("cursor", "not-allowed");
  for (const company of companies.slice(0, 2)) {
    await page.getByRole("tab", { name: company.short_name || company.name, exact: true }).click();
    await expect(fiscal).toBeChecked();
    await expect(year).toBeDisabled();
    const expected = reportPeriod(0, company.year_end, undefined, company.year_end_year);
    const data = await (await page.request.get(`/api/profit-loss/monthly?company=${company.id}&fiscalYear=true&year=invalid`)).json();
    expect(data.period.start).toBe(expected.start);
    expect(data.period.end).toBe(expected.end);
    await expect(page.getByRole("status", { name: "Fiscal year period" })).toContainText(expected.label);
    await expect(table.locator("thead .account-month-cell")).toHaveText([...expected.months.map(m => m.label), "Total"]);
    await expect(table.locator('[data-report-total="net-profit-after-tax"] .account-month-cell')).toHaveText(
      [...data.netProfitAfterTaxTotals, data.netProfitAfterTaxTotals.reduce((t: number, v: string) => t + Number(v), 0)]
        .map((v: string | number) => Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
  }
  await page.screenshot({ path: "test-results/profit-loss-fiscal.png" });
  await fiscal.uncheck();
  await expect(year).toBeEnabled();
  await expect(year).toHaveValue("2020");
  await expect(table.locator("thead th.account-month-cell").first()).toHaveText("Jan 2020");
  await expect(page.getByRole("status", { name: "Fiscal year period" })).toHaveCount(0);
  await year.selectOption("2035");
  await expect(table.locator("thead th.account-month-cell").first()).toHaveText("Jan 2035");
});
