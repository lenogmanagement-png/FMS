export function hasNonZeroMonths(values?: (string | null)[]) {
  // Missing data is not a zero balance.
  return !values || values.some(value => Number(value) !== 0);
}

export function nonZeroReportRows<T extends { account: { id: number; code: string }; depth: number }>(
  rows: T[], values: Record<string, (string | null)[]>,
) {
  const keep = new Set<number>();
  const path: number[] = [];
  for (const row of rows) {
    path.length = row.depth;
    path.push(row.account.id);
    if (hasNonZeroMonths(values[row.account.code])) path.forEach(id => keep.add(id));
  }
  return rows.filter(row => keep.has(row.account.id));
}
