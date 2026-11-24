import { useQuery } from "@tanstack/react-query";
import { GroupedAccountsTable } from "./GroupedAccountsTable";

const categoryNames = ["Sales", "Sales Adjustment", "Cost of Goods Sold", "Other Income", "Expenses", "Tax"];
const balanceSheetNames = ["Current Asset", "Non-Current Asset", "Other Assets", "Current Liability", "Non-Current Liability", "Capital", "Retained Earnings"];

async function load(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error("Unable to load report accounts.");
  return response.json();
}

export function ProfitLossCategories({ companyId, year, onYearChange }: { companyId: number; year: number; onYearChange: (year: number) => void }) {
  return <>
    <label className="field profit-loss-year"><span>Financial year</span>
      <select aria-label="Financial year" value={year} onChange={event => onYearChange(Number(event.target.value))}>
        {Array.from(new Set([2025, 2026, 2027, year])).sort((a, b) => a - b).map(value => <option key={value} value={value}>{value}</option>)}
      </select>
    </label>
    <ReportAccountCategories companyId={companyId} report="Profit and Loss" names={categoryNames} monthlyYear={year} />
  </>;
}

export function BalanceSheetCategories({ companyId }: { companyId: number }) {
  return <ReportAccountCategories companyId={companyId} report="Balance Sheet" names={balanceSheetNames} />;
}

function ReportAccountCategories({ companyId, report, names, monthlyYear }: { companyId: number; report: string; names: string[]; monthlyYear?: number }) {
  const monthly = useQuery({
    queryKey: ["profit-loss-monthly", String(companyId), monthlyYear],
    queryFn: () => load(`/api/profit-loss/monthly?company=${companyId}&year=${monthlyYear}`),
    enabled: monthlyYear !== undefined,
  });
  const accounts = useQuery({
    queryKey: ["accounts", String(companyId)],
    queryFn: () => load(`/api/accounts?company=${companyId}`),
  });
  const categories = useQuery({
    queryKey: ["account-categories"],
    queryFn: () => load("/api/account-categories"),
  });
  if (accounts.isPending || categories.isPending || (monthlyYear !== undefined && monthly.isPending)) return <p role="status">Loading account categories…</p>;
  if (accounts.isError || categories.isError || (monthlyYear !== undefined && monthly.isError)) return <p role="alert">Unable to load accounts or financial figures. <button className="btn"
    onClick={() => { accounts.refetch(); categories.refetch(); if (monthlyYear !== undefined) monthly.refetch(); }}>Retry</button></p>;
  const ordered = names.map(name => categories.data.find((c: { name: string }) => c.name === name));
  if (ordered.some(c => !c)) return <p role="alert">A required {report} category is missing from Chart of Accounts.</p>;
  const displayed = ordered.map(c => c.name === "Other Assets" ? { ...c, name: "Other Asset" } : c);
  return <>
    {report !== "Profit and Loss" && <p>Accounts from Chart of Accounts, grouped by your {report} categories. Financial amounts are not configured yet.</p>}
    <GroupedAccountsTable accounts={accounts.data} categories={displayed} filter="all" search=""
      canEdit={false} onAdd={() => {}} onEdit={() => {}} includeUncategorized={false}
      showParentSubtotals={report === "Profit and Loss"}
      accountSubtotalLabels={report === "Profit and Loss" ? {
        ...(accounts.data.some((a: any) => a.code === "601-0000" && a.category_id === 9)
          ? { "601-0000": "Total Trading" } : {}),
        ...(accounts.data.some((a: any) =>
          a.code === "602-1000" && a.parent_code === "602-0000" && a.category_id === 9)
          ? { "602-1000": "Total Contracts and Wages" } : {}),
        ...(accounts.data.some((a: any) =>
        a.code === "602-2000" && a.parent_code === "602-0000" && a.category_id === 9)
          ? { "602-2000": "Total Motor Vehicle, Plant and Machinery" } : {}),
        ...(accounts.data.some((a: any) =>
          a.code === "602-3000" && a.parent_code === "602-0000" && a.category_id === 9)
          ? { "602-3000": "Total Administrative Fulfillment" } : {}),
      } : {}}
      tableLabel={`${report} account categories`} monthlyYear={monthlyYear} monthlyValues={monthly.data} showAccountDescription={report !== "Profit and Loss"} />
  </>;
}
