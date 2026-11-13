import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.request.post("/api/auth/login", {
    data: { email: "director@lenog.demo", password: "LenogDemo2026!" },
  });
});
test("switches company and loads each financial workspace without runtime errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("Executive Dashboard");
  await expect(page.locator(".stat-value").first()).not.toHaveText("RM 0.00");
  const first = await page.locator(".stat-value").first().textContent();
  await page.locator(".company-selector").click();
  await page
    .locator(".company-dropdown")
    .getByRole("button", { name: /LPS LENOG Plant Services/ })
    .click();
  await expect(page.locator(".company-selector")).toContainText(
    "LENOG Plant Services",
  );
  await expect(page.locator(".stat-value").first()).not.toHaveText(first!);
  const pages = [
    "General Ledger",
    "Accounts Payable",
    "Accounts Receivable",
    "Banking & Reconciliation",
    "Expenses & OPEX",
    "Budgeting & Forecasting",
    "Project Financials",
    "Procurement & Commitments",
    "Fixed Assets",
    "Cash Flow & Treasury",
    "Taxation & Compliance",
    "Intercompany Transactions",
    "Financial Reports",
    "Reconciliation Centre",
    "Approval Management",
    "Master Data",
    "System Administration",
  ];
  for (const name of pages) {
    await page
      .locator("nav")
      .getByRole("button", { name, exact: true })
      .click();
    await expect(page.locator("h1")).toBeVisible();
    await expect(
      page.locator(".panel,.integration-card,.project-grid").first(),
    ).toBeVisible();
  }
  expect(errors).toEqual([]);
});
test("creates, approves, posts and partially collects a customer invoice", async ({
  page,
}) => {
  await page.request.post("/api/auth/login", {
    data: { email: "finance@lenog.demo", password: "LenogDemo2026!" },
  });
  const ref = "UI-" + Date.now();
  await page.goto("/");
  await page
    .locator("nav")
    .getByRole("button", { name: "Accounts Receivable", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  const modal = page.locator(".modal");
  await modal.locator('input[name="reference"]').fill(ref);
  await modal
    .locator('input[name="description"]')
    .fill("Fictional browser test invoice");
  await modal.locator('input[name="amount"]').fill("1000.01");
  await modal.locator('select[name="party_id"]').selectOption({ index: 1 });
  await modal.locator('input[name="tax_confirmed"]').check();
  await modal.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".toast")).toContainText("saved");
  await page.locator(".search-box input").fill(ref);
  await page.getByRole("button", { name: new RegExp(ref) }).click();
  await page
    .getByRole("button", { name: "Submit for approval", exact: true })
    .click();
  await page.request.post("/api/auth/login", {
    data: { email: "director@lenog.demo", password: "LenogDemo2026!" },
  });
  await page.reload();
  await page
    .locator("nav")
    .getByRole("button", { name: "Approval Management", exact: false })
    .click();
  await page.getByRole("button", { name: new RegExp(ref) }).click();
  await page
    .locator(".document-modal")
    .getByRole("button", { name: "Approve", exact: true })
    .click();
  await page.getByRole("button", { name: new RegExp(ref) }).click();
  await page.getByRole("button", { name: "Post to general ledger" }).click();
  await page
    .locator("nav")
    .getByRole("button", { name: "Accounts Receivable", exact: true })
    .click();
  await page.locator(".search-box input").fill(ref);
  await page.getByRole("button", { name: new RegExp(ref) }).click();
  await page
    .getByRole("button", { name: "Record receipt", exact: true })
    .click();
  await page.locator('input[name="amount"]').fill("400.00");
  await page
    .locator(".modal-actions")
    .getByRole("button", { name: "Save changes" })
    .click();
  await expect(page.locator(".toast")).toContainText("Payment recorded");
  const docs = await (
    await page.request.get("/api/documents?company=1&kind=sales")
  ).json();
  expect(docs.find((d: any) => d.reference === ref).balance).toBe("600.01");
});
test("exports a financial statement as PDF and Excel", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Export report", exact: true })
    .click();
  await page
    .locator('select[name="report"]')
    .selectOption({ label: "Balance Sheet" });
  await page.locator('select[name="format"]').selectOption("pdf");
  const popupPromise = page.waitForEvent("popup");
  await page
    .getByRole("button", { name: "Download report", exact: true })
    .click();
  const popup = await popupPromise;
  if (!popup.isClosed()) await popup.close();
  const pdf = await page.request.get(
    "/api/export?company=1&format=pdf&report=Balance%20Sheet",
  );
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
  const xlsx = await page.request.get(
    "/api/export?company=1&format=xlsx&report=Trial%20Balance",
  );
  expect((await xlsx.body()).subarray(0, 2).toString()).toBe("PK");
});
test("supports a tablet and mobile dashboard", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/");
  await expect(page.locator(".stat-value").first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".mobile-menu")).toBeVisible();
  await page.locator(".mobile-menu").click();
  await expect(page.locator(".sidebar")).toHaveClass(/show/);
  await page
    .locator("nav")
    .getByRole("button", { name: "Accounts Receivable", exact: true })
    .click();
  await expect(page.locator("h1")).toHaveText("Accounts Receivable");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("previews, imports and safely rolls back master records in the UI", async ({
  page,
}) => {
  await page.request.post("/api/auth/login", {
    data: { email: "finance@lenog.demo", password: "LenogDemo2026!" },
  });
  const tag = Date.now();
  await page.goto("/");
  await page
    .locator("nav")
    .getByRole("button", { name: "Master Data", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Import records", exact: true })
    .click();
  await page
    .locator('.modal input[type="file"]')
    .setInputFiles({
      name: `ui-import-${tag}.csv`,
      mimeType: "text/csv",
      buffer: Buffer.from(
        `code,name,email\nBROWSER-${tag},Fictional browser import,import@example.com`,
      ),
    });
  await page
    .getByRole("button", { name: "Preview import", exact: true })
    .click();
  await expect(page.locator(".modal")).toContainText(
    "Fictional browser import",
  );
  await page
    .getByRole("button", { name: "Confirm import", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("1 transactions imported");
  const historyRow = page
    .locator("tr")
    .filter({ hasText: `ui-import-${tag}.csv` });
  await historyRow.getByRole("button", { name: "Roll back import" }).click();
  await expect(page.locator(".toast")).toContainText("rolled back");
  const records = await (
    await page.request.get("/api/counterparties?company=1")
  ).json();
  expect(records.some((r: any) => r.code === `BROWSER-${tag}`)).toBe(false);
});
