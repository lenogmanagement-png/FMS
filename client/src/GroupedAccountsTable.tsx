import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { accountHierarchy } from "./account-hierarchy";

type Category = { id: number; name: string };
type Account = { id: number; code: string; name: string; type: string; active: boolean; category_id: number | null; parent_code?: string | null; company_id?: number };

export function GroupedAccountsTable({ accounts, categories, filter, search, canEdit, onAdd, onEdit, includeUncategorized = true, tableLabel = "Chart of accounts by category", monthlyYear, showAccountDescription = true, monthlyValues, accountSubtotalLabels = {}, showParentSubtotals = false }: {
  accounts: Account[];
  categories: Category[];
  filter: string;
  search: string;
  canEdit: boolean;
  onAdd: (id: number | null, parent?: Account) => void;
  onEdit: (account: Account) => void;
  includeUncategorized?: boolean;
  tableLabel?: string;
  monthlyYear?: number;
  showAccountDescription?: boolean;
  monthlyValues?: { accounts: Record<string, string[]>; salesTotals: string[]; salesAdjustmentTotals: string[]; salesAndAdjustmentsTotals: string[]; costOfGoodsSoldTotals: string[]; expenseTotals: string[]; grossProfitTotals: string[]; netProfitBeforeTaxTotals: string[]; taxTotals: string[]; netProfitAfterTaxTotals: string[] };
  accountSubtotalLabels?: Record<string, string>;
  showParentSubtotals?: boolean;
}) {
  const months = monthlyYear === undefined ? [] : ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const formatAmount = (value: string) => Number(value).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const monthlyCells = (values?: string[]) => months.map((month, index) => <td key={month} className="account-month-cell"
    title={values ? "MYR · Posted ledger · Parent accounts include child balances" : "Financial amount not configured"}>
    {values ? formatAmount(values[index]) : "—"}</td>);
  const [collapsed, setCollapsed] = useState<Set<number | null>>(() => new Set());
  const [collapsedParents, setCollapsedParents] = useState<Set<number>>(() => new Set());
  const toggleParent = (id: number) => setCollapsedParents(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const toggleCategory = (id: number | null) => setCollapsed(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const groups = [...categories, ...(includeUncategorized ? [{ id: null, name: "Uncategorized" }] : [])]
    .filter(c => filter === "all" || (c.id === null ? filter === "uncategorized" : String(c.id) === filter));
  return <div className="grouped-accounts-scroll">
    <table className={`grouped-accounts${months.length ? " monthly-accounts" : ""}`} aria-label={tableLabel}>
      <thead><tr><th>GL Code</th><th>Account name</th>
        {months.length ? months.map(month => <th key={month} className="account-month-cell" scope="col">{month} {monthlyYear}</th>) : <><th>Account type</th><th>Status</th></>}
        {canEdit && <th>Actions</th>}</tr></thead>
      {groups.map(category => {
        const expanded = !collapsed.has(category.id);
        const Chevron = expanded ? ChevronDown : ChevronRight;
        const rows = accountHierarchy(accounts.filter(a =>
          (a.category_id ?? null) === category.id,
        ), search);
        let hiddenDepth: number | null = null;
        const visibleRows = rows.filter(({ account, depth }) => {
          if (hiddenDepth !== null && depth > hiddenDepth) return false;
          hiddenDepth = collapsedParents.has(account.id) ? depth : null;
          return true;
        });
        const subtotalsAfter = new Map<number, { code: string; depth: number; label: string }[]>();
        visibleRows.forEach(({ account, depth, hasChildren }, index) => {
          const label = accountSubtotalLabels[account.code] ??
            (showParentSubtotals && hasChildren ? `Total ${account.name}` : undefined);
          if (!label) return;
          let last = index;
          while (last + 1 < visibleRows.length && visibleRows[last + 1].depth > depth) last++;
          const lastId = visibleRows[last].account.id;
          subtotalsAfter.set(lastId, [{ code: account.code, depth, label }, ...(subtotalsAfter.get(lastId) ?? [])]);
        });
        return <tbody key={category.id ?? "uncategorized"} aria-label={category.name}>
          {monthlyValues && months.length > 0 && ["Cost of Goods Sold", "Other Income", "Expenses", "Tax"].includes(category.name) &&
            <tr className="account-section-spacer" aria-hidden="true"><td colSpan={14 + (canEdit ? 1 : 0)} /></tr>}
          <tr className="account-category-row">
            <th scope="rowgroup" colSpan={months.length ? 2 : 4}>
              <button className="account-category-toggle" type="button"
                aria-label={`${expanded ? "Collapse" : "Expand"} ${category.name}`}
                aria-expanded={expanded}
                onClick={() => toggleCategory(category.id)}>
                <Chevron size={16} aria-hidden="true" />
                <span>{category.name} <small>({rows.length})</small></span>
              </button>
            </th>
            {months.map(month => <td key={month} className="account-month-cell" />)}
            {canEdit && <td><button className="btn" type="button"
              aria-label={`Add account under ${category.name}`}
              onClick={() => {
                setCollapsed(previous => {
                  const next = new Set(previous);
                  next.delete(category.id);
                  return next;
                });
                onAdd(category.id);
              }}>Add account</button></td>}
          </tr>
          {expanded && (rows.length ? visibleRows.map(({ account, depth, hasChildren }) => <Fragment key={account.id}><tr
            data-account-code={account.code} data-depth={depth}>
            <td><strong>{account.code}</strong></td>
            <td className="account-child-name" style={{ paddingLeft: 16 + depth * 24 }}>
              {hasChildren ? <button className="account-category-toggle" type="button"
                aria-label={`${collapsedParents.has(account.id) ? "Expand" : "Collapse"} account ${account.code}`}
                aria-expanded={!collapsedParents.has(account.id)}
                onClick={() => toggleParent(account.id)}>
                {collapsedParents.has(account.id) ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                <span>{account.name}</span>
              </button> : <span>{depth > 0 && <span aria-hidden="true">↳ </span>}{account.name}</span>}
              {showAccountDescription && <small className="account-parent-label">
                {account.parent_code ? `Child of ${account.parent_code}` : hasChildren ? "Parent account" : "Top-level account"}
              </small>}
            </td>
            {months.length ? monthlyCells(monthlyValues?.accounts[account.code]) : <><td className="capitalize">{account.type}</td>
            <td>{account.active ? "Active" : "Inactive"}</td></>}
            {canEdit && <td><div className="account-row-actions">
              <button className="text-link" onClick={() => onEdit(account)}>Edit account</button>
              <button className="text-link" aria-label={`Add child account under ${account.code}`}
                onClick={() => {
                  setCollapsedParents(previous => {
                    const next = new Set(previous);
                    next.delete(account.id);
                    return next;
                  });
                  onAdd(category.id, account);
                }}>Add child</button>
            </div></td>}
          </tr>
            {monthlyValues && months.length > 0 && (subtotalsAfter.get(account.id) ?? []).map(subtotal =>
              <tr key={subtotal.code} className="account-subtotal-row" data-subtotal-for={subtotal.code}>
                <th scope="row" colSpan={2} style={{ paddingLeft: 16 + subtotal.depth * 24 }}>{subtotal.label}</th>
                {monthlyCells(monthlyValues.accounts[subtotal.code])}
              </tr>)}
          </Fragment>) : <tr><td colSpan={(months.length ? 14 : 4) + (canEdit ? 1 : 0)} className="account-category-empty">
            {search ? "No matching accounts in this category." : "No accounts in this category yet."}
          </td></tr>)}
          {monthlyValues && months.length > 0 && category.name === "Sales" && <tr className="account-subtotal-row">
            <th scope="row" colSpan={2}>Total Sales</th>
            {monthlyCells(monthlyValues.salesTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Sales Adjustment" && <tr className="account-subtotal-row">
            <th scope="row" colSpan={2}>Total Sales Adjustment</th>
            {monthlyCells(monthlyValues.salesAdjustmentTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Sales Adjustment" && <tr className="account-subtotal-row account-combined-total-row">
            <th scope="row" colSpan={2}>TOTAL SALES AND ADJUSTMENTS</th>
            {monthlyCells(monthlyValues.salesAndAdjustmentsTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Cost of Goods Sold" && <tr className="account-subtotal-row" data-category-total="cost-of-goods-sold">
            <th scope="row" colSpan={2}>TOTAL COST OF GOODS SOLD</th>
            {monthlyCells(monthlyValues.costOfGoodsSoldTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Cost of Goods Sold" && <tr className="account-subtotal-row" data-report-total="gross-profit">
            <th scope="row" colSpan={2}>GROSS PROFIT</th>
            {monthlyCells(monthlyValues.grossProfitTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Expenses" && <tr className="account-subtotal-row" data-category-total="expenses">
            <th scope="row" colSpan={2}>TOTAL EXPENSE</th>
            {monthlyCells(monthlyValues.expenseTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Expenses" && <tr className="account-subtotal-row" data-report-total="net-profit-before-tax">
            <th scope="row" colSpan={2}>NET PROFIT BEFORE TAX</th>
            {monthlyCells(monthlyValues.netProfitBeforeTaxTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Tax" && <tr className="account-subtotal-row" data-category-total="tax">
            <th scope="row" colSpan={2}>TOTAL TAX</th>
            {monthlyCells(monthlyValues.taxTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Tax" && <tr className="account-subtotal-row" data-report-total="net-profit-after-tax">
            <th scope="row" colSpan={2}>NET PROFIT AFTER TAX</th>
            {monthlyCells(monthlyValues.netProfitAfterTaxTotals)}
          </tr>}
        </tbody>;
      })}
    </table>
  </div>;
}
