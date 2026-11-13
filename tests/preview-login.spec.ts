import { test, expect } from "@playwright/test";
import config from "../playwright.config";

test.use({
  launchOptions: {
    ...config.use?.launchOptions,
    args: ["--no-sandbox", "--disable-features=LocalNetworkAccessChecks"],
  },
});

for (const port of ["", ":5000"]) {
test(`embedded public preview ${port || "default"} connects and signs in`, async ({ page }) => {
  test.skip(!process.env.REPLIT_DEV_DOMAIN, "Requires the development preview");
  const errors: string[] = [];
  const messages: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => messages.push(message.text()));
  // Serve a local test wrapper on the preview's allowed parent origin.
  // This route is intercepted, so no page is created on Replit.
  await page.route("https://replit.com/local-preview-test", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<iframe src="https://${process.env.REPLIT_DEV_DOMAIN}${port}" width="1200" height="900"></iframe>`,
    }),
  );
  await page.goto("https://replit.com/local-preview-test");
  const preview = page.frameLocator("iframe");
  await preview.getByRole("button", { name: "Sign in to your workspace" }).click();
  await expect(preview.locator("h1")).toHaveText("Executive Dashboard");
  await expect.poll(() => messages.includes("[vite] connected.")).toBe(true);
  expect(errors).toEqual([]);
});
}
