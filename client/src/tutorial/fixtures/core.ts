/**
 * Dummy data behind the screens every lesson passes through: the signed in
 * account, companies, counterparties and the dashboard. The accounting
 * modules are in accounting.ts. `captured.json` is a copy of what the real API returned for LFMS's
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
    .json("/api/dashboard", C.dashboard)
    .json("/api/imports", C.imports);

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

}
