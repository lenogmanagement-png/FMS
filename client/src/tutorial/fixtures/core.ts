/**
 * Dummy data behind the screens every lesson passes through: the signed in
 * account, companies, dashboard, documents, ledger and the accounting
 * modules. `captured.json` is a copy of what the real API returned for LFMS's
 * own fictional demo workspace, with every company renamed to a DEMO company
 * and every id moved above 900000, so nothing in it can be mistaken for, or
 * collide with, a real record.
 */
import captured from "./captured.json";
import { ok, type Json, type Routes, type SandboxContext } from "../sandbox-kit";

const C = captured as unknown as Record<string, any>;

export function registerCore(routes: Routes, ctx: SandboxContext): void {
  routes
    .get("/api/me", () => ({ user: ctx.user, demo: false, timezone: "Asia/Kuala_Lumpur" }))
    .json("/api/account-categories", C.accountCategories)
    .json("/api/counterparties", C.counterparties)
    .json("/api/projects", C.projects)
    .json("/api/dashboard", C.dashboard)
    .json("/api/banking", C.banking)
    .json("/api/budgets", C.budgets)
    .json("/api/ledger", C.ledger)
    .json("/api/tax", C.tax)
    .json("/api/procurement", C.procurement)
    .json("/api/intercompany", C.intercompany)
    .json("/api/imports", C.imports)
    .json("/api/reports", C.report)
    .get(/^\/api\/resources\/(forecast|assets|treasury|reconciliation)$/, (_req, m) => C.resources[m[1]]);

  const companies = routes.collection<Json>("/api/companies", C.companies, {
    firstNewId: 900101,
    newestFirst: false,
    list: (rows, req) =>
      rows.filter((r) => req.query.get("includeDisabled") === "true" || r.active !== false),
    defaults: () => ({
      ssm: "",
      tin: "",
      sst_number: "",
      sst_status: "Not registered",
      address: "",
      contact: "",
      year_end: "31/12",
      year_end_year: null,
      active: true,
      is_demo: true,
      created_at: new Date().toISOString(),
    }),
    without: ["delete"],
  });
  routes.add("PATCH", /^\/api\/companies\/(\d+)\/status$/, (req, m) => {
    const row = companies.find(m[1]);
    if (!row) return { status: 404, body: { error: "Company not found" } };
    row.active = !!req.body?.active;
    return ok(row);
  });

  const documents = routes.collection<Json>("/api/documents", C.documents, { firstNewId: 990001, without: ["delete"] });
  routes.json(/^\/api\/documents\/\d+\/attachments$/, []);
  ctx.documents = documents;
}
