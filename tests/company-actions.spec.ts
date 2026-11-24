import { test, expect } from "@playwright/test";

test("Companies has rightmost Edit and Disable/Enable actions with persistent status", async ({ page, request }) => {
  const calendarYear = new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Asia/Kuala_Lumpur" }).format(new Date());
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  const code = `E${Date.now().toString(36)}`.slice(0, 10).toUpperCase();
  let company = await (await page.request.post("/api/companies", {
    data: { code, name: `Company Actions ${code}`, short_name: code },
  })).json();
  try {
    await page.goto("/");
    await page.locator("nav").getByRole("button", { name: "Companies", exact: true }).click();
    await expect(page.locator("main thead th").last()).toHaveText("Actions");
    const row = page.locator("main tbody tr").filter({ has: page.getByRole("cell", { name: code, exact: true }).first() });
    await expect(row.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
    page.once("dialog", dialog => dialog.dismiss());
    await row.getByRole("button", { name: "Disable", exact: true }).click();
    await expect(row.getByRole("cell", { name: "Enabled", exact: true })).toBeVisible();
    page.once("dialog", dialog => dialog.accept());
    await row.getByRole("button", { name: "Disable", exact: true }).click();
    await expect(row.getByRole("cell", { name: "Disabled", exact: true })).toBeVisible();
    await expect(row.getByRole("button", { name: "Enable", exact: true })).toBeVisible();
    expect((await (await page.request.get("/api/companies")).json()).some((c: any) => c.id === company.id)).toBe(false);
    expect((await page.request.get(`/api/accounts?company=${company.id}`)).status()).toBe(403);
    await page.reload();
    await page.locator("nav").getByRole("button", { name: "Companies", exact: true }).click();
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    await page.locator('.modal input[name="name"]').fill(`Edited Company ${code}`);
    await page.locator('.modal button[type="submit"]').click();
    await expect(page.locator(".modal")).toHaveCount(0);
    await expect(row).toContainText(`Edited Company ${code}`);
    await row.getByRole("button", { name: "Fiscal Year", exact: true }).click();
    const fiscal = page.getByRole("dialog", { name: "Fiscal Year", exact: true });
    await expect(fiscal).toContainText(`Edited Company ${code}`);
    await expect(fiscal.getByLabel("Financial year-end month")).toHaveValue("12");
    await expect(fiscal.getByLabel("Financial year-end day")).toHaveValue("31");
    await fiscal.getByLabel("Financial year-end month").selectOption("6");
    await expect(fiscal.getByLabel("Financial year-end day")).toHaveValue("30");
    await fiscal.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(row.getByRole("cell", { name: `Dec ${calendarYear}`, exact: true })).toBeVisible();
    await row.getByRole("button", { name: "Fiscal Year", exact: true }).click();
    await fiscal.getByLabel("Financial year-end month").selectOption("6");
    await page.screenshot({ path: "test-results/company-fiscal-year.png" });
    await fiscal.getByRole("button", { name: "Save", exact: true }).click();
    await expect(fiscal).toHaveCount(0);
    await expect(row.getByRole("cell", { name: `Jun ${calendarYear}`, exact: true })).toBeVisible();
    await page.reload();
    await page.locator("nav").getByRole("button", { name: "Companies", exact: true }).click();
    await row.getByRole("button", { name: "Fiscal Year", exact: true }).click();
    await expect(fiscal.getByLabel("Financial year-end month")).toHaveValue("6");
    await expect(fiscal.getByLabel("Financial year-end day")).toHaveValue("30");
    await fiscal.getByRole("button", { name: "Cancel", exact: true }).click();
    expect((await page.request.patch(`/api/companies/${company.id}/fiscal-year`, { data: { year_end: "31/04" } })).status()).toBe(400);
    await row.getByRole("button", { name: "Enable", exact: true }).click();
    await expect(row.getByRole("button", { name: "Disable", exact: true })).toBeVisible();
    await expect(row.getByRole("cell", { name: "Enabled", exact: true })).toBeVisible();
    const enabled = await (await page.request.get("/api/companies")).json();
    company = enabled.find((c: any) => c.id === company.id);
    expect(company.active).toBe(true);
    await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
    await expect(page.getByRole("tab", { name: code, exact: true })).toBeVisible();
    await request.post("/api/auth/login", { data: { email: "finance@lenog.demo", password: "LenogDemo2026!" } });
    expect((await request.patch(`/api/companies/${company.id}/status`, { data: { active: false } })).status()).toBe(403);
    expect((await request.patch(`/api/companies/${company.id}/fiscal-year`, { data: { year_end: "31/03" } })).status()).toBe(403);
    expect((await page.request.patch("/api/companies/999999999/fiscal-year", { data: { year_end: "31/03" } })).status()).toBe(403);
    expect((await page.request.patch("/api/companies/999999999/status", { data: { active: true } })).status()).toBe(403);
    await page.locator("nav").getByRole("button", { name: "Companies", exact: true }).click();
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/company-actions.png" });
  } finally {
    expect((await page.request.patch(`/api/companies/${company.id}/status`, { data: { active: false } })).ok()).toBe(true);
  }
});
