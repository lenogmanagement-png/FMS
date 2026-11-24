type Category = { id: number; name: string };
type Account = { id: number; code: string; name: string; type: string; active: boolean; category_id: number | null };

export function GroupedAccountsTable({ accounts, categories, filter, search, canEdit, onAdd, onEdit }: {
  accounts: Account[];
  categories: Category[];
  filter: string;
  search: string;
  canEdit: boolean;
  onAdd: (id: number | null) => void;
  onEdit: (account: Account) => void;
}) {
  const groups = [...categories, { id: null, name: "Uncategorized" }]
    .filter(c => filter === "all" || (c.id === null ? filter === "uncategorized" : String(c.id) === filter));
  return <div className="grouped-accounts-scroll">
    <table className="grouped-accounts" aria-label="Chart of accounts by category">
      <thead><tr><th>GL Code</th><th>Account name</th><th>Account type</th><th>Status</th><th>Actions</th></tr></thead>
      {groups.map(category => {
        const rows = accounts.filter(a =>
          (a.category_id ?? null) === category.id &&
          `${a.code} ${a.name}`.toLowerCase().includes(search.toLowerCase()),
        ).sort((a, b) => a.code.localeCompare(b.code));
        return <tbody key={category.id ?? "uncategorized"} aria-label={category.name}>
          <tr className="account-category-row">
            <th scope="rowgroup" colSpan={4}>
              {category.name} <small>({rows.length})</small>
            </th>
            <td>{canEdit && <button className="btn" type="button"
              aria-label={`Add account under ${category.name}`}
              onClick={() => onAdd(category.id)}>Add account</button>}</td>
          </tr>
          {rows.length ? rows.map(account => <tr key={account.id}>
            <td><strong>{account.code}</strong></td>
            <td className="account-child-name">{account.name}</td>
            <td className="capitalize">{account.type}</td>
            <td>{account.active ? "Active" : "Inactive"}</td>
            <td>{canEdit && <button className="text-link" onClick={() => onEdit(account)}>Edit account</button>}</td>
          </tr>) : <tr><td colSpan={5} className="account-category-empty">
            {search ? "No matching accounts in this category." : "No accounts in this category yet."}
          </td></tr>}
        </tbody>;
      })}
    </table>
  </div>;
}
