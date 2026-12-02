import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { GroupedAccountsTable } from "./GroupedAccountsTable";
import { accountHierarchy } from "./account-hierarchy";

const PL_CATEGORY_IDS = [7, 8, 9, 10, 11, 12];
const BS_CATEGORY_IDS = [1, 2, 3, 4, 5, 6, 13];
import { columnsForView, customRangeError, monthParam, VIEW_OPTIONS, type MonthYear, type ProfitLossView, type ProfitLossViewMode } from "./profit-loss-view";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function MonthYearPicker({ label, value, onChange }: { label: string; value: MonthYear; onChange: (value: MonthYear) => void }) {
  return <fieldset className="profit-loss-month-picker">
    <legend>{label}</legend>
    <select aria-label={`${label} month`} value={value.month} onChange={e => onChange({ ...value, month: Number(e.target.value) })}>
      {MONTH_NAMES.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
    </select>
    <select aria-label={`${label} year`} value={value.year} onChange={e => onChange({ ...value, year: Number(e.target.value) })}>
      {Array.from({ length: 101 }, (_, i) => 2000 + i).map(y => <option key={y} value={y}>{y}</option>)}
    </select>
  </fieldset>;
}

const categoryNames = ["Sales", "Sales Adjustment", "Cost of Goods Sold", "Other Income", "Expenses", "Tax"];
const balanceSheetNames = ["Current Asset", "Non-Current Asset", "Other Assets", "Current Liability", "Non-Current Liability", "Capital", "Retained Earnings"];

async function load(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Unable to load report accounts.");
  return response.json();
}

export function ProfitLossCategories({ companyId, accountsCompanyId, year, onYearChange, fiscalYear, onFiscalYearChange, fiscalEndYear, onFiscalEndYearChange, view, onViewChange, report = "Profit and Loss" }: {
  report?: "Profit and Loss" | "Balance Sheet";
  companyId: number | "all"; accountsCompanyId?: number; year: number; onYearChange: (year: number) => void;
  fiscalYear: boolean; onFiscalYearChange: (enabled: boolean) => void;
  // Chosen fiscal year (calendar year it ends in); null = the company's current fiscal year.
  fiscalEndYear: number | null; onFiscalEndYearChange: (year: number) => void;
  view: ProfitLossView; onViewChange: (view: ProfitLossView) => void;
}) {
  const custom = view.mode === "custom";
  const rangeError = custom ? customRangeError(view) : "";
  const [includeZero, setIncludeZero] = useState(true);
  const [allExpanded, setAllExpanded] = useState(true);
  const [parentExpansion, setParentExpansion] = useState<{ expanded: boolean; level?: number; revision: number }>();
  const [level, setLevel] = useState("");
  // The fiscal year actually shown (from the server), used when none has been chosen yet.
  const [fiscalPeriod, setFiscalPeriod] = useState<{ year: number; yearEnd: string } | null>(null);
  const fiscalValue = fiscalEndYear ?? fiscalPeriod?.year;
  // Short label so it fits the control; the period line below the controls shows the exact dates.
  const fiscalOptionLabel = (endYear: number) => `FY ${endYear}`;
  // Deepest account level across the report's categories (shared chart, cached query).
  const chart = useQuery({ queryKey: ["accounts", String(accountsCompanyId ?? companyId)],
    queryFn: () => load(`/api/accounts?company=${accountsCompanyId ?? companyId}`) });
  const maxLevel = 2 + Math.max(0, ...(report === "Balance Sheet" ? BS_CATEGORY_IDS : PL_CATEGORY_IDS).flatMap(id =>
    accountHierarchy((chart.data ?? []).filter((a: any) => a.category_id === id), "").map(r => r.depth)));
  const levelLabel = (n: number) => n === 1 ? "Level 1 · Account categories" : n === 2 ? "Level 2 · Parent accounts"
    : n === maxLevel ? `Level ${n} · All accounts` : `Level ${n} · Sub-accounts`;
  return <>
    <div className="profit-loss-controls">
    <label className="field profit-loss-year"><span>View</span>
      <select aria-label="View" value={view.mode} onChange={event => onViewChange({ ...view, mode: event.target.value as ProfitLossViewMode })}>
        {VIEW_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
    {custom ? <>
      <MonthYearPicker label="From" value={view.from} onChange={from => onViewChange({ ...view, from })} />
      <MonthYearPicker label="To" value={view.to} onChange={to => onViewChange({ ...view, to })} />
    </> : <>
    {fiscalYear ? <label className="field profit-loss-year"><span>Fiscal year</span>
      <select aria-label="Fiscal year" value={fiscalValue ?? ""} disabled={fiscalValue === undefined}
        onChange={event => onFiscalEndYearChange(Number(event.target.value))}>
        {fiscalValue === undefined && <option value="">Loading…</option>}
        {Array.from({ length: 101 }, (_, index) => 2000 + index).map(value => <option key={value} value={value}>{fiscalOptionLabel(value)}</option>)}
      </select>
    </label> : <label className="field profit-loss-year"><span>Financial year</span>
      <select aria-label="Financial year" value={year} onChange={event => onYearChange(Number(event.target.value))}>
        {Array.from({ length: 101 }, (_, index) => 2000 + index).map(value => <option key={value} value={value}>{value}</option>)}
      </select>
    </label>}
    <label className="profit-loss-zero"><input type="checkbox" checked={fiscalYear}
      onChange={event => onFiscalYearChange(event.target.checked)} /> Fiscal Year</label>
    </>}
    <label className="field profit-loss-year"><span>Breakdown level</span>
      <select aria-label="Breakdown level" value={level} disabled={!chart.data} onChange={event => {
        const value = event.target.value; setLevel(value);
        if (value) setParentExpansion(previous => ({ expanded: Number(value) >= maxLevel, level: Number(value), revision: (previous?.revision ?? 0) + 1 }));
      }}>
        <option value="">Choose level…</option>
        {Array.from({ length: maxLevel }, (_, i) => i + 1).map(n => <option key={n} value={n}>{levelLabel(n)}</option>)}
      </select>
    </label>
    <button className="btn" type="button" onClick={() => { setLevel("");
      setParentExpansion(previous => ({ expanded: !allExpanded, revision: (previous?.revision ?? 0) + 1 })); }}>
      {allExpanded ? "Collapse all" : "Expand all"}
    </button>
    <label className="profit-loss-zero"><input type="checkbox" checked={includeZero}
      onChange={event => setIncludeZero(event.target.checked)} /> Include zero</label>
    </div>
    {rangeError ? <p className="profit-loss-period" role="alert">{rangeError}</p> :
    <ReportAccountCategories companyId={companyId} accountsCompanyId={accountsCompanyId} report={report}
      names={report === "Balance Sheet" ? balanceSheetNames : categoryNames} monthlyYear={year}
      fiscalYear={!custom && fiscalYear} fiscalEndYear={fiscalEndYear} onFiscalPeriod={setFiscalPeriod} view={view} includeZero={includeZero} parentExpansion={parentExpansion} onExpansionChange={setAllExpanded} />}
  </>;
}

// Budget lists the same Chart of Accounts structure as Profit and Loss (categories,
// parent/child hierarchy, breakdown level) with imported budget amounts.
export function BudgetCategories({ companyId, accountsCompanyId, year, onYearChange }: { companyId: number | "all"; accountsCompanyId?: number; year: number; onYearChange: (year: number) => void }) {
  const [allExpanded, setAllExpanded] = useState(true);
  const [parentExpansion, setParentExpansion] = useState<{ expanded: boolean; level?: number; revision: number }>();
  const [level, setLevel] = useState("");
  const chart = useQuery({ queryKey: ["accounts", String(accountsCompanyId ?? companyId)], queryFn: () => load(`/api/accounts?company=${accountsCompanyId ?? companyId}`) });
  const maxLevel = 2 + Math.max(0, ...PL_CATEGORY_IDS.flatMap(id =>
    accountHierarchy((chart.data ?? []).filter((a: any) => a.category_id === id), "").map(r => r.depth)));
  const levelLabel = (n: number) => n === 1 ? "Level 1 · Account categories" : n === 2 ? "Level 2 · Parent accounts"
    : n === maxLevel ? `Level ${n} · All accounts` : `Level ${n} · Sub-accounts`;
  return <>
    <div className="profit-loss-controls">
      <label className="field profit-loss-year"><span>Financial year</span>
        <select aria-label="Financial year" value={year} onChange={event => onYearChange(Number(event.target.value))}>
          {Array.from({ length: 101 }, (_, index) => 2000 + index).map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label className="field profit-loss-year"><span>Breakdown level</span>
        <select aria-label="Breakdown level" value={level} disabled={!chart.data} onChange={event => {
          const value = event.target.value; setLevel(value);
          if (value) setParentExpansion(previous => ({ expanded: Number(value) >= maxLevel, level: Number(value), revision: (previous?.revision ?? 0) + 1 }));
        }}>
          <option value="">Choose level…</option>
          {Array.from({ length: maxLevel }, (_, i) => i + 1).map(n => <option key={n} value={n}>{levelLabel(n)}</option>)}
        </select>
      </label>
      <button className="btn" type="button" onClick={() => { setLevel("");
        setParentExpansion(previous => ({ expanded: !allExpanded, revision: (previous?.revision ?? 0) + 1 })); }}>
        {allExpanded ? "Collapse all" : "Expand all"}
      </button>
    </div>
    <ReportAccountCategories companyId={companyId} accountsCompanyId={accountsCompanyId} report="Budget" names={categoryNames} monthlyYear={year}
      parentExpansion={parentExpansion} onExpansionChange={setAllExpanded} />
  </>;
}

// Balance Sheet uses the same controls and month columns as Profit and Loss, with
// imported month-end balances. Months without an applied import show "—".
export function BalanceSheetCategories(props: Omit<Parameters<typeof ProfitLossCategories>[0], "report">) {
  return <ProfitLossCategories {...props} report="Balance Sheet" />;
}

function ReportAccountCategories({ companyId, accountsCompanyId, report, names, monthlyYear, fiscalYear = false, fiscalEndYear = null, onFiscalPeriod, view, includeZero = true, parentExpansion, onExpansionChange, figures = true }: {
  figures?: boolean;
  view?: ProfitLossView;
  companyId: number | "all"; accountsCompanyId?: number; report: string; names: string[]; monthlyYear?: number; includeZero?: boolean;
  parentExpansion?: { expanded: boolean; revision: number }; onExpansionChange?: (expanded: boolean) => void;
  fiscalYear?: boolean; fiscalEndYear?: number | null; onFiscalPeriod?: (period: { year: number; yearEnd: string }) => void;
}) {
  const endpoint = report === "Balance Sheet" ? "balance-sheet" : report === "Budget" ? "budget" : "profit-loss";
  const monthly = useQuery({
    queryKey: [`${endpoint}-monthly`, String(companyId), view?.mode === "custom" ? `${monthParam(view.from)}..${monthParam(view.to)}` : fiscalYear ? `fiscal:${fiscalEndYear ?? "current"}` : monthlyYear],
    queryFn: () => load(`/api/${endpoint}/monthly?company=${companyId}&${view?.mode === "custom" ? `from=${monthParam(view.from)}&to=${monthParam(view.to)}`
      : fiscalYear ? `fiscalYear=true${fiscalEndYear ? `&fiscalEndYear=${fiscalEndYear}` : ""}` : `year=${monthlyYear}`}`),
    enabled: monthlyYear !== undefined && figures,
  });
  const accounts = useQuery({
    // The chart of accounts is shared, so consolidated uses one company's account list.
    queryKey: ["accounts", String(accountsCompanyId ?? companyId)],
    queryFn: () => load(`/api/accounts?company=${accountsCompanyId ?? companyId}`),
  });
  const categories = useQuery({
    queryKey: ["account-categories"],
    queryFn: () => load("/api/account-categories"),
  });
  // AutoCount's uncoded PROFIT/(LOSS) row sits under Retained Earnings (stored under an empty code).
  // Memoised: the table resets its expand/collapse state whenever the account list changes identity.
  const hasProfitLoss = report === "Balance Sheet" && figures && !!monthly.data?.accounts?.[""];
  const fiscalPeriod = fiscalYear && monthly.data?.period?.mode === "fiscal" ? monthly.data.period : null;
  useEffect(() => { if (fiscalPeriod) onFiscalPeriod?.({ year: fiscalPeriod.year, yearEnd: fiscalPeriod.yearEnd }); },
    [fiscalPeriod?.year, fiscalPeriod?.yearEnd]);
  const reportAccounts = useMemo(() => {
    const retainedEarnings = categories.data?.find((c: { name: string }) => c.name === "Retained Earnings");
    return hasProfitLoss && accounts.data && retainedEarnings
      ? [...accounts.data, { id: -1, code: "", name: "PROFIT/(LOSS)", type: "equity", active: true, category_id: retainedEarnings.id, parent_code: null }]
      : accounts.data;
  }, [hasProfitLoss, accounts.data, categories.data]);
  if (accounts.isPending || categories.isPending || (monthlyYear !== undefined && figures && monthly.isPending)) return <p role="status">Loading account categories…</p>;
  if (accounts.isError || categories.isError || (monthlyYear !== undefined && figures && monthly.isError)) return <p role="alert">{monthly.isError ? (monthly.error as Error).message : "Unable to load accounts or financial figures."} <button className="btn"
    onClick={() => { accounts.refetch(); categories.refetch(); if (monthlyYear !== undefined && figures) monthly.refetch(); }}>Retry</button></p>;
  const ordered = names.map(name => categories.data.find((c: { name: string }) => c.name === name));
  if (ordered.some(c => !c)) return <p role="alert">A required {report} category is missing from Chart of Accounts.</p>;
  // Only month headings and the period come from the server for Balance Sheet; no amounts exist yet.
  const reportData = figures ? monthly.data : undefined;
  // Balance Sheet figures are balances: a quarter or year shows its closing month, never a sum.
  const viewColumns = reportData ? columnsForView(reportData, view?.mode ?? "monthly", report === "Balance Sheet") : undefined;
  // Balance Sheet shows 0 (not "—") for months without imported figures (user request).
  const zeroFill = (values: (string | null)[]) => values.map(v => v ?? "0");
  const columns = viewColumns && report === "Balance Sheet" ? {
    ...viewColumns,
    accounts: Object.fromEntries(Object.entries(viewColumns.accounts as Record<string, (string | null)[]>).map(([code, values]) => [code, zeroFill(values)])),
    categoryTotals: Object.fromEntries(Object.entries((viewColumns.categoryTotals ?? {}) as Record<string, (string | null)[]>).map(([id, values]) => [id, zeroFill(values)])),
  } : viewColumns;
  const displayed = ordered.map(c => c.name === "Other Assets" ? { ...c, name: "Other Asset" } : c);
  return <>
    {fiscalYear && monthly.data?.period && <p className="profit-loss-period" role="status" aria-label="Fiscal year period">
      {fiscalEndYear ? "Fiscal year" : "Current fiscal year"}: <strong>{monthly.data.period.label}</strong> · Company year end: {monthly.data.period.yearEnd}
    </p>}
    {view?.mode === "custom" && monthly.data?.period && <p className="profit-loss-period" role="status" aria-label="Custom period">
      Showing <strong>{monthly.data.period.label}</strong>
    </p>}
    {/* Profit and Loss / Balance Sheet always keep a period row so the table doesn't shift when Fiscal Year is toggled. */}
    {report !== "Budget" && !fiscalYear && view?.mode !== "custom" && monthly.data?.period &&
      <p className="profit-loss-period" role="status" aria-label="Calendar year period">
        Calendar year: <strong>{monthly.data.period.label}</strong>
      </p>}
    {reportData?.importedMonths?.length > 0 && <p className="profit-loss-period" role="status" aria-label="Imported figures">
      File version: <strong>{[...new Map<number, string>(reportData.importedMonths
        .map((m: { versionId: number; versionName: string }) => [m.versionId, m.versionName])).entries()]
        .sort((a, b) => a[0] - b[0]).map(([, name]) => name).join(", ")}</strong>
    </p>}
    {report !== "Profit and Loss" && reportData && !reportData.importedMonths?.length &&
      <p role="status">No {report} figures have been imported for these months yet. Use Import {report} above to upload them.</p>}
    <GroupedAccountsTable accounts={reportAccounts} categories={displayed} filter="all" search=""
      canEdit={false} onAdd={() => {}} onEdit={() => {}} includeUncategorized={false}
      showParentSubtotals
      showLabelTotals={report === "Balance Sheet"}
      includeZero={includeZero} parentExpansion={parentExpansion} onExpansionChange={onExpansionChange}
      accountSubtotalLabels={report !== "Balance Sheet" ? {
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
      tableLabel={`${report} account categories`} monthlyYear={monthlyYear} monthlyValues={columns}
      columnLabels={figures ? undefined : [...["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map(m => `${m} ${monthlyYear}`), "Total"]}
      showAccountDescription={!["Profit and Loss", "Budget"].includes(report)} showChildArrow={false} />
  </>;
}
