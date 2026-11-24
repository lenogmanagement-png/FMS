import { test, expect } from "@playwright/test";

test("Workspace Chart of Accounts opens existing accounts and creation form", async ({ page }) => {
  await page.request.post("/api/auth/login", {
    data: { email: "director@lenog.demo", password: "LenogDemo2026!" },
  });
  await page.goto("/");
  const workspace = page.locator(".nav-group").filter({
    has: page.locator(".nav-label", { hasText: "Workspace" }),
  });
  const entry = workspace.getByRole("button", { name: "Chart of Accounts", exact: true });
  await entry.click();
  await expect(entry).toHaveAttribute("aria-current", "page");
  await expect(page.locator("h1")).toHaveText("Chart of Accounts");
  await expect(page.getByRole("columnheader", { name: "GL Code" })).toBeVisible();
  await expect(page.locator("main tbody tr").first()).toBeVisible();
  await expect(page.locator(".section-tabs.standalone")).toHaveCount(0);
  await page.getByRole("button", { name: "Add account", exact: true }).click();
  await expect(page.locator(".modal")).toBeVisible();
  await expect(page.locator('.modal input[name="code"]')).toBeVisible();
  await expect(page.locator('.modal input[name="name"]')).toBeVisible();
  await page.locator(".modal-backdrop").click({ position: { x: 1, y: 1 } });
  await workspace.getByRole("button", { name: "Master Data", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Master Data Management");
  await expect(page.locator(".section-tabs.standalone")).toBeVisible();
  await entry.click();
  await expect(page.locator("h1")).toHaveText("Chart of Accounts");
  await expect(page.getByRole("columnheader", { name: "GL Code" })).toBeVisible();
});
