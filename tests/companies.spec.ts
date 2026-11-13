import { test, expect } from "@playwright/test";

test("Companies opens under Workspace without changing existing modules", async ({ page }) => {
  await page.request.post("/api/auth/login", {
    data: { email: "director@lenog.demo", password: "LenogDemo2026!" },
  });
  await page.goto("/");
  const workspace = page.locator(".nav-group").filter({
    has: page.locator(".nav-label", { hasText: "Workspace" }),
  });
  const companies = workspace.getByRole("button", { name: "Companies", exact: true });
  await companies.click();
  await expect(page.locator("h1")).toHaveText("Companies");
  await expect(page.getByRole("region", { name: "Companies workspace" })).toBeVisible();
  await expect(companies).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".breadcrumb")).toContainText("Companies");
  await expect(page.locator(".heading-actions")).toHaveCount(0);
  await workspace.getByRole("button", { name: "Master Data", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Master Data Management");
  await workspace.getByRole("button", { name: "System Administration", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("System Administration");
});
