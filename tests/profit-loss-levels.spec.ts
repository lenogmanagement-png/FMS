import { test, expect } from "@playwright/test";

test("Profit and Loss breakdown level collapses categories, parents and deeper sub-accounts", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
  const table = page.getByRole("table", { name: "Profit and Loss account categories" });
  const level = page.getByLabel("Breakdown level", { exact: true });
  const depthRows = (d: number) => table.locator(`tr[data-depth="${d}"]`);
  await expect(depthRows(1).first()).toBeVisible();
  const options = await level.locator("option").allTextContents();
  expect(options[1]).toBe("Level 1 · Account categories");
  expect(options[2]).toBe("Level 2 · Parent accounts");

  await level.selectOption("1");
  await expect(table.locator("tr[data-depth]")).toHaveCount(0);
  await expect(table.getByRole("button", { name: "Expand Sales", exact: true })).toBeVisible();
  await expect(table.locator("tr", { hasText: "TOTAL SALES" }).first()).toBeVisible();

  await level.selectOption("2");
  await expect(depthRows(0).first()).toBeVisible();
  await expect(depthRows(1)).toHaveCount(0);
  await page.screenshot({ path: "/tmp/level2.png" });

  await level.selectOption("3");
  await expect(depthRows(1).first()).toBeVisible();
  await expect(depthRows(2)).toHaveCount(0);

  await level.selectOption(String(options.length - 1));
  const deepest = options.length - 1 - 2;
  await expect(depthRows(deepest).first()).toBeVisible();
});
