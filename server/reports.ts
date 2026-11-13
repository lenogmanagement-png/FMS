import { query } from "./db";
import { Decimal, money } from "./money";
export type FinancialReport = {
  title: string;
  columns: { key: string; label: string; money?: boolean }[];
  rows: any[];
  notes: string[];
  period: { from: string; to: string };
};
export async function financialReport(
  ids: number[],
  title: string,
  year: number,
  month = 12,
): Promise<FinancialReport> {
  const from = `${year}-01-01`,
    to = `${year}-${String(month).padStart(2, "0")}-${new Date(year, month, 0).getDate()}`;
  let rows: any[] = [],
    columns: FinancialReport["columns"] = [],
    notes: string[] = [];
  const col = (key: string, label: string, m = false) => ({
    key,
    label,
    money: m,
  });
  const ledger = await query(
    `SELECT a.code,a.name,a.type,SUM(l.debit) debit,SUM(l.credit) credit,SUM(l.debit-l.credit) balance,SUM(CASE WHEN j.date>=$2 THEN l.debit ELSE 0 END) period_debit,SUM(CASE WHEN j.date>=$2 THEN l.credit ELSE 0 END) period_credit FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id WHERE l.company_id=ANY($1) AND j.date<=$3 GROUP BY a.code,a.name,a.type ORDER BY a.code`,
    [ids, from, to],
  );
  const normal = (r: any, period = false) =>
    money(
      new Decimal(r[period ? "period_debit" : "debit"])
        .minus(r[period ? "period_credit" : "credit"])
        .times(["revenue", "liability", "equity"].includes(r.type) ? -1 : 1),
    );
  const total = (types: string[], period = true) =>
    ledger
      .filter((r) => types.includes(r.type))
      .reduce((s, r) => s.plus(normal(r, period)), new Decimal(0));
  if (title === "Profit & Loss Statement") {
    columns = [
      col("code", "Account"),
      col("name", "Description"),
      col("amount", "Amount (RM)", true),
    ];
    const rev = total(["revenue"]),
      cost = total(["cost"]),
      expenses = total(["expense"]);
    const incomeTax = ledger
      .filter((r) => r.code === "7000")
      .reduce((s, r) => s.plus(normal(r, true)), new Decimal(0));
    for (const type of ["revenue", "cost", "expense"]) {
      rows.push({
        code: "",
        name: {
          revenue: "REVENUE",
          cost: "COST OF SALES",
          expense: "OPERATING EXPENSES",
        }[type],
        amount: null,
        section: true,
      });
      rows.push(
        ...ledger
          .filter((r) => r.type === type && r.code !== "7000")
          .map((r) => ({
            code: r.code,
            name: r.name,
            amount: normal(r, true),
          })),
      );
      if (type === "cost")
        rows.push({
          code: "",
          name: "Gross profit",
          amount: money(rev.minus(cost)),
          total: true,
        });
    }
    rows.push(
      {
        code: "",
        name: "Net profit before tax",
        amount: money(rev.minus(cost).minus(expenses).plus(incomeTax)),
        total: true,
      },
      {
        code: "7000",
        name: "Recorded income tax expense",
        amount: money(incomeTax),
      },
    );
    rows.push({
      code: "",
      name: "Net profit / (loss) after recorded tax",
      amount: money(rev.minus(cost).minus(expenses)),
      total: true,
    });
  } else if (title === "Balance Sheet") {
    columns = [
      col("code", "Account"),
      col("name", "Description"),
      col("amount", "Amount (RM)", true),
    ];
    let assets = total(["asset"], false),
      liabilities = total(["liability"], false),
      equity = total(["equity"], false);
    const retained = total(["revenue"], false).minus(
      total(["cost", "expense"], false),
    );
    for (const type of ["asset", "liability", "equity"]) {
      rows.push({
        code: "",
        name: { asset: "ASSETS", liability: "LIABILITIES", equity: "EQUITY" }[
          type
        ],
        amount: null,
        section: true,
      });
      rows.push(
        ...ledger
          .filter((r) => r.type === type)
          .map((r) => ({ code: r.code, name: r.name, amount: normal(r) })),
      );
      if (type === "equity")
        rows.push({
          code: "",
          name: "Unclosed retained profit / (loss)",
          amount: money(retained),
        });
      rows.push({
        code: "",
        name: "Total " + type + (type === "equity" ? "" : "s"),
        amount: money(
          type === "asset"
            ? assets
            : type === "liability"
              ? liabilities
              : equity.plus(retained),
        ),
        total: true,
      });
    }
    rows.push({
      code: "",
      name: "Balance check: assets less liabilities & equity",
      amount: money(assets.minus(liabilities).minus(equity).minus(retained)),
      total: true,
    });
    notes.push(
      "Unclosed retained profit includes cumulative income and expenses not yet transferred to retained earnings.",
    );
  } else if (title === "Cash Flow Statement") {
    columns = [
      col("name", "Cash flow classification"),
      col("amount", "Amount (RM)", true),
    ];
    const opening = (
      await query(
        "SELECT COALESCE(SUM(l.debit-l.credit),0) amount FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id WHERE l.company_id=ANY($1) AND a.code='1000' AND j.date<$2",
        [ids, from],
      )
    )[0].amount;
    const flows = await query(
      `SELECT CASE WHEN EXISTS(SELECT 1 FROM journal_lines x JOIN accounts a ON a.id=x.account_id WHERE x.journal_id=j.id AND (a.type='equity' OR a.code='2400')) THEN 'Financing activities' WHEN EXISTS(SELECT 1 FROM journal_lines x JOIN accounts a ON a.id=x.account_id WHERE x.journal_id=j.id AND a.code IN ('1500','1590')) OR EXISTS(SELECT 1 FROM payments p JOIN documents d ON d.id=p.document_id WHERE p.journal_id=j.id AND d.account_code='1500') THEN 'Investing activities' ELSE 'Operating activities' END name,SUM(l.debit-l.credit) amount FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id WHERE l.company_id=ANY($1) AND a.code='1000' AND j.date BETWEEN $2 AND $3 GROUP BY 1`,
      [ids, from, to],
    );
    rows = [
      { name: "Opening cash and bank balance", amount: opening },
      ...flows,
    ];
    rows.push(
      {
        name: "Net change in cash",
        amount: money(flows.reduce((s, r) => s.plus(r.amount), new Decimal(0))),
        total: true,
      },
      {
        name: "Closing cash and bank balance",
        amount: money(
          flows.reduce((s, r) => s.plus(r.amount), new Decimal(opening)),
        ),
        total: true,
      },
    );
    notes.push(
      "Direct bank movement method. Financing and investing classifications use mapped GL accounts and related invoice accounts.",
    );
  } else if (title === "Trial Balance") {
    columns = [
      col("code", "Account"),
      col("name", "Description"),
      col("debit", "Debit (RM)", true),
      col("credit", "Credit (RM)", true),
    ];
    rows = ledger.map((r) => ({
      code: r.code,
      name: r.name,
      debit: money(Decimal.max(r.balance, 0)),
      credit: money(Decimal.max(new Decimal(r.balance).neg(), 0)),
    }));
    rows.push({
      code: "",
      name: "TOTAL",
      debit: money(rows.reduce((s, r) => s.plus(r.debit), new Decimal(0))),
      credit: money(rows.reduce((s, r) => s.plus(r.credit), new Decimal(0))),
      total: true,
    });
  } else if (title.includes("Ledger") || title === "Journal Listing") {
    columns = [
      col("reference", "Journal reference"),
      col("date", "Date"),
      col("code", "Account"),
      col("name", "Description"),
      col("debit", "Debit (RM)", true),
      col("credit", "Credit (RM)", true),
    ];
    rows = await query(
      "SELECT j.reference,to_char(j.date,'DD/MM/YYYY') date,a.code,a.name,l.debit,l.credit FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id WHERE l.company_id=ANY($1) AND j.date BETWEEN $2 AND $3 ORDER BY j.date,j.id",
      [ids, from, to],
    );
  } else if (title.includes("Aging")) {
    const kind = title.includes("Receivable") ? "sales" : "purchase";
    columns = [
      col("reference", "Invoice"),
      col("name", kind === "sales" ? "Customer" : "Supplier"),
      col("due", "Due date"),
      col("days", "Days overdue"),
      col("bucket", "Aging bucket"),
      col("balance", "Outstanding (RM)", true),
    ];
    rows = await query(
      `SELECT d.reference,c.name,to_char(d.due_date,'DD/MM/YYYY') due,GREATEST($3::date-d.due_date,0) days,CASE WHEN $3::date<=d.due_date THEN 'Current' WHEN $3::date-d.due_date<=30 THEN '1–30 days' WHEN $3::date-d.due_date<=60 THEN '31–60 days' WHEN $3::date-d.due_date<=90 THEN '61–90 days' WHEN $3::date-d.due_date<=120 THEN '91–120 days' ELSE '120+ days' END bucket,d.amount+d.tax_amount-COALESCE(p.paid,0) balance FROM documents d LEFT JOIN counterparties c ON c.id=d.party_id LEFT JOIN(SELECT document_id,SUM(amount) paid FROM payments WHERE date<=$3 GROUP BY document_id)p ON p.document_id=d.id WHERE d.company_id=ANY($1) AND d.kind=$2 AND d.status='Posted' AND d.date<=$3 AND d.amount+d.tax_amount>COALESCE(p.paid,0) ORDER BY d.due_date`,
      [ids, kind, to],
    );
  } else if (title === "Bank Reconciliation Report") {
    columns = [
      col("date", "Date"),
      col("description", "Statement description"),
      col("amount", "Amount (RM)", true),
      col("status", "Status"),
      col("reference", "Matched payment"),
    ];
    rows = await query(
      "SELECT to_char(b.date,'DD/MM/YYYY') date,b.description,b.amount,b.status,p.reference FROM bank_transactions b LEFT JOIN payments p ON p.id=b.payment_id WHERE b.company_id=ANY($1) AND b.date BETWEEN $2 AND $3 ORDER BY b.date",
      [ids, from, to],
    );
    notes.push(
      "Unmatched statement entries do not affect the ledger until separately authorized accounting adjustments are posted.",
    );
  } else if (
    title === "Monthly OPEX Report" ||
    title === "Departmental Expense Report"
  ) {
    columns = [
      col("month", "Month"),
      col("department", "Department"),
      col("name", "Expense account"),
      col("amount", "Amount (RM)", true),
    ];
    rows = await query(
      "SELECT to_char(j.date,'MM/YYYY') AS month,l.department,a.name,SUM(l.debit-l.credit) amount FROM journal_lines l JOIN accounts a ON a.id=l.account_id JOIN journal_entries j ON j.id=l.journal_id WHERE l.company_id=ANY($1) AND a.type='expense' AND j.date BETWEEN $2 AND $3 GROUP BY to_char(j.date,'MM/YYYY'),l.department,a.name ORDER BY month,l.department",
      [ids, from, to],
    );
  } else if (title === "Budget vs Actual Report") {
    columns = [
      col("name", "Budget"),
      col("amount", "Approved (RM)", true),
      col("actual", "Actual (RM)", true),
      col("committed", "Committed (RM)", true),
      col("remaining", "Remaining (RM)", true),
    ];
    rows = await query(
      `SELECT b.name,b.amount,COALESCE(a.actual,0) actual,COALESCE(c.committed,0) committed,b.amount-COALESCE(a.actual,0)-COALESCE(c.committed,0) remaining FROM budgets b LEFT JOIN(SELECT l.company_id,a.code,SUM(l.debit-l.credit) actual FROM journal_lines l JOIN accounts a ON a.id=l.account_id JOIN journal_entries j ON j.id=l.journal_id WHERE j.date BETWEEN $2 AND $3 GROUP BY l.company_id,a.code)a ON a.company_id=b.company_id AND a.code=b.account_code LEFT JOIN(SELECT po.company_id,po.account_code,SUM(GREATEST(po.amount-COALESCE(b.invoiced,0),0)) committed FROM documents po LEFT JOIN(SELECT company_id,(metadata->>'purchase_order_id')::int po_id,SUM(amount) invoiced FROM documents WHERE kind='purchase' AND status='Posted' AND metadata ? 'purchase_order_id' AND date<=$3 GROUP BY company_id,2)b ON b.company_id=po.company_id AND b.po_id=po.id WHERE po.kind='purchase_order' AND po.status='Approved' AND po.date BETWEEN $2 AND $3 GROUP BY po.company_id,po.account_code)c ON c.company_id=b.company_id AND c.account_code=b.account_code WHERE b.company_id=ANY($1) AND b.year=$4 AND b.status='Approved'`,
      [ids, from, to, year],
    );
  } else if (title === "Project Profitability Report") {
    columns = [
      col("code", "Project"),
      col("name", "Project name"),
      col("contract_value", "Contract (RM)", true),
      col("revenue", "Revenue (RM)", true),
      col("cost", "Direct cost (RM)", true),
      col("profit", "Gross profit (RM)", true),
    ];
    rows = await query(
      `SELECT p.code,p.name,p.contract_value,COALESCE(SUM(CASE WHEN a.type='revenue' THEN l.credit-l.debit ELSE 0 END),0) revenue,COALESCE(SUM(CASE WHEN a.type='cost' THEN l.debit-l.credit ELSE 0 END),0) cost,COALESCE(SUM(CASE WHEN a.type='revenue' THEN l.credit-l.debit WHEN a.type='cost' THEN l.credit-l.debit ELSE 0 END),0) profit FROM projects p LEFT JOIN journal_lines l ON l.project_id=p.id LEFT JOIN accounts a ON a.id=l.account_id LEFT JOIN journal_entries j ON j.id=l.journal_id WHERE p.company_id=ANY($1) AND (j.date BETWEEN $2 AND $3 OR j.id IS NULL) GROUP BY p.id ORDER BY p.code`,
      [ids, from, to],
    );
  } else if (title === "Revenue by Customer" || title === "Cost by Supplier") {
    const kind = title === "Revenue by Customer" ? "sales" : "purchase";
    columns = [
      col("name", kind === "sales" ? "Customer" : "Supplier"),
      col(
        "amount",
        kind === "sales" ? "Invoiced revenue (RM)" : "Invoiced cost (RM)",
        true,
      ),
      col("settled", "Settled (RM)", true),
    ];
    rows = await query(
      `SELECT c.name,SUM(d.amount) amount,SUM(COALESCE(p.paid,0)) settled FROM documents d JOIN counterparties c ON c.id=d.party_id LEFT JOIN(SELECT document_id,SUM(amount) paid FROM payments WHERE date<=$4 GROUP BY document_id)p ON p.document_id=d.id WHERE d.company_id=ANY($1) AND d.kind=$2 AND d.status='Posted' AND d.date BETWEEN $3 AND $4 GROUP BY c.name ORDER BY amount DESC`,
      [ids, kind, from, to],
    );
    notes.push(
      "Based on posted source invoices. Manual journal adjustments appear in the general ledger rather than this counterparty schedule.",
    );
  } else if (title === "Tax Transaction Summary") {
    columns = [
      col("reference", "Document"),
      col("name", "Classification"),
      col("rate", "Rate (%)"),
      col("amount", "Base (RM)", true),
      col("tax_amount", "Tax (RM)", true),
      col("status", "Status"),
    ];
    rows = await query(
      "SELECT d.reference,t.name,t.rate,d.amount,d.tax_amount,d.status FROM documents d JOIN tax_codes t ON t.id=d.tax_code_id WHERE d.company_id=ANY($1) AND d.date BETWEEN $2 AND $3 AND d.status='Posted' ORDER BY d.date",
      [ids, from, to],
    );
    notes.push(
      "Tax transaction support schedule; not an SST-02 statutory filing.",
    );
  } else if (
    title === "Intercompany Reconciliation Report" ||
    title === "Group Management Report"
  ) {
    columns = [
      col("reference", "Reference"),
      col("from_code", "Paying entity"),
      col("to_code", "Beneficiary"),
      col("amount", "Due from / to (RM)", true),
      col("elimination", "Elimination (RM)", true),
      col("status", "Status"),
    ];
    rows = await query(
      `SELECT i.reference,a.code from_code,b.code to_code,i.amount,CASE WHEN i.status='Posted' AND i.from_company=ANY($1) AND i.to_company=ANY($1) THEN i.amount ELSE 0 END elimination,i.status FROM intercompany_transactions i JOIN companies a ON a.id=i.from_company JOIN companies b ON b.id=i.to_company WHERE (i.from_company=ANY($1) OR i.to_company=ANY($1)) AND i.date<=$2 ORDER BY i.date`,
      [ids, to],
    );
    notes.push(
      "Matched due-from / due-to balances are eliminated in this worksheet when both companies are selected. This is a management worksheet, not a formal consolidated financial statement.",
    );
  } else if (title === "Forecast vs Actual Report") {
    columns = [
      col("name", "Forecast assumption"),
      col("month", "Assumption month"),
      col("status", "Approval status"),
      col("forecast", "Forecast (RM)", true),
      col("actual", "Actual revenue (RM)", true),
      col("variance", "Variance (RM)", true),
    ];
    const forecasts = await query(
      "SELECT id,company_id,name,status,amount,details FROM resources WHERE company_id=ANY($1) AND module='forecast'",
      [ids],
    );
    for (const r of forecasts) {
      const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(r.details.month ?? "")
        ? r.details.month
        : to.slice(0, 7);
      const actual = (
        await query(
          "SELECT COALESCE(SUM(l.credit-l.debit),0) amount FROM journal_lines l JOIN accounts a ON a.id=l.account_id JOIN journal_entries j ON j.id=l.journal_id WHERE l.company_id=$1 AND a.type='revenue' AND to_char(j.date,'YYYY-MM')=$2 AND j.date<=$3",
          [r.company_id, m, to],
        )
      )[0].amount;
      rows.push({
        name: r.name,
        month: m,
        status: r.status,
        forecast: r.amount,
        actual,
        variance: money(new Decimal(actual).minus(r.amount)),
      });
    }
    notes.push(
      "Forecast values are management assumptions. Actual revenue is the posted revenue for the matching company and assumption month, through the reporting date.",
    );
  } else {
    columns = [
      col("month", "Month"),
      col("revenue", "Revenue (RM)", true),
      col("cost", "Cost of sales (RM)", true),
      col("opex", "OPEX (RM)", true),
      col("profit", "Net profit (RM)", true),
    ];
    rows = await query(
      `SELECT to_char(j.date,'MM/YYYY') AS month,SUM(CASE WHEN a.type='revenue' THEN l.credit-l.debit ELSE 0 END) revenue,SUM(CASE WHEN a.type='cost' THEN l.debit-l.credit ELSE 0 END) cost,SUM(CASE WHEN a.type='expense' THEN l.debit-l.credit ELSE 0 END) opex,SUM(CASE WHEN a.type IN ('revenue','cost','expense') THEN l.credit-l.debit ELSE 0 END) profit FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id WHERE l.company_id=ANY($1) AND j.date BETWEEN $2 AND $3 GROUP BY to_char(j.date,'MM/YYYY') ORDER BY month`,
      [ids, from, to],
    );
  }
  if (ids.length > 1)
    notes.push(
      "Management aggregation of authorized entities; formal accounting consolidation requires policy, ownership and elimination review.",
    );
  return { title, columns, rows, notes, period: { from, to } };
}
