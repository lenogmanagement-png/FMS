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

test("created companies appear immediately in the table and both report tablists", async ({ page }) => {
  await page.request.post("/api/auth/login", {
    data: { email: "director@lenog.demo", password: "LenogDemo2026!" },
  });
  const code = `T${Date.now().toString(36)}`.slice(0, 10).toUpperCase();
  const name = `Test Company ${code}`;
  let created: any;
  try {
    await page.goto("/");
    await page.locator("nav").getByRole("button", { name: "Companies", exact: true }).click();
    const existing = await (await page.request.get("/api/companies")).json();
    const directory = await (await page.request.get("/api/companies?includeDisabled=true")).json();
    await expect(page.locator("main tbody tr")).toHaveCount(directory.length);
    await page.getByRole("button", { name: "Create company", exact: true }).click();
    await page.locator('.modal input[name="name"]').fill(name);
    await page.locator('.modal input[name="short_name"]').fill(code);
    await page.locator('.modal input[name="code"]').fill(code);
    const saved = page.waitForResponse(r => r.url().includes("/api/companies?") && r.request().method() === "POST");
    await page.locator('.modal button[type="submit"]').click();
    const response = await saved;
    expect(response.status()).toBe(201);
    created = await response.json();
    await expect(page.locator(".modal")).toHaveCount(0);
    await expect(page.locator("main tbody")).toContainText(name);
    for (const report of ["Profit and Loss", "Balance Sheet"]) {
      await page.locator("nav").getByRole("button", { name: report, exact: true }).click();
      const tabs = page.getByRole("tablist", { name: `${report} companies` });
      await expect(tabs.getByRole("tab")).toHaveCount(existing.length + 1 + (report === "Profit and Loss" ? 1 : 0));
      const tab = tabs.getByRole("tab", { name: code, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      if (report === "Balance Sheet") await expect(page.getByRole("tabpanel")).toContainText(name);
      else await expect(page.getByRole("tabpanel").getByRole("heading", { name })).toHaveCount(0);
      await tab.press("Home");
      await expect(tabs.getByRole("tab").first()).toHaveAttribute("aria-selected", "true");
    }
    await page.reload();
    await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
    await expect(page.getByRole("tab", { name: code, exact: true })).toBeVisible();
  } finally {
    if (created) {
      const archived = await page.request.patch(`/api/companies/${created.id}`, {
        data: { ...created, active: false },
      });
      expect(archived.ok()).toBe(true);
    }
  }
});
