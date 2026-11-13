import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool, query, transaction } from "../server/db";
import { money, Decimal, balanced } from "../server/money";
import { journal } from "../server/accounting";
const base = "http://127.0.0.1:5000";
let director = "",
  finance = "",
  auditor = "";
let cid: number,
  other: number,
  sales: any,
  purchase: any,
  receipt: any,
  project: any,
  customer: any,
  supplier: any;
const tag = Date.now().toString();
async function login(email: string) {
  const r = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "LenogDemo2026!" }),
  });
  expect(r.status).toBe(200);
  return r.headers.get("set-cookie")!.split(";")[0];
}
async function call(
  url: string,
  method = "GET",
  body?: any,
  cookie = director,
) {
  const r = await fetch(base + "/api" + url, {
    method,
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json() };
}
async function make(
  kind: string,
  amount: string,
  account_code: string,
  extra: any = {},
) {
  const result = await call(
    `/documents?company=${cid}`,
    "POST",
    {
      kind,
      reference:
        kind + "-" + tag + "-" + Math.random().toString(36).slice(2, 5),
      date: "2026-11-03",
      due_date: "2026-12-03",
      description: "Integration test " + kind,
      amount,
      account_code,
      tax_confirmed: true,
      party_id:
        kind === "sales"
          ? customer.id
          : kind === "purchase"
            ? supplier.id
            : null,
      ...extra,
    },
    finance,
  );
  expect(result.status, JSON.stringify(result.data)).toBe(201);
  return result.data;
}
async function approvePost(d: any) {
  expect(
    (
      await call(
        `/documents/${d.id}/submit?company=${cid}`,
        "POST",
        {},
        finance,
      )
    ).status,
  ).toBe(200);
  expect(
    (await call(`/documents/${d.id}/approve?company=${cid}`, "POST", {}))
      .status,
  ).toBe(200);
  const result = await call(
    `/documents/${d.id}/post?company=${cid}`,
    "POST",
    {},
  );
  expect(result.status, JSON.stringify(result.data)).toBe(200);
  return result.data;
}
beforeAll(async () => {
  director = await login("director@lenog.demo");
  finance = await login("finance@lenog.demo");
  auditor = await login("auditor@lenog.demo");
}, 20000);
afterAll(async () => {
  if (cid)
    await query("UPDATE companies SET active=false WHERE id=ANY($1)", [
      [cid, other].filter(Boolean),
    ]);
  await pool.end();
});
describe.sequential("LFMS financial acceptance", () => {
  it("uses exact decimal rounding and detects unbalanced journals", () => {
    expect(money(new Decimal("0.1").plus("0.2"))).toBe("0.30");
    expect(money("1.005")).toBe("1.01");
    expect(
      balanced([
        { debit: "100.01", credit: "0" },
        { debit: "0", credit: "100.01" },
      ]),
    ).toBe(true);
    expect(
      balanced([
        { debit: "100.01", credit: "0" },
        { debit: "0", credit: "100" },
      ]),
    ).toBe(false);
  });
  it("creates and immediately switches to a new company", async () => {
    const a = await call("/companies", "POST", {
      name: "Integration test entity " + tag,
      code: "T" + tag.slice(-7),
      short_name: "Test entity",
    });
    expect(a.status).toBe(201);
    cid = a.data.id;
    const b = await call("/companies", "POST", {
      name: "Integration test counterparty " + tag,
      code: "U" + tag.slice(-7),
      short_name: "Test counterparty",
    });
    expect(b.status).toBe(201);
    other = b.data.id;
    expect(
      (await call(`/accounts?company=${cid}`)).data.length,
    ).toBeGreaterThan(20);
    expect((await call(`/ledger?company=${cid}`)).data).toEqual([]);
    for (const c of [cid, other])
      expect(
        (await call(`/users/2/access?company=${c}`, "POST", { allowed: true }))
          .status,
      ).toBe(200);
  });
  it("rejects company access through direct API calls", async () => {
    expect(
      (await call(`/ledger?company=${cid}`, "GET", undefined, auditor)).status,
    ).toBe(403);
    expect(
      (await call("/dashboard?company=all", "GET", undefined, finance)).status,
    ).toBe(403);
    expect(
      (await call(`/companies/${cid}`, "PATCH", { name: "Attack" }, finance))
        .status,
    ).toBe(403);
  });
  it("persists customer, supplier and project master records", async () => {
    customer = (
      await call(
        `/counterparties?company=${cid}`,
        "POST",
        { kind: "customer", code: "CUS-TEST", name: "Fictional test customer" },
        finance,
      )
    ).data;
    supplier = (
      await call(
        `/counterparties?company=${cid}`,
        "POST",
        { kind: "supplier", code: "SUP-TEST", name: "Fictional test supplier" },
        finance,
      )
    ).data;
    project = (
      await call(
        `/projects?company=${cid}`,
        "POST",
        {
          code: "PRJ-TEST",
          name: "Fictional test project",
          contract_value: "50000",
          budget: "30000",
        },
        finance,
      )
    ).data;
    expect(customer.id).toBeTruthy();
    expect(supplier.id).toBeTruthy();
    expect(project.id).toBeTruthy();
  });
  it("enforces maker-checker and prevents drafts affecting the ledger", async () => {
    sales = await make("sales", "20000", "4000", { project_id: project.id });
    expect((await call(`/ledger?company=${cid}`)).data).toEqual([]);
    expect(
      (
        await call(
          `/documents/${sales.id}/submit?company=${cid}`,
          "POST",
          {},
          finance,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await call(
          `/documents/${sales.id}/approve?company=${cid}`,
          "POST",
          {},
          finance,
        )
      ).status,
    ).toBe(403);
    expect(
      (await call(`/documents/${sales.id}/approve?company=${cid}`, "POST", {}))
        .status,
    ).toBe(200);
    expect(
      (await call(`/documents/${sales.id}/post?company=${cid}`, "POST", {}))
        .status,
    ).toBe(200);
  });
  it("customer invoice increases AR and revenue without cross-company leakage", async () => {
    const d = (await call(`/dashboard?company=${cid}&year=2026&month=11`)).data;
    expect(d.kpis.ar).toBe("20000.00");
    expect(d.kpis.revenue).toBe("20000.00");
    expect((await call(`/ledger?company=${other}`)).data).toEqual([]);
  });
  it("prevents duplicate invoice numbers and duplicate posting", async () => {
    expect(
      (await call(`/documents/${sales.id}/post?company=${cid}`, "POST", {}))
        .status,
    ).toBe(400);
    const duplicate = await call(
      `/documents?company=${cid}`,
      "POST",
      {
        ...sales,
        tax_confirmed: true,
        date: "2026-11-03",
        due_date: "2026-12-03",
      },
      finance,
    );
    expect(duplicate.status).toBe(400);
  });
  it("records a partial receipt and reduces only the allocated invoice", async () => {
    const r = await call(
      `/documents/${sales.id}/pay?company=${cid}`,
      "POST",
      { amount: "7500", date: "2026-11-03", reference: "REC-" + tag },
      finance,
    );
    expect(r.status).toBe(200);
    receipt = r.data;
    const d = (await call(`/dashboard?company=${cid}&year=2026&month=11`)).data;
    expect(d.kpis.ar).toBe("12500.00");
    expect(d.kpis.cash).toBe("7500.00");
    expect(
      (
        await call(
          `/documents/${sales.id}/pay?company=${cid}`,
          "POST",
          { amount: "12500.01", date: "2026-11-03", reference: "OVER-" + tag },
          finance,
        )
      ).status,
    ).toBe(400);
  });
  it("supplier invoice posts balanced expense and AP entries", async () => {
    purchase = await make("purchase", "10000", "5100", {
      project_id: project.id,
    });
    await approvePost(purchase);
    const d = (await call(`/dashboard?company=${cid}&year=2026&month=11`)).data;
    expect(d.kpis.ap).toBe("10000.00");
    expect(d.kpis.cost).toBe("10000.00");
  });
  it("supplier payment decreases AP and bank by exactly the payment", async () => {
    expect(
      (
        await call(
          `/documents/${purchase.id}/pay?company=${cid}`,
          "POST",
          { amount: "2500", date: "2026-11-03", reference: "PAY-" + tag },
          finance,
        )
      ).status,
    ).toBe(200);
    const d = (await call(`/dashboard?company=${cid}&year=2026&month=11`)).data;
    expect(d.kpis.ap).toBe("7500.00");
    expect(d.kpis.cash).toBe("5000.00");
  });
  it("trial balance reconciles and P&L comes from ledger activity", async () => {
    const d = (await call(`/dashboard?company=${cid}&year=2026&month=11`)).data;
    const deb = d.trialBalance.reduce(
      (s: Decimal, r: any) => s.plus(r.debit),
      new Decimal(0),
    );
    const cre = d.trialBalance.reduce(
      (s: Decimal, r: any) => s.plus(r.credit),
      new Decimal(0),
    );
    expect(deb.eq(cre)).toBe(true);
    expect(d.kpis.netProfit).toBe("10000.00");
    expect(
      new Decimal(d.kpis.cash).plus(d.kpis.ar).minus(d.kpis.ap).toFixed(2),
    ).toBe(d.kpis.netProfit);
  });
  it("prevents silent updates and deletions of posted journals at database level", async () => {
    const j = (
      await query(
        "SELECT id FROM journal_entries WHERE source_document_id=$1",
        [sales.id],
      )
    )[0];
    await expect(
      query("UPDATE journal_entries SET description=$1 WHERE id=$2", [
        "tamper",
        j.id,
      ]),
    ).rejects.toThrow("immutable");
    await expect(
      query("DELETE FROM journal_lines WHERE journal_id=$1", [j.id]),
    ).rejects.toThrow("immutable");
    await expect(
      query("UPDATE documents SET amount=1 WHERE id=$1", [sales.id]),
    ).rejects.toThrow("immutable");
  });
  it("rolls back an unbalanced journal atomically", async () => {
    await expect(
      transaction((db) =>
        journal(
          db,
          cid,
          "BAD-" + tag,
          "2026-11-03",
          "Invalid journal",
          [
            { code: "1000", debit: "10", credit: "0" },
            { code: "3000", debit: "0", credit: "9" },
          ],
          1,
        ),
      ),
    ).rejects.toThrow("balance");
    expect(
      await query("SELECT id FROM journal_entries WHERE reference=$1", [
        "BAD-" + tag,
      ]),
    ).toEqual([]);
  });
  it("locks accounting periods and blocks new posting", async () => {
    const expense = await make("expense", "100", "6800");
    await call(
      `/documents/${expense.id}/submit?company=${cid}`,
      "POST",
      {},
      finance,
    );
    await call(`/documents/${expense.id}/approve?company=${cid}`, "POST", {});
    expect(
      (
        await call(`/periods?company=${cid}`, "POST", {
          month: "2026-11",
          locked: true,
        })
      ).status,
    ).toBe(200);
    expect(
      (await call(`/documents/${expense.id}/post?company=${cid}`, "POST", {}))
        .data.error,
    ).toContain("locked");
    expect(
      (
        await call(
          `/periods?company=${cid}`,
          "POST",
          { month: "2026-11", locked: false },
          finance,
        )
      ).status,
    ).toBe(403);
    await call(`/periods?company=${cid}`, "POST", {
      month: "2026-11",
      locked: false,
    });
  });
  it("updates budget variance and project profitability after posting", async () => {
    await query(
      "INSERT INTO budgets(company_id,name,year,account_code,amount,status) VALUES($1,'Test budget',2026,'6800',1000,'Approved')",
      [cid],
    );
    const e = await make("expense", "300", "6800");
    await approvePost(e);
    const b = (await call(`/budgets?company=${cid}`)).data.find(
      (r: any) => r.name === "Test budget",
    );
    expect(b.actual).toBe("300.00");
    expect(b.remaining).toBe("700.00");
    const p = (await call(`/projects?company=${cid}`)).data[0];
    expect(p.revenue).toBe("20000.00");
    expect(p.cost).toBe("10000.00");
  });
  it("previews statement imports, skips duplicates, and matches exact payments", async () => {
    const csv =
      "date,description,amount\n2026-11-03,Customer test collection,7500.00\n2026-11-03,Unknown bank charge,-25.00";
    async function upload(confirm: boolean) {
      const f = new FormData();
      f.append("file", new Blob([csv], { type: "text/csv" }), "statement.csv");
      f.append("confirm", String(confirm));
      const r = await fetch(base + `/api/banking/import?company=${cid}`, {
        method: "POST",
        headers: { Cookie: finance },
        body: f,
      });
      return { status: r.status, data: await r.json() };
    }
    expect((await upload(false)).data.count).toBe(2);
    expect(
      (await call(`/banking?company=${cid}`)).data.transactions,
    ).toHaveLength(0);
    expect((await upload(true)).data.inserted).toBe(2);
    expect((await upload(true)).data.duplicates).toBe(2);
    const items = (await call(`/banking?company=${cid}`)).data.transactions;
    expect(
      (
        await call(
          `/banking/${items.find((i: any) => i.amount === "7500.00").id}/match?company=${cid}`,
          "POST",
          { payment_id: receipt.id },
          finance,
        )
      ).status,
    ).toBe(200);
    expect(
      (await call(`/banking?company=${cid}`)).data.transactions.filter(
        (i: any) => i.status === "Unmatched",
      ),
    ).toHaveLength(1);
    expect(
      (await call(`/banking/lock?company=${cid}`, "POST", {})).status,
    ).toBe(400);
  });
  it("applies the selected effective-dated tax rate with decimal rounding", async () => {
    const t = (
      await call(`/tax?company=${cid}`, "POST", {
        code: "TEST8",
        name: "Fictional test classification",
        rate: 8,
        effective_from: "2026-01-01",
        classification: "Test only, not statutory advice",
      })
    ).data;
    const inv = await make("sales", "123.45", "4000", {
      tax_code_id: t.id,
      tax_confirmed: true,
    });
    expect(inv.tax_amount).toBe("9.88");
    await approvePost(inv);
    const l = await query(
      "SELECT a.code,l.debit,l.credit FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id WHERE j.source_document_id=$1",
      [inv.id],
    );
    expect(l.find((r: any) => r.code === "2200")?.credit).toBe("9.88");
  });
  it("intercompany posts balanced corresponding entries only after both approvals", async () => {
    const i = (
      await call(
        `/intercompany?company=${cid}`,
        "POST",
        {
          to_company: other,
          reference: "IC-" + tag,
          amount: "500",
          date: "2026-11-03",
          description: "Fictional expense paid on behalf",
        },
        finance,
      )
    ).data;
    expect(i.id).toBeTruthy();
    expect(
      (await call(`/intercompany/${i.id}/approve?company=${cid}`, "POST", {}))
        .status,
    ).toBe(200);
    expect((await call(`/ledger?company=${other}`)).data).toHaveLength(0);
    expect(
      (await call(`/intercompany/${i.id}/approve?company=${other}`, "POST", {}))
        .status,
    ).toBe(200);
    const a = await query(
      "SELECT company_id,SUM(debit-credit) difference FROM journal_lines WHERE journal_id IN (SELECT id FROM journal_entries WHERE reference=$1) GROUP BY company_id",
      ["IC-IC-" + tag],
    );
    expect(a).toHaveLength(2);
    expect(a.every((r: any) => r.difference === "0.00")).toBe(true);
  });
  it("downloads real PDF and Excel files and persists attachments", async () => {
    for (const format of ["pdf", "xlsx"]) {
      const r = await fetch(
        base +
          `/api/export?company=${cid}&format=${format}&report=Trial%20Balance`,
        { headers: { Cookie: director } },
      );
      expect(r.status).toBe(200);
      const b = Buffer.from(await r.arrayBuffer());
      expect(b.subarray(0, format === "pdf" ? 4 : 2).toString()).toBe(
        format === "pdf" ? "%PDF" : "PK",
      );
    }
    const f = new FormData();
    f.append(
      "file",
      new Blob(["Fictional supporting document"], { type: "text/plain" }),
      "support.txt",
    );
    const u = await fetch(
      base + `/api/documents/${sales.id}/attachments?company=${cid}`,
      { method: "POST", headers: { Cookie: finance }, body: f },
    );
    expect(u.status).toBe(200);
    const a = await u.json();
    const download = await fetch(
      base + `/api/attachments/${a.id}?company=${cid}`,
      { headers: { Cookie: director } },
    );
    expect(await download.text()).toBe("Fictional supporting document");
    expect(
      (
        await call(
          `/attachments/${a.id}?company=${cid}`,
          "GET",
          undefined,
          auditor,
        )
      ).status,
    ).toBe(403);
  });
  it("all twenty report schedules retrieve persisted financial data", async () => {
    const names = [
      "Profit & Loss Statement",
      "Balance Sheet",
      "Cash Flow Statement",
      "Trial Balance",
      "General Ledger Report",
      "Journal Listing",
      "Accounts Receivable Aging",
      "Accounts Payable Aging",
      "Bank Reconciliation Report",
      "Monthly OPEX Report",
      "Departmental Expense Report",
      "Budget vs Actual Report",
      "Project Profitability Report",
      "Revenue by Customer",
      "Cost by Supplier",
      "Monthly Financial Performance",
      "Tax Transaction Summary",
      "Intercompany Reconciliation Report",
      "Group Management Report",
      "Forecast vs Actual Report",
    ];
    for (const name of names) {
      const r = await call(
        `/reports?company=${cid}&report=${encodeURIComponent(name)}&year=2026&month=11`,
      );
      expect(r.status, JSON.stringify(r.data)).toBe(200);
      expect(r.data.columns.length).toBeGreaterThan(1);
    }
    const balance = (
      await call(
        `/reports?company=${cid}&report=Balance%20Sheet&year=2026&month=11`,
      )
    ).data;
    expect(
      balance.rows.find((r: any) => r.name.startsWith("Balance check")).amount,
    ).toBe("0.00");
    const group = (
      await call(
        "/reports?company=all&report=Group%20Management%20Report&year=2026&month=11",
      )
    ).data;
    expect(
      group.rows.find((r: any) => r.reference === "IC-" + tag).elimination,
    ).toBe("500.00");
  });
  it("database rejects appending new lines to an existing posted journal", async () => {
    const j = (
      await query(
        "SELECT id FROM journal_entries WHERE source_document_id=$1",
        [sales.id],
      )
    )[0];
    const a = (
      await query(
        "SELECT id FROM accounts WHERE company_id=$1 AND code='1000'",
        [cid],
      )
    )[0];
    await expect(
      query(
        "INSERT INTO journal_lines(company_id,journal_id,account_id,debit,credit) VALUES($1,$2,$3,1,0)",
        [cid, j.id, a.id],
      ),
    ).rejects.toThrow("Cannot append");
  });
  it("three-way service matching blocks unreceived invoices and releases commitments", async () => {
    const po = await make("purchase_order", "2000", "5100", {
      party_id: supplier.id,
      project_id: project.id,
    });
    await call(
      `/documents/${po.id}/submit?company=${cid}`,
      "POST",
      {},
      finance,
    );
    await call(`/documents/${po.id}/approve?company=${cid}`, "POST", {});
    const bill = await make("purchase", "1200", "5100", {
      purchase_order_id: po.id,
      project_id: project.id,
    });
    await call(
      `/documents/${bill.id}/submit?company=${cid}`,
      "POST",
      {},
      finance,
    );
    await call(`/documents/${bill.id}/approve?company=${cid}`, "POST", {});
    expect(
      (await call(`/documents/${bill.id}/post?company=${cid}`, "POST", {})).data
        .error,
    ).toContain("Three-way");
    expect(
      (
        await call(
          `/procurement/${po.id}/receive?company=${cid}`,
          "POST",
          { reference: "GRN-" + tag, date: "2026-11-03", amount: "1200" },
          finance,
        )
      ).status,
    ).toBe(200);
    expect(
      (await call(`/documents/${bill.id}/post?company=${cid}`, "POST", {}))
        .status,
    ).toBe(200);
    const r = (await call(`/procurement?company=${cid}`)).data.find(
      (r: any) => r.id === po.id,
    );
    expect(r.committed).toBe("800.00");
    expect(r.unbilled).toBe("0.00");
  });
  it("capitalisation and straight-line depreciation generate reviewable balanced drafts", async () => {
    const asset = (
      await call(
        `/resources/assets?company=${cid}`,
        "POST",
        {
          name: "Test workstation",
          reference: "FA-" + tag,
          amount: "3600",
          details: { usefulLife: 36, method: "Straight line" },
        },
        finance,
      )
    ).data;
    const cap = await call(
      `/assets/${asset.id}/capitalize?company=${cid}`,
      "POST",
      { month: "2026-11" },
      finance,
    );
    expect(cap.status, JSON.stringify(cap.data)).toBe(200);
    expect(
      (
        await call(
          `/assets/${asset.id}/depreciation?company=${cid}`,
          "POST",
          { month: "2026-11" },
          finance,
        )
      ).status,
    ).toBe(400);
    await approvePost(cap.data);
    const dep = await call(
      `/assets/${asset.id}/depreciation?company=${cid}`,
      "POST",
      { month: "2026-11" },
      finance,
    );
    expect(dep.status, JSON.stringify(dep.data)).toBe(200);
    expect(dep.data.amount).toBe("100.00");
    expect(dep.data.status).toBe("Draft");
    await approvePost(dep.data);
    expect(
      (
        await call(
          `/assets/${asset.id}/depreciation?company=${cid}`,
          "POST",
          { month: "2026-11" },
          finance,
        )
      ).status,
    ).toBe(400);
  });
  it("master and payroll imports preview, aggregate, validate and roll back safely", async () => {
    async function upload(module: string, csv: string, confirm: boolean) {
      const f = new FormData();
      f.append("file", new Blob([csv], { type: "text/csv" }), "import.csv");
      f.append("confirm", String(confirm));
      const r = await fetch(base + `/api/imports/${module}?company=${cid}`, {
        method: "POST",
        headers: { Cookie: finance },
        body: f,
      });
      return { status: r.status, data: await r.json() };
    }
    const csv =
      "code,name,email\nTEST-IMPORT,Fictional imported customer,test@example.com";
    const p = await upload("customers", csv, false);
    expect(p.status, JSON.stringify(p.data)).toBe(200);
    expect(p.data.count).toBe(1);
    const m = await upload("customers", csv, true);
    expect(m.data.inserted).toBe(1);
    expect((await upload("customers", csv, true)).data.duplicates).toBe(1);
    expect(
      (
        await call(
          `/imports/${m.data.batch.id}/rollback?company=${cid}`,
          "POST",
          {},
          finance,
        )
      ).status,
    ).toBe(200);
    const payroll =
      "category,department,period,amount\nFTE,Engineering,2026-11,2000.10\nFTE,Engineering,2026-11,3000.20\nHM,Corporate,2026-11,1000.00";
    const pp = await upload("payroll", payroll, false);
    expect(pp.data.count).toBe(2);
    expect(pp.data.preview[0].amount).toBe("5000.30");
    const imported = await upload("payroll", payroll, true);
    expect(imported.status, JSON.stringify(imported.data)).toBe(200);
    expect(imported.data.inserted).toBe(2);
    expect(
      (
        await call(
          `/imports/${imported.data.batch.id}/rollback?company=${cid}`,
          "POST",
          {},
          finance,
        )
      ).status,
    ).toBe(200);
    expect(
      await query("SELECT id FROM payroll_summaries WHERE import_batch_id=$1", [
        imported.data.batch.id,
      ]),
    ).toHaveLength(0);
    expect(
      await query(
        "SELECT id FROM documents WHERE metadata->>'import_batch_id'=$1",
        [String(imported.data.batch.id)],
      ),
    ).toHaveLength(0);
    const invalid = await upload(
      "payroll",
      "category,department,period,amount\nINVALID,Finance,2026-11,1",
      true,
    );
    expect(invalid.status).toBe(400);
    expect(invalid.data.errors[0].row).toBe(2);
  });
  it("independent budget approval is enforced", async () => {
    const b = (
      await call(
        `/budgets?company=${cid}`,
        "POST",
        {
          name: "Approval test",
          year: 2026,
          account_code: "6000",
          amount: "10000",
        },
        finance,
      )
    ).data;
    expect(b.status).toBe("Draft");
    expect(
      (
        await call(
          `/budgets/${b.id}/approve?company=${cid}`,
          "POST",
          {},
          finance,
        )
      ).status,
    ).toBe(403);
    expect(
      (await call(`/budgets/${b.id}/approve?company=${cid}`, "POST", {}))
        .status,
    ).toBe(200);
  });

  it("reverses an unpaid source document while preserving original immutable entries", async () => {
    const e = await make("expense", "42.55", "6800");
    const original = await approvePost(e);
    const result = await call(
      `/journals/${original.id}/reverse?company=${cid}`,
      "POST",
      { date: "2026-11-03" },
    );
    expect(result.status, JSON.stringify(result.data)).toBe(200);
    expect(
      (await query("SELECT status FROM documents WHERE id=$1", [e.id]))[0]
        .status,
    ).toBe("Reversed");
    expect(
      (
        await query(
          "SELECT SUM(l.debit-l.credit) balance FROM journal_lines l WHERE l.journal_id=ANY($1)",
          [[original.id, result.data.id]],
        )
      )[0].balance,
    ).toBe("0.00");
    expect(
      (
        await call(`/journals/${original.id}/reverse?company=${cid}`, "POST", {
          date: "2026-11-03",
        })
      ).status,
    ).toBe(400);
    await expect(
      query("DELETE FROM documents WHERE id=$1", [e.id]),
    ).rejects.toThrow("immutable");
  });
  it("serializes concurrent receipts to prevent over-allocation", async () => {
    const inv = await make("sales", "100", "4000");
    await approvePost(inv);
    const results = await Promise.all(
      ["A", "B"].map((ref) =>
        call(
          `/documents/${inv.id}/pay?company=${cid}`,
          "POST",
          {
            amount: "75",
            date: "2026-11-03",
            reference: "CONCURRENT-" + ref + "-" + tag,
          },
          finance,
        ),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 400)).toHaveLength(1);
    expect(
      (
        await query(
          "SELECT SUM(amount) paid FROM payments WHERE document_id=$1",
          [inv.id],
        )
      )[0].paid,
    ).toBe("75.00");
  });
});
