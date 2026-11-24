export type HierarchyAccount = {
  id: number;
  code: string;
  name: string;
  parent_code?: string | null;
  company_id?: number;
};

// Resolve codes within a company, never across companies in the group view.
export function accountHierarchy<T extends HierarchyAccount>(accounts: T[], search: string) {
  const key = (a: T, code = a.code) => `${a.company_id ?? ""}:${code}`;
  const byCode = new Map(accounts.map(a => [key(a), a]));
  const parentOf = (a: T) => a.parent_code ? byCode.get(key(a, a.parent_code)) : undefined;
  const visible = new Set<number>();
  for (const account of accounts) {
    if (!`${account.code} ${account.name}`.toLowerCase().includes(search.trim().toLowerCase())) continue;
    let current: T | undefined = account;
    const seen = new Set<number>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      visible.add(current.id);
      current = parentOf(current);
    }
  }
  const children = new Map<number, T[]>();
  const roots: T[] = [];
  for (const a of [...accounts].sort((a, b) => a.code.localeCompare(b.code))) {
    const parent = parentOf(a);
    if (parent && parent.id !== a.id) children.set(parent.id, [...(children.get(parent.id) ?? []), a]);
    else roots.push(a);
  }
  const result: { account: T; depth: number; hasChildren: boolean }[] = [];
  const visited = new Set<number>();
  function visit(a: T, depth: number) {
    if (visited.has(a.id)) return;
    visited.add(a.id);
    if (!visible.has(a.id)) return;
    result.push({ account: a, depth, hasChildren: !!children.get(a.id)?.length });
    for (const child of children.get(a.id) ?? []) visit(child, depth + 1);
  }
  roots.forEach(a => visit(a, 0));
  // Keep legacy orphaned/cyclic records visible rather than losing accounts.
  accounts.forEach(a => visit(a, 0));
  return result;
}
