import { test, expect } from "@playwright/test";

test("Finance opens an empty module without changing existing modules", async ({ page }) => {
  await page.request.post("/api/auth/login", {
    data: { email: "director@lenog.demo", password: "LenogDemo2026!" },
  });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Finance", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Finance");
  await expect(page.getByText("No sub-modules yet")).toBeVisible();
  await expect(page.locator(".heading-actions")).toHaveCount(0);
  await expect(page.locator("nav").getByRole("button", { name: "Finance", exact: true })).toHaveClass(/active/);
  await page.locator("nav").getByRole("button", { name: "General Ledger", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("General Ledger");
  await page.locator("nav").getByRole("button", { name: "Executive Dashboard", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Executive Dashboard");
});
