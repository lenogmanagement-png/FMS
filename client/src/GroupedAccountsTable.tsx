import { Fragment, useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { accountHierarchy } from "./account-hierarchy";
import { hasNonZeroMonths, nonZeroReportRows } from "./report-row-visibility";

type Category = { id: number; name: string };
type Account = { id: number; code: string; name: string; type: string; active: boolean; category_id: number | null; parent_code?: string | null; company_id?: number };

export function GroupedAccountsTable({ accounts, categories, filter, search, canEdit, onAdd, onEdit, includeUncategorized = true, tableLabel = "Chart of accounts by category", monthlyYear, showAccountDescription = true, monthlyValues, accountSubtotalLabels = {}, showParentSubtotals = false, includeZero = true, parentExpansion, onExpansionChange, columnLabels, showChildArrow = true, showLabelTotals = false }: {
  columnLabels?: string[];
  showChildArrow?: boolean;
  // Show TOTAL rows for each category and parent account even when no amounts exist (Balance Sheet).
  showLabelTotals?: boolean;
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
  // Fiscal month headings come from the server's company-specific period.
  monthlyValues?: { accounts: Record<string, (string | null)[]>; categoryTotals?: Record<string, (string | null)[]>; salesTotals: string[]; salesAdjustmentTotals: string[]; salesAndAdjustmentsTotals: string[]; costOfGoodsSoldTotals: string[]; expenseTotals: string[]; grossProfitTotals: string[]; netProfitBeforeTaxTotals: string[]; taxTotals: string[]; netProfitAfterTaxTotals: string[]; monthLabels?: string[] };
  accountSubtotalLabels?: Record<string, string>;
  showParentSubtotals?: boolean;
  includeZero?: boolean;
  // level: 1 = categories only, 2 = top-level accounts, 3+ = one more account depth each.
  parentExpansion?: { expanded: boolean; level?: number; revision: number };
  onExpansionChange?: (expanded: boolean) => void;
}) {
  // Column headings come from the server (or the selected view); default to calendar months.
  const months = monthlyYear === undefined ? [] : columnLabels ?? monthlyValues?.monthLabels ??
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map(m => `${m} ${monthlyYear}`);
  const formatAmount = (value: string) => Number(value).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // null = no figures for that column (e.g. a Balance Sheet month with no import).
  const monthlyCells = (values?: (string | null)[]) => months.map((month, index) => {
    const value = values?.[index];
    return <td key={index} className={`account-month-cell${month === "Total" ? " account-total-cell" : ""}`}
      title={value != null ? "MYR · Parent accounts include child balances" : "No figures for this period"}>
      {value != null ? formatAmount(value) : "—"}</td>;
  });
  const [collapsed, setCollapsed] = useState<Set<number | null>>(() => new Set());
  const [collapsedParents, setCollapsedParents] = useState<Set<number>>(() => new Set());
  const showValues = (values?: (string | null)[]) => includeZero || hasNonZeroMonths(values);
  useEffect(() => {
    if (!parentExpansion) return;
    const level = parentExpansion.level;
    if (level !== undefined) {
      // Collapse every parent at depth >= level - 2 so rows deeper than the level are hidden.
      const ids = new Set<number>();
      for (const category of categories) for (const { account, depth } of accountHierarchy(accounts.filter(a => a.category_id === category.id), ""))
        if (depth >= level - 2) ids.add(account.id);
      setCollapsedParents(ids);
      setCollapsed(level <= 1 ? new Set(categories.map(c => c.id)) : new Set());
      return;
    }
    setCollapsedParents(parentExpansion.expanded ? new Set() : new Set(accounts.map(a => a.id)));
    setCollapsed(new Set());
  }, [parentExpansion, accounts]);
  useEffect(() => {
    if (!onExpansionChange) return;
    const parentCodes = new Set(accounts.filter(a => a.parent_code).map(a => `${a.company_id}:${a.category_id}:${a.parent_code}`));
    const parents = accounts.filter(a => parentCodes.has(`${a.company_id}:${a.category_id}:${a.code}`));
    onExpansionChange(collapsed.size === 0 && !parents.some(a => collapsedParents.has(a.id)));
  }, [accounts, collapsed, collapsedParents, onExpansionChange]);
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
    <table className={`grouped-accounts${months.length ? " monthly-accounts" : ""}`} aria-label={tableLabel}
      style={months.length ? { minWidth: Math.max(640, 400 + months.length * 100) } : undefined}>
      <thead><tr><th>GL Code</th><th>Account name</th>
        {months.length ? months.map((month, index) => <th key={index} className={`account-month-cell${month === "Total" ? " account-total-cell" : ""}`} scope="col">{month}</th>) : <><th>Account type</th><th>Status</th></>}
        {canEdit && <th>Actions</th>}</tr></thead>
      {groups.map(category => {
        const expanded = !collapsed.has(category.id);
        const Chevron = expanded ? ChevronDown : ChevronRight;
        const allRows = accountHierarchy(accounts.filter(a =>
          (a.category_id ?? null) === category.id,
        ), search);
        const rows = includeZero || !monthlyValues ? allRows : nonZeroReportRows(allRows, monthlyValues.accounts);
        let hiddenDepth: number | null = null;
        const visibleRows = rows.filter(({ account, depth }) => {
          if (hiddenDepth !== null && depth > hiddenDepth) return false;
          hiddenDepth = collapsedParents.has(account.id) ? depth : null;
          return true;
        });
        const subtotalsAfter = new Map<number, { code: string; depth: number; label: string }[]>();
        visibleRows.forEach(({ account, depth, hasChildren }, index) => {
          const label = accountSubtotalLabels[account.code] ??
            (showParentSubtotals && hasChildren ? `${showLabelTotals ? "TOTAL" : "Total"} ${account.name}` : undefined);
          if (!label) return;
          let last = index;
          while (last + 1 < visibleRows.length && visibleRows[last + 1].depth > depth) last++;
          const lastId = visibleRows[last].account.id;
          subtotalsAfter.set(lastId, [{ code: account.code, depth, label }, ...(subtotalsAfter.get(lastId) ?? [])]);
        });
        return <tbody key={category.id ?? "uncategorized"} aria-label={category.name}>
          {monthlyValues && months.length > 0 && ["Cost of Goods Sold", "Other Income", "Expenses", "Tax"].includes(category.name) &&
            <tr className="account-section-spacer" aria-hidden="true"><td colSpan={2 + months.length + (canEdit ? 1 : 0)} /></tr>}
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
            {months.map((month, index) => <td key={index} className={`account-month-cell${month === "Total" ? " account-total-cell" : ""}`} />)}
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
              </button> : <span>{depth > 0 && showChildArrow && !months.length && <span aria-hidden="true">↳ </span>}{account.name}</span>}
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
            {monthlyValues && months.length > 0 && (subtotalsAfter.get(account.id) ?? []).filter(subtotal => showValues(monthlyValues.accounts[subtotal.code])).map(subtotal =>
              <tr key={subtotal.code} className="account-subtotal-row" data-subtotal-for={subtotal.code}>
                <th scope="row" colSpan={2} style={{ paddingLeft: 16 + subtotal.depth * 24 }}>{subtotal.label}</th>
                {monthlyCells(monthlyValues.accounts[subtotal.code])}
              </tr>)}
            {showLabelTotals && !monthlyValues && (subtotalsAfter.get(account.id) ?? []).map(subtotal =>
              <tr key={subtotal.code} className="account-subtotal-row" data-subtotal-for={subtotal.code}>
                <th scope="row" colSpan={2} style={{ paddingLeft: 16 + subtotal.depth * 24 }}>{subtotal.label}</th>
                {months.length ? monthlyCells() : <><td /><td /></>}
                {canEdit && <td />}
              </tr>)}
          </Fragment>) : <tr><td colSpan={(months.length ? 2 + months.length : 4) + (canEdit ? 1 : 0)} className="account-category-empty">
            {!includeZero && allRows.length ? "No non-zero accounts for the selected period." : search ? "No matching accounts in this category." : "No accounts in this category yet."}
          </td></tr>)}
          {showLabelTotals && showValues(monthlyValues?.categoryTotals?.[String(category.id)]) && <tr className="account-subtotal-row" data-category-total={category.name}>
            <th scope="row" colSpan={2}>TOTAL {category.name.toUpperCase()}</th>
            {months.length ? monthlyCells(monthlyValues?.categoryTotals?.[String(category.id)]) : <><td /><td /></>}
            {canEdit && <td />}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Sales" && showValues(monthlyValues.salesTotals) && <tr className="account-subtotal-row">
            <th scope="row" colSpan={2}>Total Sales</th>
            {monthlyCells(monthlyValues.salesTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Sales Adjustment" && showValues(monthlyValues.salesAdjustmentTotals) && <tr className="account-subtotal-row">
            <th scope="row" colSpan={2}>Total Sales Adjustment</th>
            {monthlyCells(monthlyValues.salesAdjustmentTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Sales Adjustment" && showValues(monthlyValues.salesAndAdjustmentsTotals) && <tr className="account-subtotal-row account-combined-total-row">
            <th scope="row" colSpan={2}>TOTAL SALES AND ADJUSTMENTS</th>
            {monthlyCells(monthlyValues.salesAndAdjustmentsTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Cost of Goods Sold" && showValues(monthlyValues.costOfGoodsSoldTotals) && <tr className="account-subtotal-row" data-category-total="cost-of-goods-sold">
            <th scope="row" colSpan={2}>TOTAL COST OF GOODS SOLD</th>
            {monthlyCells(monthlyValues.costOfGoodsSoldTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Cost of Goods Sold" && showValues(monthlyValues.grossProfitTotals) && <tr className="account-subtotal-row" data-report-total="gross-profit">
            <th scope="row" colSpan={2}>GROSS PROFIT</th>
            {monthlyCells(monthlyValues.grossProfitTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Expenses" && showValues(monthlyValues.expenseTotals) && <tr className="account-subtotal-row" data-category-total="expenses">
            <th scope="row" colSpan={2}>TOTAL EXPENSE</th>
            {monthlyCells(monthlyValues.expenseTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Expenses" && showValues(monthlyValues.netProfitBeforeTaxTotals) && <tr className="account-subtotal-row" data-report-total="net-profit-before-tax">
            <th scope="row" colSpan={2}>NET PROFIT BEFORE TAX</th>
            {monthlyCells(monthlyValues.netProfitBeforeTaxTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Tax" && showValues(monthlyValues.taxTotals) && <tr className="account-subtotal-row" data-category-total="tax">
            <th scope="row" colSpan={2}>TOTAL TAX</th>
            {monthlyCells(monthlyValues.taxTotals)}
          </tr>}
          {monthlyValues && months.length > 0 && category.name === "Tax" && showValues(monthlyValues.netProfitAfterTaxTotals) && <tr className="account-subtotal-row" data-report-total="net-profit-after-tax">
            <th scope="row" colSpan={2}>NET PROFIT AFTER TAX</th>
            {monthlyCells(monthlyValues.netProfitAfterTaxTotals)}
          </tr>}
        </tbody>;
      })}
    </table>
  </div>;
}
