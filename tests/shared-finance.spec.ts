import { test, expect } from "@playwright/test";

// Read-only browser verification: shared chart mutation tests belong in the
// isolated rollback schema in shared-finance.test.ts.
test("shared reports show a company-specific Total Sales row and all-company reset warning", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  const companies = await (await page.request.get("/api/companies")).json();
  const baseline = await (await page.request.get(`/api/accounts?company=${companies[0].id}`)).json();
  const definitions = (rows: any[]) => rows.map(({ code, name, type, parent_code, category_id, currency }) =>
    ({ code, name, type, parent_code, category_id, currency }));
  for (const company of companies) {
    const accounts = await (await page.request.get(`/api/accounts?company=${company.id}`)).json();
    expect(definitions(accounts)).toEqual(definitions(baseline));
  }
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
  const table = page.getByRole("table", { name: "Profit and Loss account categories" });
  const sales = table.locator('tbody[aria-label="Sales"]');
  for (const company of companies.slice(0, 2)) {
    await page.getByRole("tab", { name: company.short_name || company.name, exact: true }).click();
    for (const year of ["2025", "2026"]) {
      await page.getByLabel("Financial year", { exact: true }).selectOption(year);
      const data = await (await page.request.get(`/api/profit-loss/monthly?company=${company.id}&year=${year}`)).json();
      await expect(sales.locator("tr").last().getByRole("rowheader")).toHaveText("Total Sales");
      await expect(sales.locator(".account-subtotal-row .account-month-cell")).toHaveText(data.salesTotals.map((v: string) =>
        Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
      const adjustments = table.locator('tbody[aria-label="Sales Adjustment"]');
      const taxTotal = table.locator('[data-category-total="tax"]');
      const afterTax = table.locator('tbody[aria-label="Tax"] tr').last();
      await expect(afterTax.getByRole("rowheader")).toHaveText("NET PROFIT AFTER TAX");
      expect(await afterTax.evaluate(el => el.previousElementSibling?.getAttribute("data-category-total"))).toBe("tax");
      await expect(afterTax.locator(".account-month-cell")).toHaveText(data.netProfitAfterTaxTotals.map((v: string) =>
        Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
      await expect(taxTotal.getByRole("rowheader")).toHaveText("TOTAL TAX");
      await expect(taxTotal.locator(".account-month-cell")).toHaveText(data.taxTotals.map((v: string) =>
        Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
      const expenseTotal = table.locator('[data-category-total="expenses"]');
      const beforeTax = table.locator('tbody[aria-label="Expenses"] tr').last();
      await expect(beforeTax.getByRole("rowheader")).toHaveText("NET PROFIT BEFORE TAX");
      expect(await beforeTax.evaluate(el => el.previousElementSibling?.getAttribute("data-category-total"))).toBe("expenses");
      await expect(beforeTax.locator(".account-month-cell")).toHaveText(data.netProfitBeforeTaxTotals.map((v: string) =>
        Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
      await expect(table.locator('tbody[aria-label="Tax"] [data-report-total="net-profit-before-tax"]')).toHaveCount(0);
      await expect(expenseTotal.getByRole("rowheader")).toHaveText("TOTAL EXPENSE");
      expect(await expenseTotal.evaluate(el => el.previousElementSibling?.getAttribute("data-subtotal-for"))).toBe("909-0000");
      await expect(expenseTotal.locator(".account-month-cell")).toHaveText(data.expenseTotals.map((v: string) =>
        Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
      const costTotal = table.locator('[data-category-total="cost-of-goods-sold"]');
      const grossProfit = table.locator('tbody[aria-label="Cost of Goods Sold"] tr').last();
      await expect(grossProfit.getByRole("rowheader")).toHaveText("GROSS PROFIT");
      expect(await grossProfit.evaluate(el => el.previousElementSibling?.getAttribute("data-category-total"))).toBe("cost-of-goods-sold");
      await expect(grossProfit.locator(".account-month-cell")).toHaveText(data.grossProfitTotals.map((v: string) =>
        Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
      await expect(costTotal.getByRole("rowheader")).toHaveText("TOTAL COST OF GOODS SOLD");
      await expect(costTotal.locator(".account-month-cell")).toHaveText(data.costOfGoodsSoldTotals.map((v: string) =>
        Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
      const combined = adjustments.locator("tr").last();
      await expect(combined.getByRole("rowheader")).toHaveText("TOTAL SALES AND ADJUSTMENTS");
      expect(await combined.evaluate(el => el.previousElementSibling?.querySelector("th")?.textContent)).toBe("Total Sales Adjustment");
      await expect(combined.locator(".account-month-cell")).toHaveText(data.salesAndAdjustmentsTotals.map((v: string) =>
        Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
      await expect(adjustments.locator(".account-subtotal-row:not(.account-combined-total-row) .account-month-cell")).toHaveText(data.salesAdjustmentTotals.map((v: string) =>
        Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
    }
  }
  await sales.getByRole("button", { name: "Collapse Sales", exact: true }).click();
  await expect(sales.locator("[data-account-code]")).toHaveCount(0);
  await expect(sales.getByRole("rowheader", { name: "Total Sales", exact: true })).toBeVisible();
  await sales.getByRole("button", { name: "Expand Sales", exact: true }).click();
  await expect(sales.locator("[data-account-code]").first()).toBeVisible();
  const adjustments = table.locator('tbody[aria-label="Sales Adjustment"]');
  await adjustments.getByRole("button", { name: "Collapse Sales Adjustment", exact: true }).click();
  await expect(adjustments.getByRole("rowheader", { name: "TOTAL SALES AND ADJUSTMENTS", exact: true })).toBeVisible();
  await expect(adjustments.locator("[data-account-code]")).toHaveCount(0);
  await expect(adjustments.getByRole("rowheader", { name: "Total Sales Adjustment", exact: true })).toBeVisible();
  await adjustments.getByRole("button", { name: "Expand Sales Adjustment", exact: true }).click();
  const machinery = table.locator('[data-subtotal-for="602-2000"]');
  await expect(machinery.getByRole("rowheader")).toHaveText("Total Motor Vehicle, Plant and Machinery");
  expect(await machinery.evaluate(el => el.previousElementSibling?.getAttribute("data-account-code"))).toBe("602-2500");
  expect(await machinery.evaluate(el => el.nextElementSibling?.getAttribute("data-account-code"))).toBe("602-3000");
  const selectedCompany = companies.slice(0, 2).at(-1);
  const data = await (await page.request.get(`/api/profit-loss/monthly?company=${selectedCompany.id}&year=2026`)).json();
  const administrative = table.locator('[data-subtotal-for="602-3000"]');
  await expect(administrative.getByRole("rowheader")).toHaveText("Total Administrative Fulfillment");
  expect(await administrative.evaluate(el => el.previousElementSibling?.getAttribute("data-account-code"))).toBe("602-3900");
  expect(await administrative.evaluate(el => el.nextElementSibling?.getAttribute("data-subtotal-for"))).toBe("602-0000");
  const operations = table.locator('[data-subtotal-for="602-0000"]');
  expect(await operations.evaluate(el => el.nextElementSibling?.getAttribute("data-account-code"))).toBe("603-0000");
  const parents = baseline.filter((a: any) => [7, 8, 9, 10, 11, 12].includes(a.category_id) &&
    baseline.some((child: any) => child.parent_code === a.code && child.category_id === a.category_id));
  await expect(table.locator("[data-subtotal-for]")).toHaveCount(parents.length);
  for (const parent of parents) {
    const subtotal = table.locator(`[data-subtotal-for="${parent.code}"]`);
    await expect(subtotal).toHaveCount(1);
    await expect(subtotal.locator(".account-month-cell")).toHaveText(data.accounts[parent.code].map((v: string) =>
      Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
  }
  await expect(administrative.locator(".account-month-cell")).toHaveText(data.accounts["602-3000"].map((v: string) =>
    Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
  await table.getByRole("button", { name: "Collapse account 602-3000", exact: true }).click();
  await expect(table.locator('[data-account-code="602-3100"]')).toHaveCount(0);
  await expect(administrative).toBeVisible();
  await table.getByRole("button", { name: "Expand account 602-3000", exact: true }).click();
  await expect(table.locator('[data-account-code="602-3100"]')).toBeVisible();
  await administrative.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/administrative-subtotal.png" });
  const wages = table.locator('[data-subtotal-for="602-1000"]');
  await expect(wages.getByRole("rowheader")).toHaveText("Total Contracts and Wages");
  expect(await wages.evaluate(el => el.previousElementSibling?.getAttribute("data-account-code"))).toBe("602-1300");
  expect(await wages.evaluate(el => el.nextElementSibling?.getAttribute("data-account-code"))).toBe("602-2000");
  await expect(wages.locator(".account-month-cell")).toHaveText(data.accounts["602-1000"].map((v: string) =>
    Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
  await table.getByRole("button", { name: "Collapse account 602-1000", exact: true }).click();
  await expect(table.locator('[data-account-code="602-1100"]')).toHaveCount(0);
  await expect(wages).toBeVisible();
  await table.getByRole("button", { name: "Expand account 602-1000", exact: true }).click();
  await expect(table.locator('[data-account-code="602-1100"]')).toBeVisible();
  await table.getByRole("button", { name: "Collapse account 602-0000", exact: true }).click();
  await expect(wages).toHaveCount(0);
  await expect(operations).toBeVisible();
  await expect(administrative).toHaveCount(0);
  await table.getByRole("button", { name: "Expand account 602-0000", exact: true }).click();
  await expect(wages).toBeVisible();
  const trading = table.locator('[data-subtotal-for="601-0000"]');
  await expect(trading.getByRole("rowheader")).toHaveText("Total Trading");
  expect(await trading.evaluate(el => el.previousElementSibling?.getAttribute("data-account-code"))).toBe("601-5000");
  expect(await trading.evaluate(el => el.nextElementSibling?.getAttribute("data-account-code"))).toBe("602-0000");
  await expect(trading.locator(".account-month-cell")).toHaveText(data.accounts["601-0000"].map((v: string) =>
    Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
  await table.getByRole("button", { name: "Collapse account 601-0000", exact: true }).click();
  await expect(table.locator('[data-account-code="601-1000"]')).toHaveCount(0);
  await expect(trading).toBeVisible();
  await table.getByRole("button", { name: "Expand account 601-0000", exact: true }).click();
  await expect(table.locator('[data-account-code="601-1000"]')).toBeVisible();
  await expect(table.locator('[data-subtotal-for="500-2000"]')).toHaveCount(0);
  await expect(machinery.locator(".account-month-cell")).toHaveText(data.accounts["602-2000"].map((v: string) =>
    Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
  await table.getByRole("button", { name: "Collapse account 602-2000", exact: true }).click();
  await expect(table.locator('[data-account-code="602-2100"]')).toHaveCount(0);
  await expect(machinery).toBeVisible();
  expect(await machinery.evaluate(el => el.previousElementSibling?.getAttribute("data-account-code"))).toBe("602-2000");
  await table.getByRole("button", { name: "Expand account 602-2000", exact: true }).click();
  await expect(table.locator('[data-account-code="602-2100"]')).toBeVisible();
  await expect(table.locator('[data-subtotal-for="603-1000"]')).toHaveCount(1);
  const costs = table.locator('tbody[aria-label="Cost of Goods Sold"]');
  const tax = table.locator('tbody[aria-label="Tax"]');
  await tax.getByRole("button", { name: "Collapse Tax", exact: true }).click();
  await expect(tax.locator("[data-account-code]")).toHaveCount(0);
  await expect(tax.getByRole("rowheader", { name: "TOTAL TAX", exact: true })).toBeVisible();
  await expect(tax.getByRole("rowheader", { name: "NET PROFIT AFTER TAX", exact: true })).toBeVisible();
  await tax.getByRole("button", { name: "Expand Tax", exact: true }).click();
  await tax.locator('[data-report-total="net-profit-after-tax"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/net-profit-after-tax.png" });
  const expenses = table.locator('tbody[aria-label="Expenses"]');
  await expenses.getByRole("button", { name: "Collapse Expenses", exact: true }).click();
  await expect(expenses.locator("[data-account-code]")).toHaveCount(0);
  await expect(expenses.getByRole("rowheader", { name: "TOTAL EXPENSE", exact: true })).toBeVisible();
  await expect(expenses.getByRole("rowheader", { name: "NET PROFIT BEFORE TAX", exact: true })).toBeVisible();
  await expenses.getByRole("button", { name: "Expand Expenses", exact: true }).click();
  await expenses.locator('[data-category-total="expenses"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/total-expense.png" });
  await costs.getByRole("button", { name: "Collapse Cost of Goods Sold", exact: true }).click();
  await expect(costs.locator("[data-account-code]")).toHaveCount(0);
  await expect(costs.getByRole("rowheader", { name: "TOTAL COST OF GOODS SOLD", exact: true })).toBeVisible();
  await expect(costs.getByRole("rowheader", { name: "GROSS PROFIT", exact: true })).toBeVisible();
  await costs.getByRole("button", { name: "Expand Cost of Goods Sold", exact: true }).click();
  await costs.locator('[data-report-total="gross-profit"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/gross-profit.png" });
  await machinery.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/shared-total-sales.png" });
  await page.locator("nav").getByRole("button", { name: "Chart of Accounts", exact: true }).click();
  await expect(page.locator("main")).toContainText("Shared with all existing and future companies");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  const warning = page.getByRole("alertdialog");
  await expect(warning).toContainText("ALL companies");
  await warning.getByRole("button", { name: "Continue to confirmation" }).click();
  await expect(warning.getByRole("button", { name: "Delete accounts for all companies" })).toBeDisabled();
  await warning.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(warning).toHaveCount(0);
  expect(definitions(await (await page.request.get(`/api/accounts?company=${companies[0].id}`)).json())).toEqual(definitions(baseline));
});
