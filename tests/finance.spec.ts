import { test, expect } from "@playwright/test";

for (const name of ["Profit and Loss", "Balance Sheet", "Budget"]) {
test(`${name} is accessible from Finance and the sidebar`, async ({ page }) => {
  await page.request.post("/api/auth/login", {
    data: { email: "director@lenog.demo", password: "LenogDemo2026!" },
  });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Finance", exact: true }).click();
  await page.locator("main").getByRole("button", { name, exact: true }).click();
  await expect(page.locator("h1")).toHaveText(name);
  await expect(page.locator(".breadcrumb")).toContainText("Finance");
  await expect(page.getByRole("region", { name: `${name} workspace` })).toBeVisible();
  await expect(page.locator(".heading-actions")).toHaveCount(0);
  const submodule = page.locator("nav").getByRole("button", { name, exact: true });
  await expect(submodule).toHaveClass(/nav-subitem/);
  await expect(submodule).toHaveAttribute("aria-current", "page");
  if (name === "Budget") {
    const labels = await page.locator("nav button").allTextContents();
    expect(labels.indexOf("Budget")).toBe(labels.indexOf("Balance Sheet") + 1);
    await expect(page.getByRole("tablist", { name: "Budget companies" })).toBeVisible();
    await expect(page.getByRole("tabpanel")).toContainText("Budget reporting is not configured yet");
    await page.screenshot({ path: "test-results/finance-budget.png" });
  }
  await page.getByRole("button", { name: "Back to Finance", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Finance");
  await submodule.click();
  await expect(page.locator("h1")).toHaveText(name);
});
}

test("Finance opens Consolidated Financials without changing existing modules", async ({ page }) => {
  await page.request.post("/api/auth/login", {
    data: { email: "director@lenog.demo", password: "LenogDemo2026!" },
  });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Finance", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Finance");
  await expect(page.getByText("Finance sub-modules")).toBeVisible();
  await expect(page.locator(".heading-actions")).toHaveCount(0);
  await expect(page.locator("nav").getByRole("button", { name: "Finance", exact: true })).toHaveClass(/active/);
  await page.locator("main").getByRole("button", { name: "Consolidated Financials", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Consolidated Financials");
  await expect(page.getByText("No reports configured yet")).toBeVisible();
  await expect(page.locator(".heading-actions")).toHaveCount(0);
  const submodule = page.locator("nav").getByRole("button", { name: "Consolidated Financials", exact: true });
  await expect(submodule).toHaveClass(/nav-subitem/);
  await expect(submodule).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Back to Finance", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Finance");
  await submodule.click();
  await expect(page.locator("h1")).toHaveText("Consolidated Financials");
  await page.locator("nav").getByRole("button", { name: "General Ledger", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("General Ledger");
  await page.locator("nav").getByRole("button", { name: "Executive Dashboard", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Executive Dashboard");
});
