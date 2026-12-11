/**
 * The Accounting and Control modules: documents and their approval workflow,
 * the ledger, payments, banking, budgets, projects, procurement, fixed assets,
 * treasury, tax, intercompany and the report library.
 *
 * Reads start from `captured.json` and `reports.json` (copies of LFMS's own
 * fictional demo workspace, renamed to DEMO companies). Writes follow the
 * same rules as the server routes in server/index.ts, server/operations.ts
 * and server/accounting.ts, including the maker-checker rule that nobody
 * approves their own document, so a learner meets the same refusals as at
 * work. Everything lives in memory for one lesson run.
 */
import Decimal from "decimal.js";
import captured from "./captured.json";
import reports from "./reports.json";
import type { SandboxRequest } from "../types";
import { PRACTICE_STATEMENT } from "./practice";
import { created, notFound, ok, todayIso, type Json, type Routes, type SandboxContext, type SandboxResponse } from "../sandbox-kit";

const C = captured as unknown as Record<string, any>;
const R = reports as unknown as Record<string, Json>;
const money = (v: Decimal.Value) => new Decimal(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
const refuse = (error: string, status = 400): SandboxResponse => ({ status, body: { error } });
const PREPARER = { id: 900002, name: "Sarah Tan" };
const COMPANY = { id: 900001, code: "DMA" };

type Row = Record<string, any>;
const body = (req: SandboxRequest): Row => (req.body ?? {}) as Row;

/** Payments behind every settled document, named as the demo seed names them. */
function seedPayments(docs: Row[]): Row[] {
  return docs.filter((d) => Number(d.paid) > 0).map((d, i) => ({
    id: 900401 + i,
    company_id: d.company_id,
    document_id: d.id,
    reference: d.reference.replace("-INV-", "-REC-").replace("-BILL-", "-PAY-").replace("-EXP-", "-PV-"),
    date: d.date,
    amount: money(d.paid),
    invoice_reference: d.reference,
    kind: d.kind,
  }));
}

export function registerAccounting(routes: Routes, ctx: SandboxContext): void {
  const learner = Number(ctx.user.id);
  const parties: Row[] = structuredClone(C.counterparties);
  const projects: Row[] = structuredClone(C.projects);
  const taxCodes: Row[] = structuredClone(C.tax.codes);
  const ledger: Row[] = structuredClone(C.ledger);
  const bank: Row = structuredClone(C.banking);
  const budgets: Row[] = structuredClone(C.budgets);
  budgets.push({ ...budgets[0], id: 900007, name: "Professional fees", account_code: "6600", amount: "48000.00", status: "Draft",
    created_by: PREPARER.id, actual: "39150.00", committed: "0", remaining: "8850.00" });
  const resources: Record<string, Row[]> = structuredClone(C.resources);
  const intercompany: Row[] = [{
    id: 900301, from_company: 900002, to_company: 900001, from_code: "DMB", to_code: "DMA", reference: "IC-DEMO-0001", amount: "15000.00",
    date: "2026-11-12T00:00:00.000Z", description: "Shared HSE training paid by DEMO Beta for DEMO Alpha", status: "Pending approval",
    created_by: PREPARER.id, from_approved_by: 900003, to_approved_by: null,
  }];
  const receipts: Row[] = [];
  const chart = () => ((ctx.chart as { rows: Row[] } | undefined)?.rows ?? []);
  const accountName = (code: string) => chart().find((a) => a.code === code)?.name ?? code;
  const accountType = (code: string) => chart().find((a) => a.code === code)?.type;

  const docs = routes.collection<Row>("/api/documents", C.documents, {
    firstNewId: 990001,
    without: ["delete", "update"],
    defaults: () => ({ company_id: COMPANY.id, company_code: COMPANY.code, status: "Draft", created_by: learner, prepared_by: ctx.userName,
      approved_by: null, verified_by: null, category: "", is_demo: true, paid: "0", department: "Corporate", created_at: new Date().toISOString() }),
    derive: (row) => {
      const tax = taxCodes.find((t) => t.id === row.tax_code_id);
      const amount = row.kind === "journal"
        ? money(Decimal.sum(0, ...((row.lines as Row[]) ?? []).map((l) => l.debit || 0)))
        : money(row.amount || 0);
      const taxAmount = tax ? money(new Decimal(amount).times(tax.rate).div(100)) : "0.00";
      return {
        amount, tax_amount: taxAmount, balance: money(new Decimal(amount).plus(taxAmount).minus(row.paid || 0)),
        party_name: parties.find((p) => p.id === row.party_id)?.name ?? null,
        project_name: projects.find((p) => p.id === row.project_id)?.name ?? null,
        metadata: row.metadata ?? { lines: row.lines ?? [], ...(row.purchase_order_id ? { purchase_order_id: row.purchase_order_id } : {}) },
      };
    },
    validate: (row) => {
      if (String(row.reference ?? "").trim().length < 2) return "Document reference is required";
      if (String(row.description ?? "").trim().length < 3) return "Description must be at least 3 characters";
      if (["sales", "purchase"].includes(row.kind) && !row.party_id) return "A customer or supplier is required";
      if (row.due_date < row.date) return "Due date cannot precede document date";
      const type = accountType(row.account_code);
      if (!type || (row.kind === "sales" && type !== "revenue") || (["purchase", "expense", "purchase_order"].includes(row.kind) && !["cost", "expense", "asset"].includes(type)))
        return "Invalid GL classification for this transaction";
      if (!["journal", "purchase_order"].includes(row.kind) && !row.tax_confirmed) return "Confirm the tax treatment before saving";
      if (row.kind === "journal" && ((row.lines as Row[]) ?? []).length < 2) return "Journal requires at least two lines";
      if (row.kind !== "journal" && !(Number(row.amount) > 0)) return "Amount must be greater than zero";
      return null;
    },
  });
  ctx.documents = docs;
  routes.json(/^\/api\/documents\/\d+\/attachments$/, []);

  const payments = seedPayments(docs.rows);
  let nextPayment = 990501, nextJournal = 990701, nextBank = 990901, nextResource = 991001;

  /** Adds a balanced journal to the ledger, newest first, as the GL screen lists it. */
  function journal(reference: string, description: string, lines: { code: string; debit: Decimal.Value; credit: Decimal.Value }[], date = todayIso()) {
    const id = nextJournal++;
    const rows = lines.map((l) => ({
      id, reference, date: `${date}T00:00:00.000Z`, description, code: l.code, name: accountName(l.code), type: accountType(l.code) ?? "expense",
      debit: money(l.debit), credit: money(l.credit), department: "Corporate", project_name: null, company_code: COMPANY.code,
    }));
    ledger.unshift(...rows);
    return { id, reference };
  }

  // Document workflow: submit, approve, reject, post, pay (server/index.ts /api/documents/:id/:action).
  routes.add("POST", /^\/api\/documents\/(\d+)\/(submit|approve|reject|post|pay)$/, (req, m) => {
    const d = docs.find(m[1]);
    if (!d) return notFound("Document");
    const action = m[2];
    if (action === "submit") {
      if (d.status !== "Draft") return refuse("Only draft documents can be submitted");
      d.status = "Pending approval";
    } else if (action === "approve") {
      if (d.created_by === learner) return refuse("Maker-checker control: you cannot approve your own transaction", 403);
      if (d.status !== "Pending approval") return refuse("Document is not pending approval");
      Object.assign(d, { status: "Approved", approved_by: learner });
    } else if (action === "reject") {
      if (d.created_by === learner) return refuse("Independent approver required", 403);
      if (d.status !== "Pending approval") return refuse("Document is not pending approval");
      Object.assign(d, { status: "Rejected", approved_by: learner });
    } else if (action === "post") {
      if (d.status !== "Approved" || d.kind === "purchase_order") return refuse("Only approved documents can be posted");
      const total = new Decimal(d.amount).plus(d.tax_amount);
      const lines = d.kind === "journal" ? (d.metadata?.lines ?? [])
        : d.kind === "sales" ? [{ code: "1100", debit: total, credit: 0 }, { code: d.account_code, debit: 0, credit: d.amount }, ...(Number(d.tax_amount) ? [{ code: "2200", debit: 0, credit: d.tax_amount }] : [])]
          : [{ code: d.account_code, debit: d.amount, credit: 0 }, ...(Number(d.tax_amount) ? [{ code: "2200", debit: d.tax_amount, credit: 0 }] : []), { code: "2000", debit: 0, credit: total }];
      journal("GL-" + d.reference, d.description, lines, String(d.date).slice(0, 10));
      Object.assign(d, { status: "Posted", balance: money(total) });
    } else {
      const amount = new Decimal(body(req).amount || 0);
      if (d.status !== "Posted" || !["sales", "purchase", "expense"].includes(d.kind)) return refuse("Only posted invoices and expenses can be settled");
      if (amount.lte(0)) return refuse("Amount must be greater than zero");
      if (amount.gt(d.balance)) return refuse("Payment exceeds the outstanding balance");
      const reference = String(body(req).reference ?? "");
      payments.unshift({ id: nextPayment++, company_id: COMPANY.id, document_id: d.id, reference, date: body(req).date, amount: money(amount), invoice_reference: d.reference, kind: d.kind });
      journal(reference, `${d.kind === "sales" ? "Receipt" : "Payment"}: ${d.reference}`, d.kind === "sales"
        ? [{ code: "1000", debit: amount, credit: 0 }, { code: "1100", debit: 0, credit: amount }]
        : [{ code: "2000", debit: amount, credit: 0 }, { code: "1000", debit: 0, credit: amount }], String(body(req).date ?? todayIso()));
      Object.assign(d, { paid: money(new Decimal(d.paid).plus(amount)), balance: money(new Decimal(d.balance).minus(amount)) });
    }
    return ok({ ok: true });
  });

  routes
    .get("/api/ledger", () => ledger)
    .get("/api/payments", () => payments);
  routes.add("POST", /^\/api\/journals\/(\d+)\/reverse$/, (req, m) => {
    const lines = ledger.filter((l) => String(l.id) === m[1]);
    if (!lines.length) return notFound("Journal");
    const original = lines[0];
    if (payments.some((p) => p.reference === original.reference))
      return refuse("Payment journals require a settlement adjustment; direct reversal would break invoice allocations");
    const source = docs.rows.find((d) => "GL-" + d.reference === original.reference);
    if (source && Number(source.paid) > 0) return refuse("Settle allocated payments through controlled adjustments before reversing this document");
    if (ledger.some((l) => l.reference === "REV-" + original.reference)) return refuse("This journal has already been reversed");
    const date = String(body(req).date ?? todayIso());
    const j = journal("REV-" + original.reference, "Reversal: " + original.description, lines.map((l) => ({ code: l.code, debit: l.credit, credit: l.debit })), date);
    if (source) source.status = "Reversed";
    return ok(j);
  });

  // Banking (server/index.ts /api/banking*).
  routes.get("/api/banking", () => ({
    banks: bank.banks,
    transactions: bank.transactions.map((t: Row) => ({ ...t, payment_reference: payments.find((p) => p.id === t.payment_id)?.reference ?? t.payment_reference ?? null })),
  }));
  routes.add("POST", /^\/api\/banking\/(\d+)\/match$/, (req, m) => {
    const t = (bank.transactions as Row[]).find((x) => String(x.id) === m[1]);
    const p = payments.find((x) => x.id === Number(body(req).payment_id));
    if (!t || !p || t.status !== "Unmatched") return refuse("Select an unmatched bank item and a valid company payment");
    if (!new Decimal(p.amount).times(p.kind === "sales" ? 1 : -1).eq(t.amount)) return refuse("Statement amount and payment amount must match exactly");
    if ((bank.transactions as Row[]).some((x) => x.payment_id === p.id)) return refuse("This payment is already matched to another statement entry");
    Object.assign(t, { status: "Matched", payment_id: p.id, payment_reference: p.reference });
    return ok({ ok: true });
  });
  routes.add("POST", "/api/banking/lock", () => {
    if ((bank.transactions as Row[]).some((x) => x.status === "Unmatched")) return refuse("Resolve all unmatched statement items before locking reconciliation");
    for (const x of bank.transactions as Row[]) if (x.status === "Matched") x.status = "Locked";
    return ok({ ok: true });
  });
  routes.add("POST", "/api/banking/import", (req) => {
    const form = body(req) as { fields?: Record<string, string>; files?: { name: string }[] };
    const file = form.files?.[0];
    if (!file) return refuse("A CSV or Excel statement is required");
    if (file.name !== PRACTICE_STATEMENT.file) return refuse("The tutorial reads only its practice statement. Download it from the lesson card and choose that file.");
    if (form.fields?.confirm !== "true") return ok({ preview: PRACTICE_STATEMENT.rows, count: PRACTICE_STATEMENT.rows.length });
    let inserted = 0;
    for (const r of PRACTICE_STATEMENT.rows) {
      if ((bank.transactions as Row[]).some((x) => x.description === r.description && x.amount === r.amount)) continue;
      (bank.transactions as Row[]).unshift({ id: nextBank++, company_id: COMPANY.id, bank_account_id: 900001, date: `${r.date}T00:00:00.000Z`,
        description: r.description, amount: r.amount, payment_id: null, status: "Unmatched", payment_reference: null });
      inserted++;
    }
    return ok({ inserted, duplicates: PRACTICE_STATEMENT.rows.length - inserted });
  });

  // Budgets and forecasts.
  routes.get("/api/budgets", () => budgets);
  routes.add("POST", "/api/budgets", (req) => {
    const b = body(req);
    if (String(b.name ?? "").trim().length < 3) return refuse("Budget name must be at least 3 characters");
    if (!(Number(b.amount) > 0)) return refuse("Amount must be greater than zero");
    const row = { id: 990101 + budgets.length, company_id: COMPANY.id, name: String(b.name).trim(), year: Number(b.year), department: b.department ?? "Corporate",
      account_code: b.account_code, amount: money(b.amount), status: "Draft", created_by: learner, approved_by: null, actual: "0", committed: "0", remaining: money(b.amount) };
    budgets.push(row);
    return ok(row);
  });
  routes.add("POST", /^\/api\/budgets\/(\d+)\/approve$/, (_req, m) => {
    const b = budgets.find((x) => String(x.id) === m[1]);
    if (!b) return notFound("Budget");
    if (b.created_by === learner) return refuse("Independent budget approver required", 403);
    if (b.status !== "Draft") return refuse("Budget is not pending approval");
    Object.assign(b, { status: "Approved", approved_by: learner });
    return ok({ ok: true });
  });

  // Projects.
  routes.get("/api/projects", () => projects);
  routes.add("POST", "/api/projects", (req) => {
    const b = body(req);
    if (String(b.code ?? "").trim().length < 2 || String(b.name ?? "").trim().length < 3) return refuse("Project code and name are required");
    const row = { id: 990201 + projects.length, company_id: COMPANY.id, code: String(b.code).trim(), name: String(b.name).trim(), customer: b.customer ?? "",
      contract_value: money(b.contract_value || 0), budget: money(b.budget || 0), forecast_cost: "0.00", manager: b.manager ?? "", status: "Active",
      revenue: "0", cost: "0", invoiced: "0", committed: "0", collected: "0" };
    projects.push(row);
    return ok(row);
  });
  routes.add("PATCH", /^\/api\/projects\/(\d+)$/, (req, m) => {
    const p = projects.find((x) => String(x.id) === m[1]);
    if (!p) return notFound("Project");
    const b = body(req);
    Object.assign(p, {
      ...(b.name ? { name: b.name } : {}), customer: b.customer ?? p.customer, manager: b.manager ?? p.manager, status: b.status ?? p.status,
      ...(b.contract_value !== undefined ? { contract_value: money(b.contract_value) } : {}),
      ...(b.budget !== undefined ? { budget: money(b.budget) } : {}),
      ...(b.forecast_cost !== undefined ? { forecast_cost: money(b.forecast_cost) } : {}),
    });
    return ok(p);
  });

  // Procurement (server/operations.ts).
  const procurementView = () => docs.rows.filter((d) => d.kind === "purchase_order").map((d) => {
    const received = Decimal.sum(0, ...receipts.filter((r) => r.purchase_order_id === d.id).map((r) => r.amount));
    const invoiced = Decimal.sum(0, ...docs.rows.filter((v) => v.kind === "purchase" && v.status === "Posted" && v.metadata?.purchase_order_id === d.id).map((v) => v.amount));
    return { ...d, supplier: d.party_name, received: money(received), invoiced: money(invoiced),
      committed: money(Decimal.max(new Decimal(d.amount).minus(invoiced), 0)), unbilled: money(Decimal.max(received.minus(invoiced), 0)) };
  });
  routes.get("/api/procurement", procurementView);
  routes.add("POST", /^\/api\/procurement\/(\d+)\/receive$/, (req, m) => {
    const po = docs.rows.find((d) => String(d.id) === m[1] && d.kind === "purchase_order" && d.status === "Approved");
    if (!po) return refuse("Approved purchase order not found", 404);
    const amount = new Decimal(body(req).amount || 0);
    if (amount.lte(0)) return refuse("Receipt value must be positive");
    const prior = Decimal.sum(0, ...receipts.filter((r) => r.purchase_order_id === po.id).map((r) => r.amount));
    if (prior.plus(amount).gt(po.amount)) return refuse("Receipt exceeds remaining purchase order value");
    receipts.push({ purchase_order_id: po.id, reference: body(req).reference, date: body(req).date, amount: money(amount) });
    return ok({ ok: true });
  });

  // Fixed assets, treasury, reconciliation and forecasts share one resource table.
  routes.get(/^\/api\/resources\/(forecast|assets|treasury|reconciliation)$/, (_req, m) => resources[m[1]] ?? []);
  routes.add("POST", /^\/api\/resources\/(\d+)\/transition$/, (req, m) => {
    const r = Object.values(resources).flat().find((x) => String(x.id) === m[1]);
    if (!r) return notFound("Record");
    const status = String(body(req).status ?? "");
    if (!(TRANSITIONS[r.status] ?? []).includes(status)) return refuse(`Invalid workflow transition from ${r.status} to ${status}`);
    if (["Approved", "Locked"].includes(status) && r.created_by === learner) return refuse("An independent management approver is required", 403);
    r.status = status;
    return ok({ ok: true });
  });
  routes.add("POST", /^\/api\/resources\/(forecast|assets|treasury|reconciliation)$/, (req, m) => {
    const b = body(req);
    if (String(b.name ?? "").trim().length < 3) return refuse("Record name must be at least 3 characters");
    if (new Decimal(b.amount || 0).lt(0)) return refuse("Amount must be non-negative");
    const details = Object.fromEntries(Object.entries((b.details as Row) ?? {}).filter(([, v]) => v !== ""));
    const row = { id: nextResource++, company_id: COMPANY.id, module: m[1], name: String(b.name).trim(), reference: b.reference, amount: money(b.amount || 0),
      status: "Draft", details, created_by: learner, is_demo: true, created_at: new Date().toISOString(), accumulated: "0", net_book_value: "0", capitalization_status: "Not capitalised" };
    (resources[m[1]] ??= []).unshift(row);
    return ok(row);
  });
  routes.add("POST", /^\/api\/assets\/(\d+)\/(capitalize|depreciation)$/, (req, m) => {
    const asset = (resources.assets ?? []).find((x) => String(x.id) === m[1]);
    if (!asset) return notFound("Asset");
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(body(req).month ?? ""))) return refuse("Choose the accounting month");
    const capref = "CAP-FA-" + asset.id;
    if (m[2] === "depreciation" && !docs.rows.some((d) => d.reference === capref && d.status === "Posted"))
      return refuse("Post the independently approved capitalisation journal before depreciation");
    if (m[2] === "capitalize" && docs.rows.some((d) => d.reference === capref)) return refuse("A capitalisation journal already exists for this asset");
    const value = money(asset.amount);
    docs.create({ kind: "journal", reference: capref, date: `${body(req).month}-01`, due_date: `${body(req).month}-01`, description: "Capitalisation: " + asset.name,
      account_code: "1500", department: "Corporate", party_id: null, project_id: null, tax_code_id: null,
      lines: [{ code: "1500", debit: value, credit: "0" }, { code: "1000", debit: "0", credit: value }] });
    return created({ ok: true, reference: capref });
  });

  // Tax.
  routes.get("/api/tax", () => ({ codes: taxCodes, integration: C.tax.integration }));
  routes.add("POST", "/api/tax", (req) => {
    const b = body(req);
    const rate = Number(b.rate);
    if (String(b.code ?? "").trim().length < 2 || String(b.name ?? "").trim().length < 3) return refuse("Code and description are required");
    if (!(rate >= 0 && rate <= 100)) return refuse("Rate must be between 0 and 100");
    if (String(b.classification ?? "").trim().length < 3) return refuse("Describe the applicability and treatment");
    const row = { id: 990301 + taxCodes.length, company_id: COMPANY.id, code: String(b.code).trim(), name: String(b.name).trim(), rate: rate.toFixed(4),
      effective_from: `${b.effective_from}T00:00:00.000Z`, effective_to: null, classification: String(b.classification).trim(), reviewed: false };
    taxCodes.push(row);
    return ok(row);
  });

  // Intercompany.
  routes.get("/api/intercompany", () => intercompany);
  routes.add("POST", "/api/intercompany", (req) => {
    const b = body(req);
    const to = C.companies.find((c: Row) => c.id === Number(b.to_company));
    if (!to || to.id === COMPANY.id) return refuse("Choose another company as the beneficiary");
    if (!(Number(b.amount) > 0)) return refuse("Amount must be greater than zero");
    if (String(b.description ?? "").trim().length < 3) return refuse("Description must be at least 3 characters");
    const row = { id: 990401 + intercompany.length, from_company: COMPANY.id, to_company: to.id, from_code: COMPANY.code, to_code: to.code, reference: b.reference,
      amount: money(b.amount), date: `${b.date}T00:00:00.000Z`, description: String(b.description).trim(), status: "Pending approval", created_by: learner,
      from_approved_by: null, to_approved_by: null };
    intercompany.unshift(row);
    return ok(row);
  });
  routes.add("POST", /^\/api\/intercompany\/(\d+)\/approve$/, (req, m) => {
    const i = intercompany.find((x) => String(x.id) === m[1]);
    const company = Number(req.query.get("company"));
    if (!i || ![i.from_company, i.to_company].includes(company)) return notFound("Intercompany record");
    if (i.created_by === learner) return refuse("Independent approver required", 403);
    if (i.status === "Posted") return refuse("Already posted");
    i[company === i.from_company ? "from_approved_by" : "to_approved_by"] = learner;
    if (i.from_approved_by && i.to_approved_by) i.status = "Posted";
    return ok({ ok: true });
  });

  // Report library: the demo workspace's own reports, one per name.
  routes.get("/api/reports", (req) => {
    const name = req.query.get("report") ?? "Profit & Loss Statement";
    return R[name] ?? { title: name, columns: [], rows: [], notes: [] };
  });
}

/** Status moves a resource record may make (as in server/index.ts). */
const TRANSITIONS: Record<string, string[]> = {
  Draft: ["Under review"],
  Prepared: ["Under review"],
  "Under review": ["Adjustment required", "Verified"],
  "Adjustment required": ["Under review"],
  Verified: ["Approved"],
  Approved: ["Locked", "Active"],
  Active: ["Retired"],
  "In service": ["Retired"],
};
