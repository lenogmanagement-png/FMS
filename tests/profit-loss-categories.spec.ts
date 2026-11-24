import { test, expect } from "@playwright/test";

test("Profit and Loss shows the six ordered categories and company-scoped accounts", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  const code = `P${Date.now().toString(36)}`.slice(0, 10).toUpperCase();
  const company = await (await page.request.post("/api/companies", {
    data: { code, short_name: code, name: `PL Categories ${code}` },
  })).json();
  const names = ["Sales", "Sales Adjustment", "Cost of Goods Sold", "Other Income", "Expenses", "Tax"];
  try {
    const categories = await (await page.request.get("/api/account-categories")).json();
    for (const [index, name] of [...names, "Capital"].entries()) {
      const response = await page.request.post(`/api/accounts?company=${company.id}`, {
        data: { code: `9800${index}`, name: `${code} ${name} account`, type: index < 2 || index === 3 ? "revenue" : index === 2 ? "cost" : index === 6 ? "equity" : "expense",
          category_id: categories.find((c: any) => c.name === name).id },
      });
      expect(response.ok()).toBe(true);
    }
    await page.goto("/");
    await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
    await page.getByRole("tab", { name: code, exact: true }).click();
    const table = page.getByRole("table", { name: "Profit and Loss account categories" });
    await expect(table.locator(".account-category-row th")).toHaveText(names.map(name => `${name} (1)`));
    for (const name of names) await expect(table).toContainText(`${code} ${name} account`);
    await expect(table).not.toContainText(`${code} Capital account`);
    await expect(table.getByRole("columnheader", { name: "Actions" })).toHaveCount(0);
    await table.getByRole("button", { name: "Collapse Sales", exact: true }).click();
    await expect(table).not.toContainText(`${code} Sales account`);
    await table.getByRole("button", { name: "Expand Sales", exact: true }).click();
    await expect(table).toContainText(`${code} Sales account`);
    await page.screenshot({ path: "test-results/profit-loss-categories.png" });
    const tabs = page.getByRole("tablist", { name: "Profit and Loss companies" });
    await tabs.getByRole("tab").first().click();
    await expect(table).not.toContainText(`${code} Sales account`);
    await page.getByRole("tab", { name: code, exact: true }).click();
    await expect(table).toContainText(`${code} Sales account`);
    await page.locator("nav").getByRole("button", { name: "Balance Sheet", exact: true }).click();
    await expect(page.getByRole("table", { name: "Balance Sheet account categories" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Profit and Loss account categories" })).toHaveCount(0);
  } finally {
    expect((await page.request.patch(`/api/companies/${company.id}`, { data: { ...company, active: false } })).ok()).toBe(true);
  }
});
