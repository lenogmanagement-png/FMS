import { test, expect } from "@playwright/test";

const names = [
  "Capital", "Retained Earnings", "Non-Current Asset", "Other Assets",
  "Current Asset", "Current Liability", "Sales", "Sales Adjustment",
  "Cost of Goods Sold", "Other Income", "Expenses", "Tax", "Non-Current Liability",
];

test("category heading rows create accounts beneath the selected category", async ({ page }) => {
  await page.request.post("/api/auth/login", {
    data: { email: "director@lenog.demo", password: "LenogDemo2026!" },
  });
  const code = `G${Date.now().toString(36)}`.slice(0, 10).toUpperCase();
  const response = await page.request.post("/api/companies", {
    data: { code, name: `Grouped Accounts Test ${code}`, short_name: code },
  });
  expect(response.status()).toBe(201);
  const company = await response.json();
  try {
    await page.goto("/");
    await page.locator(".company-selector").click();
    await page.locator(".company-dropdown").getByRole("button", { name: new RegExp(code) }).click();
    await page.locator("nav").getByRole("button", { name: "Chart of Accounts", exact: true }).click();
    const table = page.getByRole("table", { name: "Chart of accounts by category" });
    await expect(table.getByRole("columnheader", { name: "Category", exact: true })).toHaveCount(0);
    await expect(table.locator(".account-category-row th")).toHaveText([...names, "Uncategorized"].map(name => new RegExp(`^${name} \\(\\d+\\)$`)));
    for (const name of names) await expect(table.getByRole("button", { name: `Add account under ${name}`, exact: true })).toBeVisible();
    await table.getByRole("button", { name: "Add account under Capital", exact: true }).click();
    await expect(page.locator('.modal select[name="category_id"]')).toHaveValue("1");
    await page.locator('.modal input[name="code"]').fill("99001");
    await page.locator('.modal input[name="name"]').fill("New Capital Account");
    await page.locator('.modal select[name="type"]').selectOption("equity");
    await page.locator('.modal button[type="submit"]').click();
    await expect(page.locator(".modal")).toHaveCount(0);
    const capital = table.locator('tbody[aria-label="Capital"]');
    await expect(capital).toContainText("New Capital Account");
    await capital.getByRole("button", { name: "Collapse Capital", exact: true }).click();
    await expect(capital.getByRole("button", { name: "Expand Capital", exact: true })).toHaveAttribute("aria-expanded", "false");
    await expect(capital).not.toContainText("New Capital Account");
    await expect(capital.getByRole("button", { name: "Add account under Capital", exact: true })).toBeVisible();
    const retained = table.locator('tbody[aria-label="Retained Earnings"]');
    await expect(retained.getByRole("button", { name: "Collapse Retained Earnings", exact: true })).toHaveAttribute("aria-expanded", "true");
    await capital.getByRole("button", { name: "Expand Capital", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(capital).toContainText("New Capital Account");
    await page.keyboard.press("Space");
    await expect(capital).not.toContainText("New Capital Account");
    await capital.getByRole("button", { name: "Add account under Capital", exact: true }).click();
    await expect(page.locator('.modal select[name="category_id"]')).toHaveValue("1");
    await page.locator(".modal").getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(capital).toContainText("New Capital Account");
    const tax = table.locator('tbody[aria-label="Tax"]');
    await tax.getByRole("button", { name: "Collapse Tax", exact: true }).click();
    await expect(tax.locator(".account-category-empty")).toHaveCount(0);
    await tax.getByRole("button", { name: "Expand Tax", exact: true }).click();
    await expect(tax.locator(".account-category-empty")).toBeVisible();
    const accounts = await (await page.request.get(`/api/accounts?company=${company.id}`)).json();
    expect(accounts.find((a: any) => a.code === "99001").category_id).toBe(1);
    await capital.getByRole("button", { name: "Edit account", exact: true }).click();
    await page.locator('.modal select[name="category_id"]').selectOption("2");
    await page.locator('.modal button[type="submit"]').click();
    await expect(capital).not.toContainText("New Capital Account");
    await expect(table.locator('tbody[aria-label="Retained Earnings"]')).toContainText("New Capital Account");
    await page.getByLabel("Filter by category").selectOption("2");
    await expect(table.locator(".account-category-row")).toHaveCount(1);
    await page.reload();
    await page.locator(".company-selector").click();
    await page.locator(".company-dropdown").getByRole("button", { name: new RegExp(code) }).click();
    await page.locator("nav").getByRole("button", { name: "Chart of Accounts", exact: true }).click();
    await expect(table.locator('tbody[aria-label="Retained Earnings"]')).toContainText("New Capital Account");
  } finally {
    const result = await page.request.patch(`/api/companies/${company.id}`, { data: { ...company, active: false } });
    expect(result.ok()).toBe(true);
  }
});
