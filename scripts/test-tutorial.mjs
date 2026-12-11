#!/usr/bin/env node
/**
 * Automated check for the LFMS tutorial: plays every lesson start to finish
 * in a real browser, the way a learner would, and fails if any step cannot
 * be completed. Run it before publishing so a screen change that breaks a
 * lesson is caught here, not by a new hire.
 *
 *   npm run test:tutorial
 *
 * It needs no database and no API server: it starts Vite on its own and
 * answers the few real calls the app makes outside a lesson with a stand in
 * account. That account is a read only Auditor, to prove a lesson opens every
 * button a learner needs whatever their real role. During a lesson every /api
 * call must be answered by the tutorial's in-browser sandbox; if one ever
 * reaches the network, the test fails, because in production that call would
 * have reached the real server.
 *
 * Environment (all optional):
 *   TUTORIAL_TEST_URL   use an app that is already running instead of starting Vite
 *   CHROMIUM_PATH       a Chromium or Chrome binary, if Playwright's own is not installed
 *   TUTORIAL_SHOTS      a folder to save one screenshot per step into
 *   HEADED=1            watch it run
 *   TUTORIAL_ONLY       comma separated lesson ids, to play only those
 *   TUTORIAL_SCALE      screenshot pixel density, e.g. 2 for sharper screenshots
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const shotsDir = process.env.TUTORIAL_SHOTS;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

// ─── The stand in account and what the "real" server answers outside a lesson.
const USER = { id: 424242, name: "Tutorial Tester", email: "tutorial.tester@example.invalid", role: "auditor", is_demo: false };
const REAL_COMPANY = {
  id: 1, code: "REAL", name: "REAL COMPANY MUST NOT SHOW IN A LESSON", short_name: "Real Co",
  ssm: "", tin: "", sst_number: "", sst_status: "Not registered", address: "", contact: "",
  year_end: "31/12", year_end_year: null, active: true, is_demo: false, created_at: "2026-01-01T00:00:00.000Z",
};
const progress = [];

function realAnswer(pathname, method) {
  if (pathname === "/api/config") return { demo: false, timezone: "Asia/Kuala_Lumpur" };
  if (pathname === "/api/me") return { user: USER, demo: false, timezone: "Asia/Kuala_Lumpur" };
  if (pathname === "/api/auth/logout") return { ok: true };
  if (pathname === "/api/tutorial/progress") return method === "GET" ? progress : null;
  if (pathname === "/api/companies") return [REAL_COMPANY];
  if (pathname === "/api/dashboard") return { kpis: {}, monthly: [], distribution: [], companies: [], aging: [], trialBalance: [] };
  if (pathname === "/api/banking") return { banks: [], transactions: [] };
  if (pathname === "/api/tax") return { codes: [], integration: {} };
  return [];
}

async function freePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function startVite() {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(root, "node_modules/vite/bin/vite.js"), "--port", String(port), "--strictPort"], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Vite did not start in 60s")), 60000);
    child.stdout.on("data", (d) => {
      if (String(d).includes("Local:")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.on("exit", (code) => reject(new Error(`Vite exited (${code})`)));
  });
  return { url: `http://localhost:${port}`, stop: () => child.kill("SIGTERM") };
}

// ─── How each step is played. Keyed by lesson id, then step id. A lesson or
// step missing here fails the run: every new step needs a line here.
const card = (p) => p.getByTestId("tutorial-card");
const next = (p) => card(p).getByTestId("tutorial-next").click();
const choose = (i) => (p) => card(p).getByTestId(`tutorial-choice-${i}`).click();
const nav = (id) => (p) => p.locator(`[data-tour="nav:${id}"]`).click();

/** Answers a question wrong once, checks it was refused, then right. */
const chooseAfterWrong = (wrong, right) => async (p) => {
  await card(p).getByTestId(`tutorial-choice-${wrong}`).click();
  await card(p).getByTestId("tutorial-errors").waitFor({ timeout: 5000 });
  await card(p).getByTestId(`tutorial-choice-${right}`).click();
};

const PLAYS = {
  basics: {
    welcome: next,
    "switch-company": async (p) => {
      await p.locator('[data-tour="header-company"]').click();
      await p.locator(".company-dropdown button").filter({ hasText: "DEMO Beta" }).click();
    },
    period: async (p) => {
      await p.locator('[data-tour="period"]').click();
      await p.locator(".months-grid button").filter({ hasText: "Oct" }).click();
    },
    attention: chooseAfterWrong(0, 1),
    "open-approvals": (p) => p.locator('[data-tour="attention-approvals"]').click(),
    "open-search": (p) => p.locator('[data-tour="header-search"]').click(),
    "search-open": async (p) => {
      await p.locator(".global-search-results input").fill("DMA-DRAFT-002");
      await p.locator(".global-search-results button").filter({ hasText: "DMA-DRAFT-002" }).first().click();
    },
    notifications: async (p) => {
      await p.locator(".document-modal .modal-heading .icon-btn").click();
      await p.locator('[data-tour="header-notifications"]').click();
    },
    "open-finance": nav("profit-loss"),
    theme: (p) => p.locator('[data-tour="theme-toggle"]').click(),
    profile: (p) => p.locator('[data-tour="header-user-menu"]').click(),
    "wrap-up": next,
  },
  "profit-loss": {
    intro: next,
    open: nav("profit-loss"),
    "company-tab": (p) => p.locator('.company-report-tabs [role="tab"]').filter({ hasText: "DEMO Gamma" }).click(),
    "gross-profit": chooseAfterWrong(2, 1),
    quarterly: (p) => p.locator('select[aria-label="View"]').selectOption("quarterly"),
    level: (p) => p.locator('select[aria-label="Breakdown level"]').selectOption("1"),
    consolidated: (p) => p.locator('.company-report-tabs [role="tab"]').filter({ hasText: "Consolidated" }).click(),
    fiscal: async (p) => {
      await p.locator('select[aria-label="View"]').selectOption("monthly");
      await p.locator("label.profit-loss-zero").filter({ hasText: "Fiscal Year" }).locator("input").check();
    },
    "wrap-up": next,
  },
  "balance-sheet-budget": {
    "open-balance-sheet": nav("balance-sheet"),
    balances: next,
    quarterly: (p) => p.locator('select[aria-label="View"]').selectOption("quarterly"),
    "quarter-means": chooseAfterWrong(0, 1),
    "open-budget": nav("finance-budget"),
    "budget-scope": choose(2),
    "wrap-up": next,
  },
  workspace: {
    "open-companies": nav("companies"),
    "year-end": async (p) => {
      await p.locator("tr").filter({ hasText: "DEMO DELTA MARINE" }).getByRole("button", { name: "Edit" }).click();
      const form = p.locator(".modal form");
      // A wrong year first, to prove the check refuses it...
      await form.locator('select[name="year_end_month"]').selectOption("6");
      await form.locator('select[name="year_end_year"]').selectOption("2026");
      await form.locator('button[type="submit"]').click();
      await card(p).getByTestId("tutorial-errors").waitFor({ timeout: 5000 });
      // ...then the right one.
      await form.locator('select[name="year_end_year"]').selectOption("2027");
      await form.locator('button[type="submit"]').click();
    },
    "open-chart": nav("chart-accounts"),
    "add-account": async (p) => {
      await p.locator('[aria-label="Add account under Expenses"]').click();
      const form = p.locator(".modal form");
      await form.locator('input[name="code"]').fill("6950");
      await form.locator('input[name="name"]').fill("Training and development");
      await form.locator('select[name="type"]').selectOption("expense");
      await form.locator('button[type="submit"]').click();
    },
    shared: chooseAfterWrong(0, 1),
    "wrap-up": next,
  },
};

// ─── Running it ─────────────────────────────────────────────────────────────

let shotIndex = 0;
async function shot(p, lesson, step) {
  if (!shotsDir) return;
  shotIndex += 1;
  await p.screenshot({ path: path.join(shotsDir, `${lesson}--${String(shotIndex).padStart(2, "0")}-${step}.png`) });
}

async function main() {
  const external = process.env.TUTORIAL_TEST_URL;
  const vite = external ? null : await startVite();
  const baseUrl = external ?? vite.url;
  const executablePath = process.env.CHROMIUM_PATH || undefined;
  const browser = await chromium.launch({ headless: !process.env.HEADED, executablePath, args: ["--no-sandbox"] });
  const failures = [];
  let lessonRunning = false;
  const leaks = [];
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: Number(process.env.TUTORIAL_SCALE) || 1,
    });
    // Other browser tests never see the welcome card; this one checks it.
    await context.addInitScript(() => localStorage.setItem("lfms.tutorial.welcomeInAutomation", "1"));
    const page = await context.newPage();
    page.on("pageerror", (e) => failures.push(`Page error: ${e.message}`));
    await page.route("**/api/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const passthrough = ["/api/config", "/api/auth/logout", "/api/tutorial/progress"].includes(url.pathname);
      if (lessonRunning && !passthrough) {
        leaks.push(`${req.method()} ${url.pathname}`);
        return route.fulfill({ status: 500, json: { error: "Reached the network during a lesson" } });
      }
      if (url.pathname === "/api/tutorial/progress" && req.method() === "POST") {
        const { lessonId } = req.postDataJSON();
        const row = { lessonId, completedAt: new Date().toISOString() };
        const i = progress.findIndex((p) => p.lessonId === lessonId);
        if (i >= 0) progress[i] = row;
        else progress.push(row);
        return route.fulfill({ json: row });
      }
      if (req.method() !== "GET" && !passthrough) {
        failures.push(`A write reached the network outside a lesson: ${req.method()} ${url.pathname}`);
        return route.fulfill({ status: 500, json: { error: "unexpected write" } });
      }
      return route.fulfill({ json: realAnswer(url.pathname, req.method()) });
    });

    await page.goto(baseUrl);
    await page.getByTestId("tutorial-welcome").waitFor({ timeout: 30000 });
    if (shotsDir) await page.screenshot({ path: path.join(shotsDir, "00--welcome-card.png") });

    // Every lesson listed in the picker, in order.
    await page.locator('[data-tour="header-tutorial"]').click();
    await page.getByTestId("tutorial-picker").waitFor();
    if (shotsDir) await page.screenshot({ path: path.join(shotsDir, "00--lesson-picker.png") });
    const ids = await page.locator('[data-testid^="lesson-"]').evaluateAll((els) =>
      els.map((e) => e.getAttribute("data-testid").slice("lesson-".length)),
    );
    await page.keyboard.press("Escape");
    const only = process.env.TUTORIAL_ONLY?.split(",").map((s) => s.trim());
    for (const id of ids.filter((x) => !only || only.includes(x))) {
      const plays = PLAYS[id];
      if (!plays) {
        failures.push(`Lesson ${id} has no plays in scripts/test-tutorial.mjs`);
        continue;
      }
      shotIndex = 0;
      await page.locator('[data-tour="header-tutorial"]').click();
      await page.getByTestId(`start-${id}`).click();
      await card(page).waitFor();
      await page.waitForTimeout(400);
      lessonRunning = true;
      const realShown = await page.getByText("REAL COMPANY MUST NOT SHOW IN A LESSON").count();
      if (realShown) failures.push(`${id}: real data still on screen after the lesson started`);
      let stepsDone = 0;
      try {
        for (;;) {
          if (await page.getByTestId("tutorial-finished").isVisible()) break;
          const counter = await card(page).getByTestId("tutorial-step-count").innerText();
          const title = await card(page).getByTestId("tutorial-step-title").innerText();
          const stepId = await card(page).getAttribute("data-step");
          const play = stepId ? plays[stepId] : null;
          if (!play) throw new Error(`no play for step "${stepId}" (${title})`);
          await shot(page, id, stepId);
          await play(page);
          // Wait for the card to move on.
          await page.waitForFunction(
            ([before]) => {
              const c = document.querySelector('[data-testid="tutorial-step-count"]');
              return !c || c.textContent !== before || document.querySelector('[data-testid="tutorial-finished"]');
            },
            [counter],
            { timeout: 10000 },
          );
          stepsDone += 1;
        }
        await shot(page, id, "finished");
        const recorded = progress.some((p) => p.lessonId === id);
        if (!recorded) failures.push(`${id}: completion was not recorded`);
        const log = await page.evaluate(() => (window).__lfmsTutorialSandbox);
        if (log?.unknown?.length) failures.push(`${id}: calls the sandbox had no dummy data for: ${[...new Set(log.unknown)].join(", ")}`);
        console.log(`PASS ${id}: ${stepsDone} steps`);
      } catch (e) {
        failures.push(`${id}: stopped at step ${stepsDone + 1}: ${e.message}`);
        if (shotsDir) await page.screenshot({ path: path.join(shotsDir, `${id}--FAILED.png`) });
      }
      lessonRunning = false;
      // Leave the lesson the way a learner does.
      if (await page.getByTestId("tutorial-back-to-work").isVisible()) {
        await page.getByTestId("tutorial-back-to-work").click();
      } else if (await page.getByTestId("tutorial-exit").isVisible()) {
        await page.getByTestId("tutorial-exit").click();
        await page.getByTestId("tutorial-exit-confirm").click();
      }
      await card(page).waitFor({ state: "detached" });
      const dummyLeft = await page.getByText("DEMO Alpha").count();
      if (dummyLeft) failures.push(`${id}: dummy data still on screen after the lesson ended`);
    }
    if (leaks.length) failures.push(`Requests that reached the network during a lesson: ${[...new Set(leaks)].join(", ")}`);
  } finally {
    await browser.close();
    vite?.stop();
  }
  if (failures.length) {
    console.error(`\nFAILED\n${failures.map((f) => `  ${f}`).join("\n")}`);
    process.exit(1);
  }
  console.log("\nAll lessons passed. No write left the browser during a lesson.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
