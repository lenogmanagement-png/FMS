import { test, expect } from "@playwright/test";

test("missing session cookie gives an explanation instead of a silent loop", async ({ page }) => {
  await page.goto("/api/auth/confirm");
  await expect(page.getByRole("alert")).toContainText("Your browser blocked the login session");
  await expect(page.getByRole("link", { name: "Open app in a new tab" })).toBeVisible();
});

test("cross-origin sign-in is rejected", async ({ request }) => {
  const response = await request.post("/api/auth/demo", {
    headers: { Origin: "https://untrusted.example" },
  });
  expect(response.status()).toBe(403);
});

test("empty credentials display an explanation instead of silently blocking", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[name="email"]').fill("");
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a valid email address and password.");
});

test("explicit demo entry works with empty credentials and blocked browser storage", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.removeItem = () => { throw new Error("Storage is blocked"); };
  });
  await page.goto("/");
  await page.locator('input[name="email"]').fill("");
  await page.locator('input[name="password"]').fill("");
  await page.getByRole("button", { name: "Open demo workspace" }).click();
  await expect(page.locator("h1")).toHaveText("Executive Dashboard");
});

test("manual sign-in opens the management dashboard", async ({ page }) => {
  await page.goto("/");
  const submit = page.getByRole("button", { name: "Sign in to your workspace" });
  await expect(submit).toBeEnabled();
  const submission = page.waitForRequest((request) =>
    request.url().endsWith("/api/auth/login") && request.method() === "POST");
  await submit.click();
  expect((await submission).isNavigationRequest()).toBe(true);
  await expect(page.locator("h1")).toHaveText("Executive Dashboard");
  await expect(page.getByRole("button", { name: "System Administration", exact: true })).toBeVisible();
});

test("incorrect credentials show an error and permit retry", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[name="password"]').fill("incorrect-password");
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  await expect(page.getByRole("alert")).toHaveText("Email or password is incorrect");
  await expect(page.getByRole("button", { name: "Sign in to your workspace" })).toBeEnabled();
});

test("stalled sign-in times out and permits retry", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(AbortSignal, "timeout", { value: undefined });
  });
  await page.route("**/api/auth/demo", async () => {
    // Deliberately leave the request pending to simulate a stalled connection.
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Open demo workspace" }).click();
  await expect(page.getByRole("button", { name: "Connecting…" })).toBeDisabled();
  await expect(page.getByRole("alert")).toHaveText(
    "Sign-in timed out. Please try again.",
    { timeout: 20000 },
  );
  await expect(page.getByRole("button", { name: "Sign in to your workspace" })).toBeEnabled();
});

test("sign-in works without the newer browser timeout API", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(AbortSignal, "timeout", { value: undefined });
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  await expect(page.locator("h1")).toHaveText("Executive Dashboard");
  expect(errors).toEqual([]);
});
