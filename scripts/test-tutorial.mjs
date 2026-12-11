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

/** Clicks the card's practice file link and checks the file arrives. */
const download = (file) => async (p) => {
  const [d] = await Promise.all([p.waitForEvent("download"), card(p).getByTestId("tutorial-download").click()]);
  if (d.suggestedFilename() !== file) throw new Error(`downloaded ${d.suggestedFilename()}, expected ${file}`);
  const failure = await d.failure();
  if (failure) throw new Error(`download of ${file} failed: ${failure}`);
  await next(p);
};
const practice = (file) => path.join(root, "client/public/tutorial", file);
const PL_FILE = "DEMO-Gamma-Profit-and-Loss-Nov-2026.xlsx";
const BS_FILE = "DEMO-Gamma-Balance-Sheet-Nov-2026.xlsx";
const STATEMENT_FILE = "DEMO-Alpha-bank-statement-Nov-2026.csv";
const errorsShown = (p) => card(p).getByTestId("tutorial-errors").waitFor({ timeout: 5000 });
const button = (p, name) => p.getByRole("button", { name, exact: true });
/** Makes the card small, as a learner does to reach a control it covers. */
const tuck = (p) => card(p).locator('button[title="Make the card smaller"]').click();

/** Puts the practice file on the wrong company first (refused), then on DEMO Gamma. */
const uploadPractice = (file) => async (p) => {
  await p.locator('input[aria-label="Upload file for DEMO ALPHA SDN BHD"]').setInputFiles(practice(file));
  await button(p, "Preview upload").click();
  await errorsShown(p);
  await tuck(p);
  await button(p, "Remove file for DEMO ALPHA SDN BHD").click();
  await p.locator('input[aria-label="Upload file for DEMO GAMMA ENGINEERING SDN BHD"]').setInputFiles(practice(file));
  await button(p, "Preview upload").click();
};

// Forms and documents, by the names the screens use.
const form = (p) => p.locator(".modal form");
const fill = (p, name, value) => form(p).locator(`[name="${name}"]`).fill(String(value));
const pick = (p, name, value) => form(p).locator(`select[name="${name}"]`).selectOption(String(value));
const save = (p) => form(p).locator('button[type="submit"]').click();
const row = (p, text) => p.locator("tr").filter({ hasText: text }).first();
const openDoc = (p, text) => row(p, text).locator("button.transaction-cell").click();
const docAction = (p, name) => p.locator(".document-modal").getByRole("button", { name }).click();
const header = (p, name) => p.locator(".heading-actions button").filter({ hasText: name }).click();
const panelButton = (p, name) => p.locator(".panel-heading button").filter({ hasText: name }).first().click();
// The card can sit over the box itself, so tick it by its label, as a learner would.
const confirmTax = (p) => form(p).getByText("I have reviewed and confirmed the SST classification").click();
const setStatus = async (p, rowText, status) => {
  await row(p, rowText).getByRole("button", { name: "Update status" }).click();
  await pick(p, "status", status);
  await save(p);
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
  "import-profit-loss": {
    "practice-file": download(PL_FILE),
    "open-profit-loss": nav("profit-loss"),
    "open-dialog": async (p) => {
      await button(p, "Import Profit and Loss").click();
      await p.locator(".pl-import-name input").fill("November 2026 management accounts");
    },
    upload: uploadPractice(PL_FILE),
    "totals-check": chooseAfterWrong(0, 1),
    mtd: choose(1),
    confirm: (p) => button(p, "Confirm import").click(),
    "open-versions": async (p) => {
      await button(p, "Import Profit and Loss").click();
      await p.getByRole("tab", { name: "Upload versions" }).click();
    },
    "apply-older": async (p) => {
      await button(p, "Apply version 900701").click();
      await button(p, "Confirm apply version 900701").click();
    },
    "wrap-up": next,
  },
  "import-balance-sheet": {
    "practice-file": download(BS_FILE),
    "open-balance-sheet": nav("balance-sheet"),
    "open-dialog": async (p) => {
      await button(p, "Import Balance Sheet").click();
      await p.locator(".pl-import-name input").fill("November 2026 balance sheet");
    },
    upload: uploadPractice(BS_FILE),
    "as-at": async (p) => {
      // The suggested month is the current one, which the check refuses...
      await p.locator(`input[aria-label="Balance as at for ${BS_FILE}"]`).fill("2026-12");
      await button(p, "Confirm import").click();
      await errorsShown(p);
      // ...until it is set to the month the balances are as at.
      await p.locator(`input[aria-label="Balance as at for ${BS_FILE}"]`).fill("2026-11");
      await button(p, "Confirm import").click();
    },
    "wrap-up": next,
  },
  ledger: {
    open: nav("ledger"),
    immutable: chooseAfterWrong(0, 1),
    reverse: async (p) => {
      await row(p, "GL-DMA-EXP-11-5").getByRole("button", { name: "Reverse" }).click();
      await fill(p, "date", "2026-11-30");
      await save(p);
    },
    "new-journal": async (p) => {
      await header(p, "New journal");
      await fill(p, "description", "Bank charges November 2026");
      const lines = form(p).locator(".journal-line");
      await lines.nth(0).locator("select").selectOption("6700");
      await lines.nth(0).locator("input").nth(0).fill("45");
      await lines.nth(1).locator("select").selectOption("1000");
      // An unbalanced journal first: refused...
      await lines.nth(1).locator("input").nth(1).fill("40");
      await save(p);
      await errorsShown(p);
      // ...then balanced.
      await lines.nth(1).locator("input").nth(1).fill("45");
      await save(p);
    },
    draft: choose(2),
    "wrap-up": next,
  },
  payable: {
    open: nav("payable"),
    "new-bill": async (p) => {
      await header(p, "New supplier invoice");
      await pick(p, "party_id", 900008);
      await fill(p, "description", "Site transport November 2026");
      await fill(p, "amount", 3200);
      await pick(p, "account_code", "5400");
      await confirmTax(p);
      await save(p);
    },
    submit: async (p) => {
      await openDoc(p, "Site transport November 2026");
      await docAction(p, "Submit for approval");
    },
    "who-approves": chooseAfterWrong(0, 1),
    pay: async (p) => {
      await openDoc(p, "DMA-BILL-101");
      await docAction(p, "Record payment");
      await fill(p, "date", "2026-11-30");
      // The full amount first: the step asks for a part payment...
      await save(p);
      await errorsShown(p);
      await fill(p, "amount", 50000);
      await save(p);
    },
    "wrap-up": next,
  },
  receivable: {
    open: nav("receivable"),
    outstanding: chooseAfterWrong(0, 1),
    "new-invoice": async (p) => {
      await header(p, "Create invoice");
      await pick(p, "party_id", 900007);
      await fill(p, "description", "Equipment inspection services");
      await fill(p, "amount", 18500);
      await pick(p, "account_code", "4100");
      await confirmTax(p);
      await save(p);
    },
    receipt: async (p) => {
      await openDoc(p, "DMA-INV-103");
      await docAction(p, "Record receipt");
      await fill(p, "date", "2026-11-30");
      await save(p);
    },
    "wrap-up": next,
  },
  banking: {
    open: nav("banking"),
    lock: chooseAfterWrong(0, 1),
    match: async (p) => {
      await row(p, "DMA-PV-10-5").getByRole("button", { name: "Find match" }).click();
      await form(p).locator('select[name="payment_id"] option').first().waitFor({ state: "attached" });
      await save(p);
    },
    "practice-file": download(STATEMENT_FILE),
    import: async (p) => {
      await header(p, "Import statement");
      await form(p).locator('input[type="file"]').setInputFiles(practice(STATEMENT_FILE));
      await save(p); // Preview import
      await form(p).getByText("Preview · 4 transactions").waitFor();
      await save(p); // Confirm import
    },
    "no-entries": chooseAfterWrong(1, 0),
    "wrap-up": next,
  },
  opex: {
    open: nav("opex"),
    "new-expense": async (p) => {
      await header(p, "New expense");
      await fill(p, "description", "Printer toner and paper");
      await fill(p, "amount", 680);
      await pick(p, "account_code", "6800");
      await confirmTax(p);
      await save(p);
    },
    payroll: chooseAfterWrong(0, 1),
    "wrap-up": next,
  },
  budgets: {
    open: nav("budgets"),
    "least-left": chooseAfterWrong(0, 1),
    approve: (p) => row(p, "Professional fees").getByRole("button", { name: "Approve budget" }).click(),
    "new-budget": async (p) => {
      await panelButton(p, "Add budget");
      await fill(p, "name", "Insurance");
      await pick(p, "account_code", "6400");
      await fill(p, "amount", 30000);
      await save(p);
    },
    "own-budget": choose(1),
    forecast: (p) => setStatus(p, "FC-001", "Under review"),
    "wrap-up": next,
  },
  projects: {
    open: nav("projects"),
    completion: chooseAfterWrong(0, 1),
    forecast: async (p) => {
      await p.locator(".project-card").filter({ hasText: "PRJ-002" }).getByRole("button", { name: "Edit" }).click();
      await fill(p, "forecast_cost", 1350000);
      await save(p);
    },
    "new-project": async (p) => {
      await header(p, "New project");
      await fill(p, "name", "Kemaman Pipeline Inspection");
      await fill(p, "code", "PRJ-004");
      await fill(p, "customer", "East Coast Resources Sdn Bhd");
      await fill(p, "contract_value", 1200000);
      await fill(p, "budget", 850000);
      await fill(p, "manager", "Project manager");
      await save(p);
    },
    "wrap-up": next,
  },
  procurement: {
    open: nav("procurement"),
    commitment: chooseAfterWrong(0, 1),
    "new-po": async (p) => {
      await header(p, "Create new");
      await pick(p, "party_id", 900010);
      await fill(p, "description", "Office furniture for site office");
      await fill(p, "amount", 12000);
      await pick(p, "account_code", "6800");
      await save(p);
    },
    receive: async (p) => {
      await row(p, "DMA-PO-002").getByRole("button", { name: "Receive service" }).click();
      await fill(p, "amount", 40000);
      await save(p);
    },
    "invoice-limit": chooseAfterWrong(0, 1),
    "wrap-up": next,
  },
  assets: {
    open: nav("assets"),
    "new-asset": async (p) => {
      await panelButton(p, "Add record");
      await fill(p, "name", "Survey drone");
      await fill(p, "amount", 24000);
      await fill(p, "category", "Equipment");
      await fill(p, "usefulLife", 36);
      await pick(p, "method", "Straight line");
      await save(p);
    },
    capitalise: async (p) => {
      // Depreciate first: the step asks for Capitalise.
      await row(p, "FA-001").getByRole("button", { name: "Depreciate" }).click();
      await save(p);
      await errorsShown(p);
      await form(p).getByRole("button", { name: "Cancel" }).click();
      await row(p, "FA-001").getByRole("button", { name: "Capitalise" }).click();
      await save(p);
    },
    depreciate: chooseAfterWrong(0, 1),
    "wrap-up": next,
  },
  treasury: {
    open: nav("treasury"),
    headroom: chooseAfterWrong(0, 1),
    "new-facility": async (p) => {
      await panelButton(p, "Add record");
      await fill(p, "name", "Trade financing line");
      await fill(p, "amount", 300000);
      await fill(p, "category", "Trade finance");
      await save(p);
    },
    "wrap-up": next,
  },
  tax: {
    open: nav("tax"),
    myinvois: chooseAfterWrong(0, 1),
    "add-code": async (p) => {
      await header(p, "Add tax code");
      await fill(p, "code", "PRACTICE-SV");
      await fill(p, "name", "Practice service tax");
      await fill(p, "rate", 8);
      await fill(p, "classification", "Tutorial practice only");
      await save(p);
    },
    review: choose(1),
    "wrap-up": next,
  },
  intercompany: {
    open: nav("intercompany"),
    "two-approvals": chooseAfterWrong(0, 1),
    approve: (p) => row(p, "IC-DEMO-0001").getByRole("button", { name: "Approve for DMA" }).click(),
    "new-request": async (p) => {
      await header(p, "Create new");
      await pick(p, "to_company", 900003);
      await fill(p, "amount", 8400);
      await fill(p, "description", "Shared software licence");
      await save(p);
    },
    "wrap-up": next,
  },
  reports: {
    open: nav("reports"),
    choose: (p) => p.locator(".report-list button").filter({ hasText: "Accounts Receivable Aging" }).click(),
    overdue: chooseAfterWrong(0, 1),
    download: async (p) => {
      await p.locator(".report-preview .panel-heading button").filter({ hasText: "Download" }).click();
      await pick(p, "format", "xlsx");
      await save(p);
    },
    "wrap-up": next,
  },
  reconciliation: {
    open: nav("reconciliation"),
    review: (p) => setStatus(p, "REC-002", "Under review"),
    verify: (p) => setStatus(p, "REC-001", "Verified"),
    approve: chooseAfterWrong(0, 1),
    "wrap-up": next,
  },
  approvals: {
    open: nav("approvals"),
    approve: async (p) => {
      await openDoc(p, "DMA-DRAFT-002");
      await docAction(p, "Approve");
    },
    post: async (p) => {
      await openDoc(p, "DMA-DRAFT-002");
      await docAction(p, "Post to general ledger");
    },
    reject: async (p) => {
      await openDoc(p, "DMA-DRAFT-004");
      await docAction(p, "Reject");
    },
    own: chooseAfterWrong(1, 0),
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
  await p.waitForTimeout(350); // let the screen finish refreshing after the last step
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
