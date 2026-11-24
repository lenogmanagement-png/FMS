import { test, expect } from "@playwright/test";

test("shared categories expand and preselect account creation without changing working accounts", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  const categories = await (await page.request.get("/api/account-categories")).json();
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Chart of Accounts", exact: true }).click();
  const table = page.getByRole("table", { name: "Chart of accounts by category" });
  await expect(table.locator(".account-category-row")).toHaveCount(categories.length + 1);
  const group = table.locator('tbody[aria-label="Capital"]');
  await group.getByRole("button", { name: "Collapse Capital", exact: true }).click();
  await expect(group.locator("[data-account-code]")).toHaveCount(0);
  await group.getByRole("button", { name: "Expand Capital", exact: true }).focus();
  await page.keyboard.press("Enter");
  await group.getByRole("button", { name: "Add account under Capital", exact: true }).click();
  await expect(page.locator('.modal select[name="category_id"]')).toHaveValue("1");
  await expect(page.locator(".modal")).toContainText("changes apply to all companies");
  await page.locator(".modal").getByRole("button", { name: "Cancel", exact: true }).click();
});
