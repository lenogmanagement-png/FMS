export type ProfitLossViewMode = "monthly" | "quarterly" | "yearly" | "custom";
export type MonthYear = { year: number; month: number };
export type ProfitLossView = { mode: ProfitLossViewMode; from: MonthYear; to: MonthYear };

export const VIEW_OPTIONS: { value: ProfitLossViewMode; label: string }[] = [
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
  { value: "custom", label: "Custom" },
];
export const MAX_CUSTOM_MONTHS = 36;
export const monthParam = (m: MonthYear) => `${m.year}-${String(m.month).padStart(2, "0")}`;
export const monthCount = (from: MonthYear, to: MonthYear) => (to.year * 12 + to.month) - (from.year * 12 + from.month) + 1;

export function customRangeError(view: ProfitLossView) {
  const count = monthCount(view.from, view.to);
  if (count < 1) return "The start month must be on or before the end month.";
  if (count > MAX_CUSTOM_MONTHS) return `Choose a range of ${MAX_CUSTOM_MONTHS} months or fewer.`;
  return "";
}

type Report = { accounts: Record<string, (string | null)[]>; monthLabels: string[]; period?: { mode: string; year: number }; [key: string]: any };

// Add money strings exactly by working in whole sen.
const add = (values: string[]) => {
  const sen = values.reduce((sum, v) => sum + BigInt(Math.round(Number(v) * 100)), 0n);
  const negative = sen < 0n;
  const abs = negative ? -sen : sen;
  return `${negative ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
};

// pointInTime: balances, so a group shows its latest month with figures instead of a sum.
function regroup<T extends Report>(data: T, groups: { label: string; indexes: number[] }[], pointInTime = false): T {
  const combine = (values: (string | null)[]) => groups.map(g => pointInTime
    ? [...g.indexes].reverse().map(i => values[i]).find(v => v != null) ?? null
    : g.indexes.every(i => values[i] === null) ? null : add(g.indexes.map(i => values[i] ?? "0")));
  const result: any = { ...data, monthLabels: groups.map(g => g.label),
    accounts: Object.fromEntries(Object.entries(data.accounts).map(([code, values]) => [code, combine(values)])) };
  for (const key of Object.keys(data)) if (key.endsWith("Totals") && Array.isArray(data[key])) result[key] = combine(data[key]);
  if (data.categoryTotals) result.categoryTotals = Object.fromEntries(Object.entries(data.categoryTotals as Record<string, (string | null)[]>)
    .map(([id, values]) => [id, combine(values)]));
  return result;
}

const shortMonth = (label: string) => label.replace(/ \d{4}$/, "");

// The server always returns one column per month; other views are sums of those columns.
export function columnsForView<T extends Report>(data: T, mode: ProfitLossViewMode, pointInTime = false): T {
  const labels = data.monthLabels;
  const all = labels.map((_, i) => i);
  const total = { label: "Total", indexes: all };
  if (mode === "quarterly") {
    return regroup(data, [...Array.from({ length: Math.ceil(labels.length / 3) }, (_, q) => {
      const indexes = all.slice(q * 3, q * 3 + 3);
      const first = labels[indexes[0]], last = labels[indexes[indexes.length - 1]];
      const sameYear = first.slice(-4) === last.slice(-4) && /^\w{3} \d{4}$/.test(first);
      return { label: `Q${q + 1} (${sameYear ? shortMonth(first) : first} – ${last})`, indexes };
    }), ...(pointInTime ? [] : [total])], pointInTime);
  }
  if (mode === "yearly") {
    const fiscal = data.period?.mode === "fiscal";
    return regroup(data, [{ label: fiscal ? `FY ${data.period!.year}` : `Year ${data.period?.year ?? labels[0].slice(-4)}`, indexes: all }], pointInTime);
  }
  // Monthly and Custom: one column per month plus a Total at the right end.
  // Balances have no meaningful sum across months, so Balance Sheet has no Total column.
  if (pointInTime) return data;
  if (labels.length > 1) return regroup(data, [...all.map(i => ({ label: labels[i], indexes: [i] })), total]);
  return data;
}
