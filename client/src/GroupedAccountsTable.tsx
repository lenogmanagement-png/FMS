import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { accountHierarchy } from "./account-hierarchy";

type Category = { id: number; name: string };
type Account = { id: number; code: string; name: string; type: string; active: boolean; category_id: number | null; parent_code?: string | null; company_id?: number };

export function GroupedAccountsTable({ accounts, categories, filter, search, canEdit, onAdd, onEdit, includeUncategorized = true, tableLabel = "Chart of accounts by category" }: {
  accounts: Account[];
  categories: Category[];
  filter: string;
  search: string;
  canEdit: boolean;
  onAdd: (id: number | null, parent?: Account) => void;
  onEdit: (account: Account) => void;
  includeUncategorized?: boolean;
  tableLabel?: string;
}) {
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
    <table className="grouped-accounts" aria-label={tableLabel}>
      <thead><tr><th>GL Code</th><th>Account name</th><th>Account type</th><th>Status</th>{canEdit && <th>Actions</th>}</tr></thead>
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
        return <tbody key={category.id ?? "uncategorized"} aria-label={category.name}>
          <tr className="account-category-row">
            <th scope="rowgroup" colSpan={4}>
              <button className="account-category-toggle" type="button"
                aria-label={`${expanded ? "Collapse" : "Expand"} ${category.name}`}
                aria-expanded={expanded}
                onClick={() => toggleCategory(category.id)}>
                <Chevron size={16} aria-hidden="true" />
                <span>{category.name} <small>({rows.length})</small></span>
              </button>
            </th>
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
          {expanded && (rows.length ? visibleRows.map(({ account, depth, hasChildren }) => <tr key={account.id}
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
              <small className="account-parent-label">
                {account.parent_code ? `Child of ${account.parent_code}` : hasChildren ? "Parent account" : "Top-level account"}
              </small>
            </td>
            <td className="capitalize">{account.type}</td>
            <td>{account.active ? "Active" : "Inactive"}</td>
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
          </tr>) : <tr><td colSpan={canEdit ? 5 : 4} className="account-category-empty">
            {search ? "No matching accounts in this category." : "No accounts in this category yet."}
          </td></tr>)}
        </tbody>;
      })}
    </table>
  </div>;
}
