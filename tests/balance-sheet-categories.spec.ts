import { test, expect } from "@playwright/test";

test("Balance Sheet displays seven ordered categories and each company's accounts", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  const code = `B${Date.now().toString(36)}`.slice(0, 10).toUpperCase();
  const company = await (await page.request.post("/api/companies", {
    data: { code, short_name: code, name: `Balance Sheet Test ${code}` },
  })).json();
  const names = ["Current Asset", "Non-Current Asset", "Other Asset", "Current Liability", "Non-Current Liability", "Capital", "Retained Earnings"];
  try {
    const categories = await (await page.request.get("/api/account-categories")).json();
    for (const [index, name] of names.entries()) {
      const response = await page.request.post(`/api/accounts?company=${company.id}`, {
        data: { code: `9700${index}`, name: `${code} ${name} account`, type: index < 3 ? "asset" : index < 5 ? "liability" : "equity",
          category_id: categories.find((c: any) => c.name === (name === "Other Asset" ? "Other Assets" : name)).id },
      });
      expect(response.ok()).toBe(true);
    }
    await page.goto("/");
    await page.locator("nav").getByRole("button", { name: "Balance Sheet", exact: true }).click();
    await page.getByRole("tab", { name: code, exact: true }).click();
    const table = page.getByRole("table", { name: "Balance Sheet account categories" });
    await expect(table.locator(".account-category-row th")).toHaveText(names.map(name => `${name} (1)`));
    for (const name of names) await expect(table).toContainText(`${code} ${name} account`);
    await table.getByRole("button", { name: "Collapse Non-Current Liability", exact: true }).click();
    await expect(table).not.toContainText(`${code} Non-Current Liability account`);
    await table.getByRole("button", { name: "Expand Non-Current Liability", exact: true }).click();
    await expect(table).toContainText(`${code} Non-Current Liability account`);
    await page.screenshot({ path: "test-results/balance-sheet-categories.png" });
    await page.getByRole("tablist", { name: "Balance Sheet companies" }).getByRole("tab").first().click();
    await expect(table).not.toContainText(`${code} Current Asset account`);
    await expect(table.locator(".account-category-row")).toHaveCount(7);
    await page.getByRole("tab", { name: code, exact: true }).click();
    await page.locator("nav").getByRole("button", { name: "Chart of Accounts", exact: true }).click();
    const group = page.locator('tbody[aria-label="Non-Current Liability"]');
    await group.getByRole("button", { name: "Edit account", exact: true }).click();
    await expect(page.locator('.modal select[name="category_id"]')).toHaveValue("13");
    await page.locator('.modal input[name="name"]').fill(`${code} Updated liability`);
    await page.locator('.modal button[type="submit"]').click();
    await expect(page.locator(".modal")).toHaveCount(0);
    await page.locator("nav").getByRole("button", { name: "Balance Sheet", exact: true }).click();
    await expect(table).toContainText(`${code} Updated liability`);
    await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
    await expect(page.getByRole("table", { name: "Profit and Loss account categories" })).not.toContainText(`${code} Updated liability`);
  } finally {
    expect((await page.request.patch(`/api/companies/${company.id}`, { data: { ...company, active: false } })).ok()).toBe(true);
  }
});
