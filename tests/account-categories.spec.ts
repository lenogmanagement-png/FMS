import { test, expect } from "@playwright/test";

const names = [
  "Capital", "Retained Earnings", "Non-Current Asset", "Other Assets",
  "Current Asset", "Current Liability", "Sales", "Sales Adjustment",
  "Cost of Goods Sold", "Other Income", "Expenses", "Tax",
];

test("categories are separate labels and can be assigned and filtered", async ({ page }) => {
  await page.request.post("/api/auth/login", {
    data: { email: "director@lenog.demo", password: "LenogDemo2026!" },
  });
  const companies = await (await page.request.get("/api/companies")).json();
  const company = companies[0];
  const before = await (await page.request.get(`/api/accounts?company=${company.id}`)).json();
  const categories = await (await page.request.get("/api/account-categories")).json();
  expect(categories.map((c: any) => c.name)).toEqual(names);
  const account = before[0];
  try {
    await page.goto("/");
    await page.locator("nav").getByRole("button", { name: "Chart of Accounts", exact: true }).click();
    const catalog = page.getByRole("region", { name: "Account categories" });
    await expect(catalog.locator("tbody tr")).toHaveCount(12);
    for (const name of names) await expect(catalog.getByRole("cell", { name, exact: true })).toBeVisible();
    const row = page.locator("main tbody tr").filter({ has: page.getByRole("cell", { name: account.code, exact: true }) });
    await row.getByRole("button", { name: "Edit account", exact: true }).click({ timeout: 5000 });
    await expect(page.locator('select[name="category_id"] option')).toHaveCount(13);
    await page.locator('select[name="category_id"]').selectOption("1");
    await page.locator('.modal button[type="submit"]').click();
    await expect(page.locator(".modal")).toHaveCount(0);
    const category = row.getByRole("combobox", { name: `Category for account ${account.code}`, exact: true });
    await expect(category).toHaveValue("1");
    await expect(category.locator("option")).toHaveText(["Uncategorized", ...names]);
    await category.selectOption("2");
    await expect(category).toHaveValue("2");
    await expect(category).toBeEnabled();
    await page.getByLabel("Filter by category").selectOption("2");
    await expect(row).toBeVisible();
    const after = await (await page.request.get(`/api/accounts?company=${company.id}`)).json();
    expect(after.length).toBe(before.length);
    const updated = after.find((a: any) => a.id === account.id);
    expect(updated.category_id).toBe(2);
    expect(updated.type).toBe(account.type);
    expect(updated.name).toBe(account.name);
    expect(updated.parent_code).toBe(account.parent_code);
    expect(updated.active).toBe(account.active);
    const invalid = await page.request.patch(`/api/accounts/${account.id}/category?company=${company.id}`, {
      data: { category_id: 99 },
    });
    expect(invalid.ok()).toBe(false);
    const rejected = await page.request.patch(`/api/accounts/${account.id}?company=${company.id}`, {
      data: { name: account.name, parent_code: account.parent_code, active: account.active, category_id: 99 },
    });
    expect(rejected.ok()).toBe(false);
    await page.reload();
    await page.locator("nav").getByRole("button", { name: "Chart of Accounts", exact: true }).click();
    await expect(page.getByRole("combobox", { name: `Category for account ${account.code}`, exact: true })).toHaveValue("2");
    await page.route("**/api/accounts/*/category?*", route => route.fulfill({
      status: 500, contentType: "application/json", body: JSON.stringify({ error: "Category save failed" }),
    }));
    await page.getByRole("combobox", { name: `Category for account ${account.code}`, exact: true }).selectOption("3");
    await expect(page.getByRole("alert")).toContainText("Category save failed");
    await expect(page.getByRole("combobox", { name: `Category for account ${account.code}`, exact: true })).toHaveValue("2");
    await page.unroute("**/api/accounts/*/category?*");
    await page.getByRole("combobox", { name: `Category for account ${account.code}`, exact: true }).selectOption("");
    await expect(page.getByRole("combobox", { name: `Category for account ${account.code}`, exact: true })).toHaveValue("");
  } finally {
    await page.request.patch(`/api/accounts/${account.id}?company=${company.id}`, {
      data: { name: account.name, parent_code: account.parent_code, active: account.active, category_id: account.category_id },
    });
  }
});
