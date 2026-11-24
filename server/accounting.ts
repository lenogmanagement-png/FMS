import type { PoolClient } from "pg";
import { Decimal, money, balanced } from "./money";
import { lockSharedChart, syncSharedAccounts } from "./shared-accounts";
export const coa: [string, string, string][] = [
  ["1000", "Cash at bank", "asset"],
  ["1100", "Trade receivables", "asset"],
  ["1150", "Intercompany receivables", "asset"],
  ["1200", "Deposits & prepayments", "asset"],
  ["1300", "Inventory", "asset"],
  ["1400", "Contract assets / WIP", "asset"],
  ["1500", "Property, plant & equipment", "asset"],
  ["1590", "Accumulated depreciation", "asset"],
  ["2000", "Trade payables", "liability"],
  ["2100", "Accrued expenses", "liability"],
  ["2150", "Intercompany payables", "liability"],
  ["2200", "SST payable", "liability"],
  ["2300", "Payroll liabilities", "liability"],
  ["2400", "Bank borrowings", "liability"],
  ["3000", "Share capital", "equity"],
  ["3100", "Retained earnings", "equity"],
  ["4000", "Engineering & construction revenue", "revenue"],
  ["4100", "Maintenance & service revenue", "revenue"],
  ["4200", "Manpower supply revenue", "revenue"],
  ["4300", "Product trading revenue", "revenue"],
  ["4400", "Other income", "revenue"],
  ["5000", "Direct project manpower", "cost"],
  ["5100", "Direct materials", "cost"],
  ["5200", "Subcontractor charges", "cost"],
  ["5300", "Project equipment", "cost"],
  ["5400", "Direct logistics", "cost"],
  ["6000", "Corporate payroll", "expense"],
  ["6100", "Office rental", "expense"],
  ["6200", "Utilities & telecommunications", "expense"],
  ["6300", "Transportation & travel", "expense"],
  ["6400", "Insurance", "expense"],
  ["6500", "IT & software subscriptions", "expense"],
  ["6600", "Professional fees", "expense"],
  ["6700", "Bank charges & finance costs", "expense"],
  ["6800", "Administrative expenses", "expense"],
  ["6900", "Depreciation expense", "expense"],
];
export async function initCompany(db: PoolClient, cid: number) {
  await lockSharedChart(db);
  await syncSharedAccounts(db, cid);
  await db.query(
    "INSERT INTO bank_accounts(company_id,name,masked_number,account_code) SELECT $1,'Maybank Business Account','•••• 4821','1000' WHERE EXISTS(SELECT 1 FROM accounts WHERE company_id=$1 AND code='1000')",
    [cid],
  );
  await db.query(
    "INSERT INTO tax_codes(company_id,code,name,rate,effective_from,classification,reviewed) VALUES($1,'OS','Out of scope — demonstration',0,'2020-01-01','Accountant review required',true)",
    [cid],
  );
}
export async function assertOpen(db: PoolClient, cid: number, date: string) {
  await db.query("SELECT id FROM companies WHERE id=$1 FOR UPDATE", [cid]);
  const p = await db.query(
    "SELECT locked FROM accounting_periods WHERE company_id=$1 AND month=$2",
    [cid, date.slice(0, 7)],
  );
  if (p.rows[0]?.locked)
    throw new Error(
      "Accounting period is locked. Controlled reopening is required.",
    );
}
export type Line = {
  code: string;
  debit: string;
  credit: string;
  project?: number | null;
  department?: string;
};
export async function journal(
  db: PoolClient,
  cid: number,
  ref: string,
  date: string,
  description: string,
  lines: Line[],
  uid: number,
  options: { document?: number; demo?: boolean; reversal?: number } = {},
) {
  await assertOpen(db, cid, date);
  if (!balanced(lines))
    throw new Error("Debits and credits must balance with at least two lines");
  const entry = (
    await db.query(
      "INSERT INTO journal_entries(company_id,reference,date,description,created_by,source_document_id,is_demo,reversal_of) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [
        cid,
        ref,
        date,
        description,
        uid,
        options.document ?? null,
        options.demo ?? false,
        options.reversal ?? null,
      ],
    )
  ).rows[0];
  for (const l of lines) {
    const a = (
      await db.query(
        "SELECT id FROM accounts WHERE company_id=$1 AND code=$2 AND active",
        [cid, l.code],
      )
    ).rows[0];
    if (!a) throw new Error("Invalid or inactive GL account");
    await db.query(
      "INSERT INTO journal_lines(company_id,journal_id,account_id,debit,credit,project_id,department) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        cid,
        entry.id,
        a.id,
        money(l.debit),
        money(l.credit),
        l.project ?? null,
        l.department ?? "Corporate",
      ],
    );
  }
  return entry;
}
export async function postDocument(
  db: PoolClient,
  cid: number,
  id: number,
  uid: number,
) {
  const d = (
    await db.query(
      "SELECT * FROM documents WHERE id=$1 AND company_id=$2 FOR UPDATE",
      [id, cid],
    )
  ).rows[0];
  if (!d) throw new Error("Document not found");
  if (d.status !== "Approved")
    throw new Error(
      "Only approved documents can be posted; duplicate posting is prevented",
    );
  if (d.kind === "purchase_order")
    throw new Error("Purchase orders are commitments, not ledger expenses");
  if (
    d.kind === "journal" &&
    d.metadata.asset_id &&
    d.reference.startsWith("DEP-")
  ) {
    const asset = (
      await db.query(
        "SELECT * FROM resources WHERE id=$1 AND company_id=$2 FOR UPDATE",
        [d.metadata.asset_id, cid],
      )
    ).rows[0];
    const total = (
      await db.query(
        "SELECT COALESCE(SUM(e.amount),0) amount FROM depreciation_entries e JOIN documents x ON x.id=e.document_id WHERE e.asset_resource_id=$1 AND x.status='Posted'",
        [asset.id],
      )
    ).rows[0].amount;
    if (new Decimal(total).plus(d.amount).gt(asset.amount))
      throw new Error("Depreciation exceeds asset acquisition cost");
  }
  if (d.kind === "purchase" && d.metadata.purchase_order_id) {
    const po = (
      await db.query(
        "SELECT * FROM documents WHERE id=$1 AND company_id=$2 AND kind='purchase_order' AND status='Approved' FOR UPDATE",
        [d.metadata.purchase_order_id, cid],
      )
    ).rows[0];
    if (!po || po.party_id !== d.party_id)
      throw new Error(
        "Purchase order and supplier do not match this company invoice",
      );
    const r = (
      await db.query(
        "SELECT COALESCE(SUM(amount),0) amount FROM purchase_receipts WHERE purchase_order_id=$1",
        [po.id],
      )
    ).rows[0].amount;
    const billed = (
      await db.query(
        "SELECT COALESCE(SUM(amount),0) amount FROM documents WHERE company_id=$1 AND kind='purchase' AND status='Posted' AND metadata->>'purchase_order_id'=$2",
        [cid, String(po.id)],
      )
    ).rows[0].amount;
    const next = new Decimal(billed).plus(d.amount);
    if (next.gt(po.amount) || next.gt(r))
      throw new Error(
        "Three-way match failed: invoice exceeds approved PO or received service value",
      );
  }
  let lines: Line[] = [];
  const total = money(new Decimal(d.amount).plus(d.tax_amount));
  if (d.kind === "journal") {
    lines = d.metadata.lines;
  } else if (d.kind === "sales") {
    lines = [
      { code: "1100", debit: total, credit: "0" },
      { code: d.account_code, debit: "0", credit: d.amount },
    ];
    if (new Decimal(d.tax_amount).gt(0))
      lines.push({ code: "2200", debit: "0", credit: d.tax_amount });
  } else {
    lines = [
      { code: d.account_code, debit: total, credit: "0" },
      { code: "2000", debit: "0", credit: total },
    ];
  }
  lines = lines.map((l) => ({
    ...l,
    project: d.project_id,
    department: d.department,
  }));
  const j = await journal(
    db,
    cid,
    "GL-" + d.reference,
    d.date.toISOString().slice(0, 10),
    d.description,
    lines,
    uid,
    { document: id, demo: d.is_demo },
  );
  await db.query("UPDATE documents SET status='Posted' WHERE id=$1", [id]);
  return j;
}
export async function payDocument(
  db: PoolClient,
  cid: number,
  id: number,
  amount: string,
  date: string,
  uid: number,
  reference: string,
) {
  const d = (
    await db.query(
      "SELECT * FROM documents WHERE id=$1 AND company_id=$2 FOR UPDATE",
      [id, cid],
    )
  ).rows[0];
  if (
    !d ||
    d.status !== "Posted" ||
    !["sales", "purchase", "expense"].includes(d.kind)
  )
    throw new Error("Only posted invoices or expenses may be settled");
  const paid = (
    await db.query(
      "SELECT COALESCE(SUM(amount),0) total FROM payments WHERE document_id=$1",
      [id],
    )
  ).rows[0].total;
  const outstanding = new Decimal(d.amount).plus(d.tax_amount).minus(paid);
  if (new Decimal(amount).lte(0) || new Decimal(amount).gt(outstanding))
    throw new Error(
      "Payment must be positive and cannot exceed outstanding balance",
    );
  const receipt = d.kind === "sales";
  const j = await journal(
    db,
    cid,
    reference,
    date,
    (receipt ? "Receipt for " : "Payment for ") + d.reference,
    [
      {
        code: receipt ? "1000" : "2000",
        debit: amount,
        credit: "0",
        project: d.project_id,
        department: d.department,
      },
      {
        code: receipt ? "1100" : "1000",
        debit: "0",
        credit: amount,
        project: d.project_id,
        department: d.department,
      },
    ],
    uid,
    { demo: d.is_demo },
  );
  return (
    await db.query(
      "INSERT INTO payments(company_id,document_id,reference,date,amount,journal_id,created_by,is_demo) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [cid, id, reference, date, amount, j.id, uid, d.is_demo],
    )
  ).rows[0];
}
