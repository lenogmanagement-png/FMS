import { useQuery } from "@tanstack/react-query";
import { GroupedAccountsTable } from "./GroupedAccountsTable";

const categoryNames = ["Sales", "Sales Adjustment", "Cost of Goods Sold", "Other Income", "Expenses", "Tax"];
const balanceSheetNames = ["Current Asset", "Non-Current Asset", "Other Assets", "Current Liability", "Non-Current Liability", "Capital", "Retained Earnings"];

async function load(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error("Unable to load report accounts.");
  return response.json();
}

export function ProfitLossCategories({ companyId }: { companyId: number }) {
  return <ReportAccountCategories companyId={companyId} report="Profit and Loss" names={categoryNames} />;
}

export function BalanceSheetCategories({ companyId }: { companyId: number }) {
  return <ReportAccountCategories companyId={companyId} report="Balance Sheet" names={balanceSheetNames} />;
}

function ReportAccountCategories({ companyId, report, names }: { companyId: number; report: string; names: string[] }) {
  const accounts = useQuery({
    queryKey: ["accounts", String(companyId)],
    queryFn: () => load(`/api/accounts?company=${companyId}`),
  });
  const categories = useQuery({
    queryKey: ["account-categories"],
    queryFn: () => load("/api/account-categories"),
  });
  if (accounts.isPending || categories.isPending) return <p role="status">Loading account categories…</p>;
  if (accounts.isError || categories.isError) return <p role="alert">Unable to load account categories. <button className="btn"
    onClick={() => { accounts.refetch(); categories.refetch(); }}>Retry</button></p>;
  const ordered = names.map(name => categories.data.find((c: { name: string }) => c.name === name));
  if (ordered.some(c => !c)) return <p role="alert">A required {report} category is missing from Chart of Accounts.</p>;
  const displayed = ordered.map(c => c.name === "Other Assets" ? { ...c, name: "Other Asset" } : c);
  return <>
    <p>Accounts from Chart of Accounts, grouped by your {report} categories. Financial amounts are not configured yet.</p>
    <GroupedAccountsTable accounts={accounts.data} categories={displayed} filter="all" search=""
      canEdit={false} onAdd={() => {}} onEdit={() => {}} includeUncategorized={false}
      tableLabel={`${report} account categories`} />
  </>;
}
