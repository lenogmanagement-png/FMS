import { chromium } from "@playwright/test";
const browser = await chromium.launch({
  headless: true,
  executablePath:
    "/nix/store/d7y5039fgn5432kgkn0cv09hda4a7nxz-playwright-chromium-cjk-1.55.0-1187/chrome-linux/chrome",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  viewport: { width: 1440, height: 1100 },
  deviceScaleFactor: 1,
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://localhost:5000");
await page.waitForSelector(".stat-value");
await page.waitForTimeout(1800);
await page.screenshot({ path: "artifacts/dashboard.png", fullPage: true });
console.log({
  title: await page.title(),
  errors,
  cards: await page.locator(".stat-value").allTextContents(),
});
await browser.close();
