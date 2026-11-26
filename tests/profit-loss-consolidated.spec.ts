import { test, expect } from "@playwright/test";

// Read-only: compares the consolidated report with the sum of each company's report.
test("Profit and Loss Consolidated tab sums every company and sits first in the tab list", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  const companies = await (await page.request.get("/api/companies")).json();
  expect(companies.length).toBeGreaterThan(1);
  const all = await (await page.request.get("/api/profit-loss/monthly?company=all&year=2026")).json();
  const each = await Promise.all(companies.map(async (c: any) =>
    (await page.request.get(`/api/profit-loss/monthly?company=${c.id}&year=2026`)).json()));
  for (const key of ["salesTotals", "grossProfitTotals", "netProfitAfterTaxTotals"])
    all[key].forEach((v: string, i: number) =>
      expect(Number(v)).toBeCloseTo(each.reduce((t: number, r: any) => t + Number(r[key][i]), 0), 2));
  const custom = await page.request.get("/api/profit-loss/monthly?company=all&from=2025-11&to=2026-02");
  expect((await custom.json()).monthLabels).toHaveLength(4);

  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
  const tabs = page.getByRole("tablist", { name: "Profit and Loss companies" }).getByRole("tab");
  await expect(tabs.first()).toHaveText("Consolidated");
  await tabs.first().click();
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  const table = page.getByRole("table", { name: "Profit and Loss account categories" });
  await expect(table.locator("tr", { hasText: "TOTAL SALES" }).first()).toBeVisible();
  await page.screenshot({ path: "/tmp/consol.png" });
});
