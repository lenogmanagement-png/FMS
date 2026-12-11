import React, { useState, useEffect, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  LayoutDashboard,
  BookOpen,
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  Wallet,
  ChartNoAxesCombined,
  BriefcaseBusiness,
  ShoppingCart,
  Monitor,
  Coins,
  ShieldCheck,
  ArrowLeftRight,
  ChartColumn,
  ScanLine,
  ClipboardCheck,
  Database,
  Settings,
  ChevronDown,
  ChevronRight,
  Search,
  Bell,
  Plus,
  Download,
  ArrowRight,
  CalendarDays,
  Ellipsis,
  Check,
  CheckCheck,
  X,
  LogOut,
  FileText,
  TriangleAlert,
  TrendingUp,
  TrendingDown,
  Clock,
  ExternalLink,
  CheckCircle2,
  Upload,
  Lock,
  PanelLeftClose,
  Menu,
  SlidersHorizontal,
  HelpCircle,
  Mail,
  Building2,
  RefreshCw,
  Filter,
  Loader2,
  Paperclip,
  Eye,
  MoreHorizontal,
  Moon,
  Sun,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
  Cell,
  PieChart,
  Pie,
} from "recharts";
import "./style.css";
import "./brand-theme.css";
import { CompanyReportTabs } from "./CompanyReportTabs";
import { GroupedAccountsTable } from "./GroupedAccountsTable";
import { AccountImportDialog } from "./AccountImportDialog";
import { IMPORT_KINDS, ProfitLossImportDialog, type ImportKind } from "./ProfitLossImportDialog";
import { AccountResetDialog } from "./AccountResetDialog";
import { companyYearEndYear, formatCompanyYearEnd } from "./company-year-end";
import { ProfitLossCategories, BalanceSheetCategories, BudgetCategories } from "./ProfitLossCategories";
import type { ProfitLossView } from "./profit-loss-view";
import { TutorialProvider } from "./tutorial/tutorial-provider";
import { TutorialButton } from "./tutorial/tutorial-launcher";
import { registerNavigator, reportPage, takeStartPage } from "./tutorial/bridge";
import { isTutorialActive } from "./tutorial/mode";
import "./tutorial/tutorial.css";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Pseudo-company for the Profit and Loss "Consolidated" tab (never a real company id).
const CONSOLIDATED_TAB = { id: 0, name: "Consolidated (all companies)", short_name: "Consolidated" };
import Decimal from "decimal.js";
const qc = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
async function api(url: string, method = "GET", body?: any, signal?: AbortSignal) {
  const r = await fetch(url, {
    method,
    signal,
    headers:
      body instanceof FormData ? {} : { "Content-Type": "application/json" },
    body:
      body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json();
  if (!r.ok)
    throw Object.assign(new Error(d.error ?? "Request failed"), {
      details: d.errors,
    });
  return d;
}
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const add = (...v: any[]) =>
  v.reduce((s: Decimal, n: any) => s.plus(n ?? 0), new Decimal(0)).toFixed(2);
const sub = (a: any, b: any) => new Decimal(a ?? 0).minus(b ?? 0).toFixed(2);
const rm = (n: any) =>
  "RM " +
  Number(n ?? 0).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const short = (n: any) =>
  Number(n) >= 1000000
    ? (Number(n) / 1000000).toFixed(2) + "M"
    : Number(n) >= 1000
      ? (Number(n) / 1000).toFixed(0) + "k"
      : String(n);
const dt = (d: any) =>
  d
    ? new Date(d).toLocaleDateString("en-GB", { timeZone: "Asia/Kuala_Lumpur" })
    : "—";
const nav = [
  {
    title: "OVERVIEW",
    items: [["dashboard", "Executive Dashboard", LayoutDashboard]],
  },
  {
    title: "FINANCE",
    items: [
      ["finance", "Finance", Wallet],
      ["consolidated", "Consolidated Financials", ChartColumn, "finance"],
      ["profit-loss", "Profit and Loss", TrendingUp, "finance"],
      ["balance-sheet", "Balance Sheet", Landmark, "finance"],
      ["finance-budget", "Budget", ChartNoAxesCombined, "finance"],
    ],
  },
  {
    title: "ACCOUNTING & FINANCE",
    items: [
      ["ledger", "General Ledger", BookOpen],
      ["payable", "Accounts Payable", ArrowUpRight],
      ["receivable", "Accounts Receivable", ArrowDownLeft],
      ["banking", "Banking & Reconciliation", Landmark],
      ["opex", "Expenses & OPEX", Wallet],
      ["budgets", "Budgeting & Forecasting", ChartNoAxesCombined],
      ["projects", "Project Financials", BriefcaseBusiness],
      ["procurement", "Procurement & Commitments", ShoppingCart],
      ["assets", "Fixed Assets", Monitor],
      ["treasury", "Cash Flow & Treasury", Coins],
    ],
  },
  {
    title: "CONTROL & REPORTING",
    items: [
      ["tax", "Taxation & Compliance", ShieldCheck],
      ["intercompany", "Intercompany Transactions", ArrowLeftRight],
      ["reports", "Financial Reports", ChartColumn],
      ["reconciliation", "Reconciliation Centre", ScanLine],
      ["approvals", "Approval Management", ClipboardCheck],
    ],
  },
  {
    title: "WORKSPACE",
    items: [
      ["companies", "Companies", Building2],
      ["chart-accounts", "Chart of Accounts", BookOpen],
      ["master", "Master Data", Database],
      ["admin", "System Administration", Settings],
    ],
  },
];
const titles: Record<string, [string, string]> = {
  companies: ["Companies", "Your company management workspace."],
  "chart-accounts": ["Chart of Accounts", "Manage the accounts for your selected company."],
  finance: ["Finance", "Your dedicated finance workspace."],
  consolidated: ["Consolidated Financials", "Finance · Consolidated Financials"],
  "profit-loss": ["Profit and Loss", "Finance · Profit and Loss"],
  "balance-sheet": ["Balance Sheet", "Finance · Balance Sheet"],
  "finance-budget": ["Budget", "Finance · Budget"],
  dashboard: [
    "Executive Dashboard",
    "A clear view of your financial performance.",
  ],
  ledger: ["General Ledger", "Your complete accounting record, in balance."],
  payable: [
    "Accounts Payable",
    "Manage supplier invoices, payments and obligations.",
  ],
  receivable: [
    "Accounts Receivable",
    "Stay on top of billing, collections and customer balances.",
  ],
  banking: [
    "Banking & Reconciliation",
    "Connect your books to your bank statement.",
  ],
  opex: ["Expenses & OPEX", "Monitor operating expenditure and control costs."],
  budgets: [
    "Budgeting & Forecasting",
    "Plan with confidence. Track every variance.",
  ],
  projects: [
    "Project Financials",
    "From contract value to project profitability.",
  ],
  procurement: [
    "Procurement & Commitments",
    "Control purchasing before costs reach your ledger.",
  ],
  assets: [
    "Fixed Assets",
    "A clear record of the assets behind your business.",
  ],
  treasury: [
    "Cash Flow & Treasury",
    "Understand liquidity and plan your next move.",
  ],
  tax: [
    "Taxation & Compliance",
    "Company tax settings and e-Invoice readiness.",
  ],
  intercompany: [
    "Intercompany Transactions",
    "Keep related-company balances aligned.",
  ],
  reports: [
    "Financial Reports",
    "Reliable reporting, grounded in your general ledger.",
  ],
  reconciliation: [
    "Reconciliation Centre",
    "Bring every financial control into balance.",
  ],
  approvals: [
    "Approval Management",
    "Review, approve and maintain financial accountability.",
  ],
  master: [
    "Master Data Management",
    "Consistent master data for better financial operations.",
  ],
  admin: [
    "System Administration",
    "Manage your companies, access and financial controls.",
  ],
};
const reports = [
  "Profit & Loss Statement",
  "Balance Sheet",
  "Cash Flow Statement",
  "Trial Balance",
  "General Ledger Report",
  "Journal Listing",
  "Accounts Receivable Aging",
  "Accounts Payable Aging",
  "Bank Reconciliation Report",
  "Monthly OPEX Report",
  "Departmental Expense Report",
  "Budget vs Actual Report",
  "Project Profitability Report",
  "Revenue by Customer",
  "Cost by Supplier",
  "Monthly Financial Performance",
  "Tax Transaction Summary",
  "Intercompany Reconciliation Report",
  "Group Management Report",
  "Forecast vs Actual Report",
];
function App() {
  const queryClient = useQueryClient();
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("lenog-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);
  const toggleTheme = () =>
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("lenog-theme", next);
      } catch {
        /* Preference storage may be disabled. */
      }
      return next;
    });
  const [company, setCompany] = useState("1"),
    // A tutorial lesson remounts App and asks for its first page here.
    [page, setPage] = useState(() => takeStartPage() ?? "dashboard"),
    [year, setYear] = useState(2026),
    [profitLossFiscalYear, setProfitLossFiscalYear] = useState(false),
    [profitLossFiscalEndYear, setProfitLossFiscalEndYear] = useState<number | null>(null),
    [profitLossConsolidated, setProfitLossConsolidated] = useState(false),
    [balanceSheetFiscalYear, setBalanceSheetFiscalYear] = useState(false),
    [balanceSheetFiscalEndYear, setBalanceSheetFiscalEndYear] = useState<number | null>(null),
    [balanceSheetConsolidated, setBalanceSheetConsolidated] = useState(false),
    [balanceSheetView, setBalanceSheetView] = useState<ProfitLossView>(() => {
      const [y, mo] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit" }).format(new Date()).split("-").map(Number);
      return { mode: "monthly", from: { year: y, month: 1 }, to: { year: y, month: mo } };
    }),
    [profitLossView, setProfitLossView] = useState<ProfitLossView>(() => {
      const [y, mo] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit" }).format(new Date()).split("-").map(Number);
      return { mode: "monthly", from: { year: y, month: 1 }, to: { year: y, month: mo } };
    }),
    [month, setMonth] = useState(11),
    [periodOpen, setPeriodOpen] = useState(false),
    [companyOpen, setCompanyOpen] = useState(false),
    [profileOpen, setProfileOpen] = useState(false),
    [noticeOpen, setNoticeOpen] = useState(false),
    [search, setSearch] = useState(""),
    [toast, setToast] = useState<{ text: string; error?: boolean } | null>(
      null,
    ),
    [modal, setModal] = useState<any>(null),
    [detail, setDetail] = useState<any>(null),
    [mobile, setMobile] = useState(false),
    [logging, setLogging] = useState(false),
    [loginError, setLoginError] = useState(() => {
      const code = new URLSearchParams(window.location.search).get("loginError");
      return code === "fields" ? "Enter a valid email address and password." :
        code === "cookies" ? "Your browser blocked the login session. Open this app in a new tab and sign in there." :
        code === "credentials" ? "Email or password is incorrect" :
        code ? "Unable to sign in. Please try again." : "";
    }),
    [accountImportTarget, setAccountImportTarget] = useState<{ id: string; name: string } | null>(null),
    [importKind, setImportKind] = useState<ImportKind | null>(null),
    [accountResetTarget, setAccountResetTarget] = useState<{ id: string; name: string } | null>(null),
    [companyStatusBusy, setCompanyStatusBusy] = useState<number | null>(null),
    [selectedMasterTab, setMasterTab] = useState("customers"),
    [accountCategoryFilter, setAccountCategoryFilter] = useState("all"),
    [report, setReport] = useState("Profit & Loss Statement");
  const masterTab = page === "chart-accounts" ? "accounts" : selectedMasterTab;
  const config = useQuery({
    queryKey: ["config"],
    queryFn: () => api("/api/config"),
  });
  const me = useQuery({ queryKey: ["me"], queryFn: () => api("/api/me") });
  const companiesQ = useQuery({
    queryKey: ["companies", me.data?.user.id],
    queryFn: () => api("/api/companies"),
    enabled: !!me.data,
  });
  const companies = companiesQ.data ?? [],
    current = companies.find((c: any) => String(c.id) === company);
  const companyDirectoryQ = useQuery({
    queryKey: ["company-directory", me.data?.user.id],
    queryFn: () => api("/api/companies?includeDisabled=true"),
    enabled: !!me.data && page === "companies",
  });
  const scope = `company=${company}`;
  const dataScope = `${scope}&from=${year}-01-01&to=${year}-${String(month).padStart(2, "0")}-${new Date(year, month, 0).getDate()}`;
  const dash = useQuery({
    queryKey: ["dashboard", company, year, month],
    queryFn: () => api(`/api/dashboard?${scope}&year=${year}&month=${month}`),
    enabled: !!me.data,
  });
  const d = dash.data,
    k = d?.kpis ?? {};
  const docsQ = useQuery({
    queryKey: ["documents", company, year, month],
    queryFn: () => api("/api/documents?" + dataScope),
    enabled: !!me.data,
  });
  const docs: any[] = docsQ.data ?? [];
  const accountsQ = useQuery({
    queryKey: ["accounts", company],
    queryFn: () => api("/api/accounts?" + scope),
    enabled: !!me.data && company !== "all",
  });
  const accounts = accountsQ.data ?? [];
  // Reset is only available once no uploaded statement version still uses the chart.
  const resetStatusQ = useQuery<{ available: boolean; message: string | null }>({
    queryKey: ["accounts-reset-status", page],
    queryFn: () => api("/api/accounts/reset-status?" + scope),
    enabled: !!me.data && page === "chart-accounts" && company !== "all",
  });
  const categoriesQ = useQuery({
    queryKey: ["account-categories"],
    queryFn: () => api("/api/account-categories"),
    enabled: !!me.data,
  });
  const accountCategories = categoriesQ.data ?? [];
  const partiesQ = useQuery({
    queryKey: ["counterparties", company],
    queryFn: () => api("/api/counterparties?" + scope),
    enabled: !!me.data && company !== "all",
  });
  const parties = partiesQ.data ?? [];
  const projectsQ = useQuery({
    queryKey: ["projects", company],
    queryFn: () => api("/api/projects?" + scope),
    enabled: !!me.data,
  });
  const projects = projectsQ.data ?? [];
  const bankQ = useQuery({
    queryKey: ["banking", company],
    queryFn: () => api("/api/banking?" + scope),
    enabled: !!me.data && ["banking", "dashboard"].includes(page),
  });
  const budgetsQ = useQuery({
    queryKey: ["budgets", company, year, month],
    queryFn: () => api("/api/budgets?" + dataScope + "&year=" + year),
    enabled: !!me.data && ["budgets", "dashboard"].includes(page),
  });
  const ledgerQ = useQuery({
    queryKey: ["ledger", company, year, month],
    queryFn: () => api("/api/ledger?" + dataScope),
    enabled: !!me.data && ["ledger", "reports"].includes(page),
  });
  const taxQ = useQuery({
    queryKey: ["tax", company],
    queryFn: () => api("/api/tax?" + scope),
    enabled: !!me.data && company !== "all",
  });
  const resourceModule =
    (
      {
        assets: "assets",
        reconciliation: "reconciliation",
        treasury: "treasury",
        budgets: "forecast",
      } as any
    )[page] ?? page;
  const resourcesQ = useQuery({
    queryKey: ["resources", company, resourceModule],
    queryFn: () => api(`/api/resources/${resourceModule}?${scope}`),
    enabled:
      !!me.data &&
      ["assets", "reconciliation", "treasury", "budgets"].includes(page),
  });
  const interQ = useQuery({
    queryKey: ["intercompany", company],
    queryFn: () => api("/api/intercompany?" + scope),
    enabled: !!me.data && page === "intercompany",
  });
  const importsQ = useQuery({
    queryKey: ["imports", company],
    queryFn: () => api("/api/imports?" + scope),
    enabled:
      !!me.data && ["master", "opex"].includes(page) && company !== "all",
  });
  const procurementQ = useQuery({
    queryKey: ["procurement", company],
    queryFn: () => api("/api/procurement?" + scope),
    enabled: !!me.data && page === "procurement",
  });
  const auditQ = useQuery({
    queryKey: ["audit", company],
    queryFn: () => api("/api/audit?" + scope),
    enabled: !!me.data && page === "admin",
  });
  const usersQ = useQuery({
    queryKey: ["users"],
    queryFn: () => api("/api/users"),
    enabled: !!me.data && page === "admin",
  });
  const reportQ = useQuery({
    queryKey: ["report", company, report, year, month],
    queryFn: () =>
      api(
        `/api/reports?${scope}&report=${encodeURIComponent(report)}&year=${year}&month=${month}`,
      ),
    enabled: !!me.data && page === "reports",
  });
  const periodsQ = useQuery({
    queryKey: ["periods", company],
    queryFn: () => api("/api/periods?" + scope),
    enabled: !!me.data && page === "admin" && company !== "all",
  });
  useEffect(() => {
    if (docsQ.data)
      setDetail((previous: any) =>
        previous
          ? (docsQ.data.find((r: any) => r.id === previous.id) ?? previous)
          : null,
      );
  }, [docsQ.data]);
  useEffect(() => {
    if (
      companiesQ.data?.length &&
      company !== "all" &&
      !companiesQ.data.some((c: any) => String(c.id) === company)
    )
      setCompany(String(companiesQ.data[0].id));
  }, [companiesQ.data, company]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setModal({ kind: "search" });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(null), 4500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  function notify(text: string, error = false) {
    setToast({ text, error });
  }
  function refresh() {
    queryClient.invalidateQueries();
  }
  async function toggleCompanyStatus(record: any) {
    if (companyStatusBusy !== null) return;
    if (record.active && !window.confirm(`Disable ${record.name}? It will be removed from company selectors and report tabs. Its accounts and financial records will not be deleted.`)) return;
    setCompanyStatusBusy(record.id);
    try {
      await api(`/api/companies/${record.id}/status`, "PATCH", { active: !record.active });
      refresh();
      notify(`${record.name} ${record.active ? "disabled" : "enabled"}.`);
    } catch (error: any) {
      notify(error.message || "Unable to update company status.", true);
    } finally {
      setCompanyStatusBusy(null);
    }
  }
  function go(p: string) {
    setPage(p);
    setSearch("");
    setMobile(false);
  }
  // The tutorial checks which page is open and offers "Take me there".
  useEffect(() => reportPage(page), [page]);
  useEffect(() => {
    registerNavigator((p) => {
      if (titles[p]) go(p);
    });
    return () => registerNavigator(null);
  }, []);
  async function act(
    url: string,
    body: any = {},
    success = "Changes saved successfully",
  ) {
    try {
      await api(url + (url.includes("?") ? "&" : "?") + scope, "POST", body);
      refresh();
      notify(success);
      return true;
    } catch (e: any) {
      notify(e.message, true);
      return false;
    }
  }
  function exportReport(format: string, r = report) {
    window.open(
      `/api/export?${scope}&format=${format}&report=${encodeURIComponent(r)}&year=${year}&month=${month}`,
      "_blank",
    );
  }
  const canWrite = me.data?.user.role !== "auditor",
    canManageChart = ["director", "admin"].includes(me.data?.user.role ?? ""),
    group = company === "all";
  function openCreate(kind: string) {
    if (group) {
      notify("Select a legal entity to create a record.", true);
      return;
    }
    setModal({ kind });
  }
  function status(s: string) {
    return (
      <span className={"status " + s.toLowerCase().replaceAll(" ", "-")}>
        <span />
        {s}
      </span>
    );
  }
  const pending = docs.filter((x) => x.status === "Pending approval");
  const filteredDocs = (kind: string) =>
    docs.filter(
      (x) =>
        x.kind === kind &&
        `${x.reference} ${x.description} ${x.party_name ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    );
  function documentTable(rows: any[], compact = false) {
    return (
      <DataTable
        rows={rows}
        empty="No transactions found. Create your first document to get started."
        columns={[
          {
            key: "reference",
            label: "Transaction",
            render: (r: any) => (
              <button className="transaction-cell" onClick={() => setDetail(r)}>
                <span className={"doc-icon " + r.kind}>
                  <FileText size={15} />
                </span>
                <span>
                  <strong>{r.reference}</strong>
                  <small>{r.description}</small>
                </span>
              </button>
            ),
          },
          {
            key: "party_name",
            label: "Customer / Supplier",
            render: (r: any) => (
              <span className="party-name">
                {r.party_name ?? "Internal expense"}
              </span>
            ),
          },
          { key: "date", label: "Date", render: (r: any) => dt(r.date) },
          {
            key: "amount",
            label: "Amount",
            right: true,
            render: (r: any) => (
              <strong className="money">
                {rm(add(r.amount, r.tax_amount))}
              </strong>
            ),
          },
          ...(!compact
            ? [
                {
                  key: "balance",
                  label: "Outstanding",
                  right: true,
                  render: (r: any) => rm(r.status === "Posted" ? r.balance : 0),
                },
              ]
            : []),
          {
            key: "status",
            label: "Status",
            render: (r: any) => status(r.status),
          },
          {
            key: "action",
            label: "",
            render: (r: any) => (
              <button
                className="icon-btn"
                title="Open document"
                onClick={() => setDetail(r)}
              >
                <MoreHorizontal size={17} />
              </button>
            ),
          },
        ]}
        compact={compact}
      />
    );
  }
  function statCard(
    label: string,
    value: any,
    icon: any,
    change: string,
    sub: string,
    green = false,
  ) {
    const Icon = icon;
    return (
      <button
        className={"stat-card " + (green ? "featured" : "")}
        onClick={() => {
          setReport(
            label.includes("Revenue") ||
              label.includes("Profit") ||
              label.includes("Expenses")
              ? "Profit & Loss Statement"
              : "Balance Sheet",
          );
          go("reports");
        }}
      >
        <div className="stat-top">
          <span>{label}</span>
          <span className="stat-icon">
            <Icon size={18} />
          </span>
        </div>
        <div className="stat-value">{rm(value)}</div>
        <div className="stat-bottom">
          <span className="stat-change">
            <TrendingUp size={12} />
            {change}
          </span>
          <span>{sub}</span>
        </div>
      </button>
    );
  }
  const chartColors =
    theme === "dark"
      ? [
          "#067650",
          "#179ec2",
          "#a78e08",
          "#a20f9d",
          "#9370ff",
          "#b63e0b",
          "#0456d9",
          "#f13f8a",
        ]
      : [
          "#1fbf9f",
          "#137ca4",
          "#d3ad0b",
          "#ca1966",
          "#b6a0fb",
          "#966802",
          "#9142d0",
          "#fd7881",
        ];
  const overviewChart = (d?.monthly ?? []).map((r: any) => ({
    ...r,
    name: [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ][r.month - 1],
    revenue: Number(r.revenue),
    expenditure: Number(r.expenditure),
    profit: Number(sub(r.revenue, r.expenditure)),
  }));
  async function signIn(credentials?: { email: string; password: string }) {
    if (logging) return;
    setLogging(true);
    setLoginError("");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15000);
    try {
      await api(
        credentials ? "/api/auth/login" : "/api/auth/demo",
        "POST",
        credentials,
        controller.signal,
      );
      const authenticated = await api("/api/me", "GET", undefined, controller.signal);
      queryClient.setQueryData(["me"], authenticated);
    } catch (error: any) {
      setLoginError(controller.signal.aborted
        ? "Sign-in timed out. Please try again."
        : error.message || "Unable to sign in. Please try again.");
    } finally {
      window.clearTimeout(timer);
      setLogging(false);
    }
  }
  if (!me.data)
    return (
      <div className="login-page">
        <div className="login-brand">
          <Logo />
          <span>FINANCE MANAGEMENT SYSTEM</span>
        </div>
        <div className="login-card">
          <span className="eyebrow">YOUR FINANCE, CONNECTED</span>
          <h1>Welcome to LFMS</h1>
          <p>One workspace. Every company. A clearer financial picture.</p>
          <form
            action="/api/auth/login"
            method="post"
            noValidate
          >
            <Field label="Email address">
              <input
                name="email"
                type="email"
                autoComplete="username"
                defaultValue={config.data?.demo ? "director@lenog.demo" : ""}
                required
              />
            </Field>
            <Field label="Password">
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                defaultValue={config.data?.demo ? "LenogDemo2026!" : ""}
                required
              />
            </Field>
            {loginError && <p role="alert">{loginError}</p>}
            {loginError && (
              <a href="/" target="_blank" rel="noopener noreferrer">Open app in a new tab</a>
            )}
            <button className="btn primary" type="submit" disabled={logging}>
              {logging ? "Connecting…" : "Sign in to your workspace"}
              <ArrowRight size={16} />
            </button>
          </form>
          {config.data?.demo && (
            <div className="demo-note">
              <button
                type="button"
                className="btn primary"
                disabled={logging}
                onClick={() => signIn()}
              >
                Open demo workspace
              </button>
              <br />
              Demonstration access
              <br />
              director@lenog.demo · LenogDemo2026!
              <br />
              finance@lenog.demo · LenogDemo2026!
            </div>
          )}
        </div>
        {toast && <Toast {...toast} close={() => setToast(null)} />}
      </div>
    );
  return (
    <div
      className={"app-shell" + (sidebarCollapsed ? " sidebar-collapsed" : "")}
    >
      <aside className={"sidebar " + (mobile ? "show" : "")}>
        <div className="brand">
          <img src="/lenog-mark.png" alt="Lenog" className="brand-mark" />
          <div className="brand-identity">
            <strong>Lenog LFMS</strong>
            <small>Finance Management System</small>
          </div>
        </div>
        <nav>
          {nav.map((g, groupIndex) => (
            <div className="nav-group" key={g.title}>
              <div className="nav-label">
                {React.createElement(
                  [LayoutDashboard, Wallet, Wallet, ShieldCheck, Settings][groupIndex],
                  { size: 14 },
                )}
                <span>
                  {
                    [
                      "Overview",
                      "Finance",
                      "Accounting & Finance",
                      "Control & Reporting",
                      "Workspace",
                    ][groupIndex]
                  }
                </span>
                <ChevronDown size={12} />
              </div>
              {g.items.map(([id, label, Icon, parent]: any) => (
                <button
                  key={id}
                  data-tour={`nav:${id}`}
                  aria-label={label}
                  title={label}
                  className={"nav-item " + (parent ? "nav-subitem " : "") + (page === id ? "active" : "")}
                  aria-current={page === id ? "page" : undefined}
                  onClick={() => go(id)}
                >
                  <Icon size={17} strokeWidth={1.7} />
                  <span>{label}</span>
                  {id === "approvals" && pending.length > 0 ? (
                    <span className="nav-count">{pending.length}</span>
                  ) : page === id ? (
                    <span className="active-dot" />
                  ) : null}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button onClick={() => setModal({ kind: "help" })}>
            <HelpCircle size={17} />
            <span>Help & documentation</span>
            <ExternalLink size={13} />
          </button>
          <div className="sidebar-theme-row">
            <span>LFMS · Lenog</span>
            <button
              type="button"
              data-tour="theme-toggle"
              className="theme-toggle"
              onClick={toggleTheme}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            >
              {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
          <div className="system-state">
            <span />
            All systems operational <small>v1.0</small>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="top-left">
            <button
              type="button"
              className="icon-btn sidebar-toggle"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={
                sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
              }
            >
              <PanelLeftClose size={17} />
            </button>
            <button
              className="icon-btn mobile-menu"
              onClick={() => setMobile(!mobile)}
            >
              <Menu size={20} />
            </button>
            <TutorialButton />
            <div className="breadcrumb">
              Workspace
              <ChevronRight size={13} />
              {["consolidated", "profit-loss", "balance-sheet", "finance-budget"].includes(page) && <>Finance<ChevronRight size={13} /></>}
              <strong>{titles[page][0]}</strong>
            </div>
          </div>
          <div className="top-actions">
            <button
              data-tour="header-search"
              className="global-search-btn"
              onClick={() => setModal({ kind: "search" })}
              title="Search financial records (Ctrl+K)"
            >
              <Search size={16} />
              <span>Search anything…</span>
              <kbd>⌘ K</kbd>
            </button>
            <div className="company-control">
              <button
                data-tour="header-company"
                className="company-selector"
                onClick={() => setCompanyOpen(!companyOpen)}
              >
                <span className="company-initial">
                  {group ? "LG" : (current?.code ?? "LSB")}
                </span>
                <span>
                  {group
                    ? "All Companies — Group View"
                    : (current?.short_name ?? "LENOG Sdn Bhd")}
                </span>
                <ChevronDown size={13} />
              </button>
              {companyOpen && (
                <div className="dropdown company-dropdown">
                  <div className="dropdown-label">SWITCH COMPANY</div>
                  {companies.map((c: any) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setCompany(String(c.id));
                        setCompanyOpen(false);
                      }}
                    >
                      <span className="company-initial">{c.code}</span>
                      <span>
                        {c.short_name}
                        <small>{c.name}</small>
                      </span>
                      {String(c.id) === company && <Check size={16} />}
                    </button>
                  ))}
                  {["director", "admin"].includes(me.data.user.role) && (
                    <button
                      className="group-option"
                      onClick={() => {
                        setCompany("all");
                        setCompanyOpen(false);
                      }}
                    >
                      <Building2 size={18} />
                      <span>
                        All Companies — Group View
                        <small>Management aggregation</small>
                      </span>
                      {group && <Check size={16} />}
                    </button>
                  )}
                  <button
                    className="dropdown-foot"
                    onClick={() => {
                      setCompanyOpen(false);
                      openCreate("company");
                    }}
                  >
                    <Plus size={15} />
                    Add a company
                  </button>
                </div>
              )}
            </div>
            <div className="top-separator" />
            <button
              data-tour="header-notifications"
              className="icon-btn notification-btn"
              title="Notifications"
              onClick={() => setNoticeOpen(!noticeOpen)}
            >
              <Bell size={19} />
              <span />
            </button>
            <div className="profile-control">
              <button
                data-tour="header-user-menu"
                className="avatar"
                onClick={() => setProfileOpen(!profileOpen)}
                title={me.data.user.name}
              >
                <span className="avatar-initials">
                  {me.data.user.name
                    .split(" ")
                    .map((s: string) => s[0])
                    .join("")}
                </span>
                <span className="profile-name">{me.data.user.name}</span>
                <ChevronDown size={12} />
              </button>
              {profileOpen && (
                <div className="dropdown profile-dropdown">
                  <strong>{me.data.user.name}</strong>
                  <small>{me.data.user.email}</small>
                  <span className="role-tag">{me.data.user.role}</span>
                  <button
                    onClick={async () => {
                      await api("/api/auth/logout", "POST");
                      sessionStorage.setItem("lfmsLoggedOut", "true");
                      // Ends a running tutorial lesson before the queries reset.
                      window.dispatchEvent(new Event("lfms-signed-out"));
                      queryClient.clear();
                      setProfileOpen(false);
                    }}
                  >
                    <LogOut size={15} />
                    Sign out / switch user
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        {noticeOpen && (
          <div className="notification-panel">
            <div className="panel-title">
              Your notifications
              <button className="icon-btn" onClick={() => setNoticeOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <button
              onClick={() => {
                go("approvals");
                setNoticeOpen(false);
              }}
            >
              <span className="alert-icon amber">
                <Clock size={18} />
              </span>
              <span>
                <strong>{k.pending ?? 0} documents awaiting approval</strong>
                <small>Independent approval is required before posting.</small>
              </span>
              <ChevronRight size={16} />
            </button>
            <button
              onClick={() => {
                go("banking");
                setNoticeOpen(false);
              }}
            >
              <span className="alert-icon blue">
                <Landmark size={18} />
              </span>
              <span>
                <strong>{k.unmatched ?? 0} unmatched bank transactions</strong>
                <small>Review statement items in your reconciliation.</small>
              </span>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
        <main>
          <div className="page-heading">
            <div>
              <div className="page-eyebrow">
                {group
                  ? "GROUP MANAGEMENT VIEW"
                  : (current?.name ?? "LENOG GROUP")}
                <span className="live-dot" />{" "}
                {isTutorialActive() ? "TUTORIAL · DUMMY DATA" : me.data.demo ? "DEMO WORKSPACE" : "FINANCIAL WORKSPACE"}
              </div>
              <h1>{titles[page][0]}</h1>
              <p>{titles[page][1]}</p>
            </div>
            {!["finance", "consolidated", "profit-loss", "balance-sheet", "finance-budget", "companies"].includes(page) && <div className="heading-actions">
              {page === "chart-accounts" && canManageChart && <button className="btn account-reset-danger"
                disabled={group || !current || !accountsQ.isSuccess || !accounts.length || !resetStatusQ.data?.available}
                title={resetStatusQ.data?.message ?? undefined}
                onClick={() => setAccountResetTarget({ id: company, name: current.name })}>Reset</button>}
              {page === "chart-accounts" && canManageChart && <button className="btn"
                disabled={group || !current}
                onClick={() => setAccountImportTarget({ id: company, name: current.name })}>
                <Upload size={14} />Import accounts
              </button>}
              {["master", "opex"].includes(page) && canWrite && (
                <button
                  className="btn"
                  onClick={() =>
                    openCreate(
                      page === "opex" ? "payroll-import" : "master-import",
                    )
                  }
                >
                  <Upload size={14} />
                  {page === "opex" ? "Import payroll" : "Import records"}
                </button>
              )}
              <div className="period-wrap">
                <button
                  data-tour="period"
                  className="btn period-btn"
                  onClick={() => setPeriodOpen(!periodOpen)}
                >
                  <CalendarDays size={15} />
                  {
                    [
                      "Jan",
                      "Feb",
                      "Mar",
                      "Apr",
                      "May",
                      "Jun",
                      "Jul",
                      "Aug",
                      "Sep",
                      "Oct",
                      "Nov",
                      "Dec",
                    ][month - 1]
                  }{" "}
                  {year}
                  <ChevronDown size={13} />
                </button>
                {periodOpen && (
                  <div className="dropdown period-dropdown">
                    <label>
                      Financial year
                      <select
                        value={year}
                        onChange={(e) => setYear(Number(e.target.value))}
                      >
                        {[2025, 2026, 2027].map((y) => (
                          <option key={y}>{y}</option>
                        ))}
                      </select>
                    </label>
                    <div className="months-grid">
                      {[
                        "Jan",
                        "Feb",
                        "Mar",
                        "Apr",
                        "May",
                        "Jun",
                        "Jul",
                        "Aug",
                        "Sep",
                        "Oct",
                        "Nov",
                        "Dec",
                      ].map((m, i) => (
                        <button
                          className={month === i + 1 ? "selected" : ""}
                          key={m}
                          onClick={() => {
                            setMonth(i + 1);
                            setPeriodOpen(false);
                          }}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    <small>Dashboard: financial year to selected month</small>
                  </div>
                )}
              </div>
              {page === "dashboard" || page === "reports" ? (
                <button
                  className="btn"
                  onClick={() => setModal({ kind: "export" })}
                >
                  <Download size={15} />
                  Export report
                </button>
              ) : (
                canWrite && (page !== "chart-accounts" || canManageChart) && (
                  <button
                    className="btn primary"
                    onClick={() =>
                      openCreate(
                        (
                          {
                            ledger: "journal",
                            payable: "purchase",
                            receivable: "sales",
                            opex: "expense",
                            procurement: "purchase_order",
                            projects: "project",
                            budgets: "budget",
                            banking: "import",
                            tax: "tax",
                            intercompany: "intercompany",
                            "chart-accounts": "account",
                            master:
                              masterTab === "customers"
                                ? "customer"
                                : masterTab === "suppliers"
                                  ? "supplier"
                                  : masterTab === "accounts"
                                    ? "account"
                                    : "company",
                            admin: "company",
                          } as any
                        )[page] ?? "resource",
                      )
                    }
                  >
                    <Plus size={16} />
                    {page === "chart-accounts" ? "Add account" : page === "banking"
                      ? "Import statement"
                      : page === "ledger"
                        ? "New journal"
                        : page === "payable"
                          ? "New supplier invoice"
                          : page === "receivable"
                            ? "Create invoice"
                            : page === "opex"
                              ? "New expense"
                              : page === "projects"
                                ? "New project"
                                : page === "budgets"
                                  ? "New budget"
                                  : page === "tax"
                                    ? "Add tax code"
                                    : "Create new"}
                  </button>
                )
              )}
            </div>}
          </div>
          {dash.isError && (
            <div className="banner warning">
              {(dash.error as Error).message}
            </div>
          )}
          {page === "companies" && (
            <section className="panel" aria-label="Companies workspace">
              <div className="panel-heading">
                <div><h2>Companies</h2><p>All enabled and disabled companies you have access to.</p></div>
                {["director", "admin"].includes(me.data.user.role) && (
                  <button className="btn primary" onClick={() => openCreate("company")}><Plus size={14} />Create company</button>
                )}
              </div>
              {companyDirectoryQ.isPending ? <p role="status">Loading companies…</p> :
                companyDirectoryQ.isError ? <p role="alert">Unable to load companies. <button className="btn" onClick={() => companyDirectoryQ.refetch()}>Retry</button></p> :
                <DataTable rows={companyDirectoryQ.data ?? []} noPagination empty="No companies created yet" columns={[
                  { key: "code", label: "Code" },
                  { key: "name", label: "Registered company name" },
                  { key: "short_name", label: "Short name" },
                  { key: "ssm", label: "Registration number", render: (c: any) => c.ssm || "—" },
                  { key: "year_end", label: "Financial year end", render: (c: any) => formatCompanyYearEnd(c.year_end, undefined, c.year_end_year) },
                  { key: "active", label: "Status", render: (c: any) => c.active ? "Enabled" : "Disabled" },
                  { key: "actions", label: "Actions", render: (c: any) =>
                    ["director", "admin"].includes(me.data.user.role) ? <div className="account-row-actions">
                      <button className="btn" disabled={companyStatusBusy !== null} onClick={() => setModal({ kind: "company-edit", record: c })}>Edit</button>
                      <button className="btn" disabled={companyStatusBusy !== null} onClick={() => toggleCompanyStatus(c)}>
                        {companyStatusBusy === c.id ? "Saving…" : c.active ? "Disable" : "Enable"}
                      </button>
                    </div> : <span>Read only</span> },
                ]} />}
            </section>
          )}
          {page === "finance" && (
            <section className="panel" aria-label="Finance workspace">
              <div className="empty-state">
                <Wallet size={30} />
                <strong>Finance sub-modules</strong>
                <p>Select a sub-module to open its workspace.</p>
                <button className="btn primary" onClick={() => go("consolidated")}>
                  <ChartColumn size={16} /> Consolidated Financials <ArrowRight size={16} />
                </button>
                <button className="btn primary" onClick={() => go("profit-loss")}>
                  <TrendingUp size={16} /> Profit and Loss <ArrowRight size={16} />
                </button>
                <button className="btn primary" onClick={() => go("balance-sheet")}>
                  <Landmark size={16} /> Balance Sheet <ArrowRight size={16} />
                </button>
                <button className="btn primary" onClick={() => go("finance-budget")}>
                  <ChartNoAxesCombined size={16} /> Budget <ArrowRight size={16} />
                </button>
              </div>
            </section>
          )}
          {page === "consolidated" && (
            <section className="panel" aria-label="Consolidated Financials workspace">
              <div className="empty-state">
                <ChartColumn size={30} />
                <strong>No reports configured yet</strong>
                <p>This sub-module is ready for your consolidated financial reporting requirements.</p>
                <button className="btn" onClick={() => go("finance")}>Back to Finance</button>
              </div>
            </section>
          )}
          {page === "profit-loss" && me.data.user.role !== "auditor" && companies.length > 0 && (
            <div className="profit-loss-import-bar">
              <button className="btn primary" type="button" onClick={() => setImportKind("profit_loss")}>
                <Upload size={14} />Import Profit and Loss
              </button>
            </div>
          )}
          {page === "profit-loss" && (
            <section className="panel" aria-label="Profit and Loss workspace">
              {companiesQ.isPending ? <p role="status">Loading companies…</p> :
                companiesQ.isError ? <p role="alert">Unable to load company tabs.</p> :
                <CompanyReportTabs companies={companies} report="Profit and Loss" showCompanyTitle={false} variant="pill"
                  leadingTab={companies.length > 1 ? CONSOLIDATED_TAB : undefined}
                  selected={profitLossConsolidated && companies.length > 1 ? String(CONSOLIDATED_TAB.id) : company}
                  onSelect={id => { if (id === String(CONSOLIDATED_TAB.id)) setProfitLossConsolidated(true); else { setProfitLossConsolidated(false); setCompany(id); } }}
                  renderContent={selectedCompany => <ProfitLossCategories key={selectedCompany.id}
                    companyId={selectedCompany.id === CONSOLIDATED_TAB.id ? "all" : selectedCompany.id} accountsCompanyId={companies[0]?.id}
                    year={year} onYearChange={setYear}
                    fiscalYear={profitLossFiscalYear} onFiscalYearChange={setProfitLossFiscalYear}
                    fiscalEndYear={profitLossFiscalEndYear} onFiscalEndYearChange={setProfitLossFiscalEndYear}
                    view={profitLossView} onViewChange={setProfitLossView} />} />}
              <button className="btn" onClick={() => go("finance")}>Back to Finance</button>
            </section>
          )}
          {page === "balance-sheet" && me.data.user.role !== "auditor" && companies.length > 0 && (
            <div className="profit-loss-import-bar">
              <button className="btn primary" type="button" onClick={() => setImportKind("balance_sheet")}>
                <Upload size={14} />Import Balance Sheet
              </button>
            </div>
          )}
          {page === "balance-sheet" && (
            <section className="panel" aria-label="Balance Sheet workspace">
              {companiesQ.isPending ? <p role="status">Loading companies…</p> :
                companiesQ.isError ? <p role="alert">Unable to load company tabs.</p> :
                <CompanyReportTabs companies={companies} report="Balance Sheet" showCompanyTitle={false} variant="pill"
                  leadingTab={companies.length > 1 ? CONSOLIDATED_TAB : undefined}
                  selected={balanceSheetConsolidated && companies.length > 1 ? String(CONSOLIDATED_TAB.id) : company}
                  onSelect={id => { if (id === String(CONSOLIDATED_TAB.id)) setBalanceSheetConsolidated(true); else { setBalanceSheetConsolidated(false); setCompany(id); } }}
                  renderContent={selectedCompany => <BalanceSheetCategories key={selectedCompany.id}
                    companyId={selectedCompany.id === CONSOLIDATED_TAB.id ? "all" : selectedCompany.id} accountsCompanyId={companies[0]?.id}
                    year={year} onYearChange={setYear}
                    fiscalYear={balanceSheetFiscalYear} onFiscalYearChange={setBalanceSheetFiscalYear}
                    fiscalEndYear={balanceSheetFiscalEndYear} onFiscalEndYearChange={setBalanceSheetFiscalEndYear}
                    view={balanceSheetView} onViewChange={setBalanceSheetView} />} />}
              <button className="btn" onClick={() => go("finance")}>Back to Finance</button>
            </section>
          )}
          {page === "finance-budget" && ["director", "admin"].includes(me.data.user.role) && companies.length > 0 && (
            <div className="profit-loss-import-bar">
              <button className="btn primary" type="button" onClick={() => setImportKind("budget")}>
                <Upload size={14} />Import Budget
              </button>
            </div>
          )}
          {page === "finance-budget" && (
            <section className="panel" aria-label="Budget workspace">
              {/* Budget is one consolidated budget for all companies, so there are no company tabs. */}
              {companiesQ.isPending ? <p role="status">Loading companies…</p> :
                companiesQ.isError ? <p role="alert">Unable to load companies.</p> :
                !companies.length ? <p role="status">No companies available.</p> :
                <>
                  <p className="profit-loss-period" aria-label="Budget scope">Consolidated budget · all companies</p>
                  <BudgetCategories companyId="all" accountsCompanyId={companies[0].id} year={year} onYearChange={setYear} />
                </>}
              <button className="btn" onClick={() => go("finance")}>Back to Finance</button>
            </section>
          )}
          {page === "dashboard" && (
            <>
              <div className="overview-toolbar">
                <div className="section-tabs">
                  <button className="selected">Financial overview</button>
                  <button onClick={() => go("projects")}>
                    Project performance
                  </button>
                  <button onClick={() => go("treasury")}>Cash flow</button>
                </div>
                <div className="updated">
                  <span />
                  Live ledger data
                  <RefreshCw size={12} onClick={refresh} />
                </div>
              </div>
              <div className="kpi-grid">
                {statCard(
                  "Total Revenue",
                  k.revenue,
                  ChartColumn,
                  "YTD",
                  "posted revenue",
                  true,
                )}
                {statCard(
                  "Total Expenses",
                  k.totalExpenses ?? add(k.cost, k.opex),
                  Wallet,
                  "YTD",
                  "cost of sales & OPEX",
                )}
                {statCard(
                  "Net Profit Before Tax",
                  k.netProfit,
                  TrendingUp,
                  `${Number(k.revenue) ? ((Number(k.netProfit) / Number(k.revenue)) * 100).toFixed(1) : "0"}%`,
                  "net profit margin",
                )}
                {statCard(
                  "Cash & Bank Balance",
                  k.cash,
                  Landmark,
                  "Live",
                  "posted bank balance",
                )}
              </div>
              <div className="secondary-kpis">
                <button onClick={() => go("receivable")}>
                  <span className="mini-icon blue">
                    <ArrowDownLeft size={18} />
                  </span>
                  <div>
                    <span>Accounts Receivable</span>
                    <strong>{rm(k.ar)}</strong>
                  </div>
                  <ChevronRight size={15} />
                </button>
                <button onClick={() => go("payable")}>
                  <span className="mini-icon amber">
                    <ArrowUpRight size={18} />
                  </span>
                  <div>
                    <span>Accounts Payable</span>
                    <strong>{rm(k.ap)}</strong>
                  </div>
                  <ChevronRight size={15} />
                </button>
                <button onClick={() => go("reports")}>
                  <span className="mini-icon green">
                    <ChartNoAxesCombined size={18} />
                  </span>
                  <div>
                    <span>Gross Profit Margin</span>
                    <strong>
                      {k.grossMargin ?? "0"}
                      <small>%</small>
                    </strong>
                  </div>
                  <span className="sub-badge">{rm(k.grossProfit)}</span>
                </button>
                <button onClick={() => go("budgets")}>
                  <span className="mini-icon purple">
                    <BriefcaseBusiness size={18} />
                  </span>
                  <div>
                    <span>Budget Utilisation</span>
                    <strong>
                      {k.budgetUtilization ?? "0"}
                      <small>%</small>
                    </strong>
                  </div>
                  <div className="tiny-progress">
                    <span
                      style={{
                        width:
                          Math.min(Number(k.budgetUtilization ?? 0), 100) + "%",
                      }}
                    />
                  </div>
                </button>
              </div>
              <details className="financial-indicators">
                <summary>
                  <span>
                    <ChartNoAxesCombined size={14} />
                    Additional financial indicators
                  </span>
                  <ChevronDown size={13} />
                </summary>
                <div className="indicator-grid">
                  {[
                    ["Cost of Sales", k.cost],
                    ["Gross Profit", k.grossProfit],
                    ["Total OPEX", k.opex],
                    ["EBITDA", k.ebitda],
                    ["Net Profit After Recorded Tax", k.netAfterTax],
                    ["Net Operating Cash Flow", k.operatingCashFlow],
                    ["Working Capital", k.workingCapital],
                  ].map(([label, value]) => (
                    <button
                      key={label}
                      onClick={() => {
                        setReport(
                          String(label).includes("Cash Flow")
                            ? "Cash Flow Statement"
                            : String(label).includes("Capital")
                              ? "Balance Sheet"
                              : "Profit & Loss Statement",
                        );
                        go("reports");
                      }}
                    >
                      <span>{label}</span>
                      <strong>{rm(value)}</strong>
                    </button>
                  ))}
                </div>
                <p>
                  Tax figures reflect recorded tax expense only; they do not
                  calculate final corporate income tax.
                </p>
              </details>
              <div className="charts-row">
                <section className="panel revenue-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Revenue vs Expenditure</h2>
                      <p>Your monthly financial performance at a glance</p>
                    </div>
                    <button
                      className="small-select"
                      onClick={() => setPeriodOpen(!periodOpen)}
                    >
                      Monthly
                      <ChevronDown size={13} />
                    </button>
                  </div>
                  <div className="chart-legend">
                    <span>
                      <i style={{ background: "var(--lf-series-1)" }} />
                      Revenue
                    </span>
                    <span>
                      <i style={{ background: "var(--lf-series-2)" }} />
                      Expenditure
                    </span>
                    <small>All amounts in MYR</small>
                  </div>
                  <div className="revenue-chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={overviewChart}
                        margin={{ top: 15, right: 10, bottom: 0, left: 0 }}
                        onClick={() => {
                          setReport("Profit & Loss Statement");
                          go("reports");
                        }}
                      >
                        <defs>
                          <linearGradient
                            id="revFill"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="var(--lf-series-1)"
                              stopOpacity={0.16}
                            />
                            <stop
                              offset="100%"
                              stopColor="var(--lf-series-1)"
                              stopOpacity={0}
                            />
                          </linearGradient>
                          <linearGradient
                            id="expFill"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="var(--lf-series-2)"
                              stopOpacity={0.13}
                            />
                            <stop
                              offset="100%"
                              stopColor="var(--lf-series-2)"
                              stopOpacity={0}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          strokeDasharray="3 4"
                          vertical={false}
                          stroke="var(--lf-grid)"
                        />
                        <XAxis
                          dataKey="name"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 11, fill: "var(--lf-muted)" }}
                          dy={10}
                        />
                        <YAxis
                          tickFormatter={(v) =>
                            v === 0 ? "0" : `${v / 1000}k`
                          }
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 10, fill: "var(--lf-muted)" }}
                          width={48}
                        />
                        <Tooltip content={<ChartTooltip />} />
                        <Area
                          type="monotone"
                          dataKey="revenue"
                          name="Revenue"
                          stroke="var(--lf-series-1)"
                          strokeWidth={2.7}
                          fill="url(#revFill)"
                          activeDot={{ r: 5 }}
                        />
                        <Area
                          type="monotone"
                          dataKey="expenditure"
                          name="Expenditure"
                          stroke="var(--lf-series-2)"
                          strokeWidth={2}
                          fill="url(#expFill)"
                          activeDot={{ r: 4 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="chart-footer">
                    <span>
                      <span className="footer-dot" />
                      Revenue and expenditure from posted ledger entries
                    </span>
                    <button
                      onClick={() => {
                        setReport("Profit & Loss Statement");
                        go("reports");
                      }}
                    >
                      View financial report
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </section>
                <section className="panel opex-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>OPEX Breakdown</h2>
                      <p>Where your operating costs go</p>
                    </div>
                    <button className="icon-btn" onClick={() => go("opex")}>
                      <MoreHorizontal size={19} />
                    </button>
                  </div>
                  <div className="donut-wrap">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={(d?.distribution ?? []).map((r: any) => ({
                            ...r,
                            amount: Number(r.amount),
                          }))}
                          dataKey="amount"
                          innerRadius="71%"
                          outerRadius="96%"
                          paddingAngle={2}
                          stroke="none"
                          startAngle={90}
                          endAngle={-270}
                          onClick={() => go("opex")}
                        >
                          {(d?.distribution ?? []).map((_: any, i: number) => (
                            <Cell
                              key={i}
                              fill={chartColors[i % chartColors.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip content={<ChartTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="donut-center">
                      <span>Total OPEX</span>
                      <strong>{rm(k.opex)}</strong>
                      <small>Year to date</small>
                    </div>
                  </div>
                  <div className="opex-legend">
                    {(d?.distribution ?? [])
                      .slice(0, 4)
                      .map((r: any, i: number) => (
                        <button key={r.code} onClick={() => go("opex")}>
                          <i style={{ background: chartColors[i] }} />
                          <span>
                            {r.name
                              .replace(" & telecommunications", "")
                              .replace(
                                "IT & software subscriptions",
                                "IT & software",
                              )}
                          </span>
                          <strong>
                            {Number(k.opex)
                              ? (
                                  (Number(r.amount) / Number(k.opex)) *
                                  100
                                ).toFixed(1)
                              : 0}
                            %
                          </strong>
                        </button>
                      ))}
                  </div>
                  <button className="panel-link" onClick={() => go("opex")}>
                    Explore operating expenses
                    <ArrowRight size={14} />
                  </button>
                </section>
              </div>
              <section className="attention-strip">
                <span className="attention-heading">
                  <span className="attention-dot" />
                  <strong>Needs your attention</strong>
                </span>
                <button data-tour="attention-approvals" onClick={() => go("approvals")}>
                  <span className="count-badge amber">{k.pending ?? 0}</span>
                  Pending approvals
                  <ChevronRight size={14} />
                </button>
                <button onClick={() => go("receivable")}>
                  <span className="count-badge red">
                    {
                      docs.filter(
                        (x) =>
                          x.kind === "sales" &&
                          x.status === "Posted" &&
                          Number(x.balance) > 0 &&
                          new Date(x.due_date) < new Date(),
                      ).length
                    }
                  </span>
                  Overdue invoices
                  <ChevronRight size={14} />
                </button>
                <button onClick={() => go("banking")}>
                  <span className="count-badge blue">{k.unmatched ?? 0}</span>
                  Unreconciled transactions
                  <ChevronRight size={14} />
                </button>
              </section>
              <div className="bottom-row">
                <section className="panel transactions-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Recent Transactions</h2>
                      <p>The latest movements across your business</p>
                    </div>
                    <button className="text-link" onClick={() => go("ledger")}>
                      View all transactions
                      <ArrowRight size={14} />
                    </button>
                  </div>
                  <div className="table-tools">
                    <div className="table-tabs">
                      <button className="active">
                        All transactions <span>{docs.length}</span>
                      </button>
                      <button onClick={() => go("receivable")}>Receipts</button>
                      <button onClick={() => go("payable")}>Payments</button>
                    </div>
                    <button
                      className="icon-btn"
                      title="Filter transactions"
                      onClick={() => {
                        go("ledger");
                      }}
                    >
                      <SlidersHorizontal size={16} />
                    </button>
                  </div>
                  {documentTable(docs.slice(0, 5), true)}
                </section>
                <section className="panel quick-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Quick Actions</h2>
                      <p>Keep your finances moving</p>
                    </div>
                  </div>
                  {[
                    ["sales", "Create an invoice", "Bill a customer", FileText],
                    [
                      "purchase",
                      "Record supplier invoice",
                      "Manage a new payable",
                      ArrowUpRight,
                    ],
                    [
                      "expense",
                      "Record an expense",
                      "Capture operating costs",
                      Wallet,
                    ],
                    [
                      "journal",
                      "Create a journal",
                      "Post an accounting entry",
                      BookOpen,
                    ],
                  ].map(([kind, title, sub, Icon]: any) => (
                    <button
                      className="quick-action"
                      key={kind}
                      onClick={() => openCreate(kind)}
                    >
                      <span>
                        <Icon size={18} />
                      </span>
                      <div>
                        <strong>{title}</strong>
                        <small>{sub}</small>
                      </div>
                      <Plus size={15} />
                    </button>
                  ))}
                  <div className="quick-footer">
                    <ShieldCheck size={15} />
                    Every transaction. Fully traceable.
                  </div>
                </section>
              </div>
              <div className="dashboard-foot">
                <span>
                  <Lock size={12} />
                  Company-isolated accounting · MYR reporting
                </span>
                <span>Financial clarity. Better decisions.</span>
              </div>
            </>
          )}
          {[
            "receivable",
            "payable",
            "opex",
            "procurement",
            "approvals",
          ].includes(page) && (
            <>
              <div className="kpi-grid three">
                {(page === "approvals"
                  ? [
                      ["Awaiting approval", pending.length],
                      ["Pending value", add(...pending.map((r) => r.amount))],
                      [
                        "Approved, ready to post",
                        docs.filter(
                          (x) =>
                            x.status === "Approved" &&
                            x.kind !== "purchase_order",
                        ).length,
                      ],
                    ]
                  : page === "procurement"
                    ? [
                        [
                          "Approved commitments",
                          add(
                            ...(procurementQ.data ?? [])
                              .filter((r: any) => r.status === "Approved")
                              .map((r: any) => r.committed),
                          ),
                        ],
                        [
                          "Purchase orders",
                          filteredDocs("purchase_order").length,
                        ],
                        [
                          "Open purchase orders",
                          filteredDocs("purchase_order").filter(
                            (x) => x.status === "Approved",
                          ).length,
                        ],
                      ]
                    : [
                        [
                          "Total " +
                            (page === "receivable"
                              ? "receivable"
                              : page === "payable"
                                ? "payable"
                                : "OPEX"),
                          page === "receivable"
                            ? k.ar
                            : page === "payable"
                              ? k.ap
                              : k.opex,
                        ],
                        [
                          "Posted documents",
                          filteredDocs(
                            page === "receivable"
                              ? "sales"
                              : page === "payable"
                                ? "purchase"
                                : "expense",
                          ).filter((x) => x.status === "Posted").length,
                        ],
                        [
                          "Awaiting approval",
                          filteredDocs(
                            page === "receivable"
                              ? "sales"
                              : page === "payable"
                                ? "purchase"
                                : "expense",
                          ).filter((x) => x.status === "Pending approval")
                            .length,
                        ],
                      ]
                ).map(([label, value], i) => (
                  <div className="simple-stat" key={String(label)}>
                    <span>{label}</span>
                    <strong>
                      {(i === 0 && page !== "approvals") ||
                      (i === 1 && page === "approvals")
                        ? rm(value)
                        : value}
                    </strong>
                    <small>
                      <span className="live-dot" />
                      Live company records
                    </small>
                  </div>
                ))}
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>
                      {page === "approvals"
                        ? "Approval inbox"
                        : page === "procurement"
                          ? "Purchase orders"
                          : page === "opex"
                            ? "Operating expenses"
                            : "Invoice register"}
                    </h2>
                    <p>
                      {page === "approvals"
                        ? "Creation and approval rights are separated."
                        : page === "procurement"
                          ? "Approved orders reserve commitments without posting expenses."
                          : "Track each document from draft to settlement."}
                    </p>
                  </div>
                  <SearchBox value={search} change={setSearch} />
                </div>
                {page === "procurement" ? (
                  <DataTable
                    rows={procurementQ.data ?? []}
                    columns={[
                      {
                        key: "reference",
                        label: "Purchase order",
                        render: (r) => (
                          <button
                            className="text-link"
                            onClick={() =>
                              setDetail(docs.find((d) => d.id === r.id))
                            }
                          >
                            {r.reference}
                          </button>
                        ),
                      },
                      { key: "supplier", label: "Supplier" },
                      {
                        key: "amount",
                        label: "PO value",
                        right: true,
                        render: (r) => rm(r.amount),
                      },
                      {
                        key: "received",
                        label: "Received",
                        right: true,
                        render: (r) => rm(r.received),
                      },
                      {
                        key: "invoiced",
                        label: "Invoiced",
                        right: true,
                        render: (r) => rm(r.invoiced),
                      },
                      {
                        key: "committed",
                        label: "Open commitment",
                        right: true,
                        render: (r) => rm(r.committed),
                      },
                      {
                        key: "action",
                        label: "",
                        render: (r) =>
                          r.status === "Approved" ? (
                            <button
                              className="btn small"
                              onClick={() =>
                                setModal({ kind: "receive", record: r })
                              }
                            >
                              Receive service
                            </button>
                          ) : (
                            <button
                              className="text-link"
                              onClick={() =>
                                setDetail(docs.find((d) => d.id === r.id))
                              }
                            >
                              Review
                            </button>
                          ),
                      },
                    ]}
                  />
                ) : (
                  documentTable(
                    page === "approvals"
                      ? docs.filter(
                          (x) =>
                            ["Pending approval", "Approved"].includes(
                              x.status,
                            ) && x.kind !== "purchase_order",
                        )
                      : filteredDocs(
                          page === "receivable"
                            ? "sales"
                            : page === "payable"
                              ? "purchase"
                              : page === "procurement"
                                ? "purchase_order"
                                : "expense",
                        ),
                  )
                )}
              </section>
            </>
          )}
          {page === "ledger" && (
            <>
              <div className="banner">
                <ShieldCheck size={18} />
                <span>
                  <strong>Balanced by design.</strong> Posted entries are
                  immutable. Corrections use controlled reversals.
                </span>
                <span className="banner-tag">Double-entry accounting</span>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Posted journal entries</h2>
                    <p>All debits and credits in the selected company</p>
                  </div>
                  <SearchBox value={search} change={setSearch} />
                </div>
                <DataTable
                  rows={(ledgerQ.data ?? []).filter((r: any) =>
                    (r.reference + r.name + r.description)
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )}
                  columns={[
                    {
                      key: "reference",
                      label: "Journal reference",
                      render: (r) => <strong>{r.reference}</strong>,
                    },
                    { key: "date", label: "Date", render: (r) => dt(r.date) },
                    {
                      key: "name",
                      label: "GL Account",
                      render: (r) => (
                        <span>
                          {r.code} · {r.name}
                          <small className="muted block">{r.description}</small>
                        </span>
                      ),
                    },
                    {
                      key: "debit",
                      label: "Debit",
                      right: true,
                      render: (r) => rm(r.debit),
                    },
                    {
                      key: "credit",
                      label: "Credit",
                      right: true,
                      render: (r) => rm(r.credit),
                    },
                    {
                      key: "action",
                      label: "",
                      render: (r) => (
                        <button
                          className="text-link"
                          onClick={() =>
                            setModal({ kind: "reverse", record: r })
                          }
                        >
                          Reverse
                        </button>
                      ),
                    },
                  ]}
                />
              </section>
              <section className="panel margin-top">
                <div className="panel-heading">
                  <h2>Draft and approved journals</h2>
                </div>
                {documentTable(filteredDocs("journal"))}
              </section>
            </>
          )}
          {page === "banking" && (
            <>
              <div className="bank-grid">
                {(bankQ.data?.banks ?? []).map((b: any) => (
                  <div className="bank-card" key={b.id}>
                    <div>
                      <Landmark size={23} />
                      <span>MYR ACCOUNT</span>
                    </div>
                    <h3>{b.name}</h3>
                    <p>
                      {current?.name ?? "Group bank account"} ·{" "}
                      {b.masked_number}
                    </p>
                    <strong>{rm(b.balance)}</strong>
                    <small>GL account {b.account_code} · Posted balance</small>
                  </div>
                ))}
                <div className="recon-summary">
                  <span className="eyebrow">RECONCILIATION STATUS</span>
                  <h3>
                    {bankQ.data?.transactions.filter(
                      (b: any) => b.status !== "Unmatched",
                    ).length ?? 0}{" "}
                    of {bankQ.data?.transactions.length ?? 0} items matched
                  </h3>
                  <p>
                    Match every statement entry to an existing posted receipt or
                    payment.
                  </p>
                  <button
                    className="btn"
                    onClick={() =>
                      act(
                        "/api/banking/lock",
                        {},
                        "Reconciliation approved and locked",
                      )
                    }
                  >
                    <Lock size={14} />
                    Approve & lock
                  </button>
                </div>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Bank statement transactions</h2>
                    <p>
                      Statement imports never create accounting entries
                      automatically.
                    </p>
                  </div>
                  <button className="btn" onClick={() => openCreate("import")}>
                    <Upload size={15} />
                    Import statement
                  </button>
                </div>
                <DataTable
                  rows={bankQ.data?.transactions ?? []}
                  columns={[
                    { key: "date", label: "Date", render: (r) => dt(r.date) },
                    {
                      key: "description",
                      label: "Description",
                      render: (r) => <strong>{r.description}</strong>,
                    },
                    {
                      key: "amount",
                      label: "Amount",
                      right: true,
                      render: (r) => (
                        <span
                          className={
                            Number(r.amount) < 0 ? "negative" : "positive"
                          }
                        >
                          {rm(r.amount)}
                        </span>
                      ),
                    },
                    {
                      key: "status",
                      label: "Status",
                      render: (r) => status(r.status),
                    },
                    {
                      key: "action",
                      label: "",
                      render: (r) =>
                        r.status === "Unmatched" ? (
                          <button
                            className="btn small"
                            onClick={() =>
                              setModal({ kind: "match", record: r })
                            }
                          >
                            Find match
                            <ArrowLeftRight size={13} />
                          </button>
                        ) : (
                          <span className="muted">
                            {r.payment_reference ?? "—"}
                          </span>
                        ),
                    },
                  ]}
                />
              </section>
            </>
          )}
          {page === "projects" && (
            <div className="project-grid">
              {projects.map((p: any) => (
                <section className="panel project-card" key={p.id}>
                  <div className="project-top">
                    <span className="project-icon">
                      <BriefcaseBusiness size={22} />
                    </span>
                    {status(p.status)}
                  </div>
                  <small className="eyebrow">{p.code}</small>
                  <h2>{p.name}</h2>
                  <p>{p.customer || "Customer not assigned"}</p>
                  <div className="project-metric">
                    <span>Contract value</span>
                    <strong>{rm(p.contract_value)}</strong>
                  </div>
                  <div className="project-progress">
                    <span
                      style={{
                        width:
                          Math.min(
                            (Number(p.invoiced) / Number(p.contract_value)) *
                              100,
                            100,
                          ) + "%",
                      }}
                    />
                  </div>
                  <div className="project-metrics">
                    <div>
                      <span>Recognised revenue</span>
                      <strong>{rm(p.revenue)}</strong>
                    </div>
                    <div>
                      <span>Direct costs</span>
                      <strong>{rm(p.cost)}</strong>
                    </div>
                    <div>
                      <span>Gross profit</span>
                      <strong className="positive">
                        {rm(sub(p.revenue, p.cost))}
                      </strong>
                    </div>
                    <div>
                      <span>Committed costs</span>
                      <strong>{rm(p.committed)}</strong>
                    </div>
                    <div>
                      <span>Collected</span>
                      <strong>{rm(p.collected)}</strong>
                    </div>
                    <div>
                      <span>Forecast to complete</span>
                      <strong>{rm(p.forecast_cost)}</strong>
                    </div>
                    <div>
                      <span>Invoiced value</span>
                      <strong>{rm(p.invoiced)}</strong>
                    </div>
                    <div>
                      <span>Estimated profit at completion</span>
                      <strong>
                        {rm(
                          sub(sub(p.contract_value, p.cost), p.forecast_cost),
                        )}
                      </strong>
                    </div>
                  </div>
                  <div className="project-foot">
                    <span className="avatar small-avatar">
                      {p.manager
                        ?.split(" ")
                        .map((s: string) => s[0])
                        .join("")}
                    </span>
                    {p.manager}
                    {canWrite && (
                      <button
                        className="text-link"
                        onClick={() =>
                          setModal({ kind: "project-edit", record: p })
                        }
                      >
                        Edit
                      </button>
                    )}
                    <button
                      className="text-link"
                      onClick={() => {
                        setReport("Project Profitability Report");
                        go("reports");
                      }}
                    >
                      Report
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </section>
              ))}
            </div>
          )}
          {page === "budgets" && (
            <>
              <div className="kpi-grid three">
                <div className="simple-stat">
                  <span>Approved annual budget</span>
                  <strong>{rm(k.budget)}</strong>
                  <small>Financial year {year}</small>
                </div>
                <div className="simple-stat">
                  <span>Actual operating expenditure</span>
                  <strong>{rm(k.opex)}</strong>
                  <small>Posted ledger entries</small>
                </div>
                <div className="simple-stat">
                  <span>Budget remaining</span>
                  <strong>{rm(sub(k.budget, k.opex))}</strong>
                  <small>{k.budgetUtilization}% utilised</small>
                </div>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Budget vs Actual</h2>
                    <p>Account-level annual budget monitoring</p>
                  </div>
                  <button className="btn" onClick={() => openCreate("budget")}>
                    <Plus size={15} />
                    Add budget
                  </button>
                </div>
                <DataTable
                  rows={budgetsQ.data ?? []}
                  columns={[
                    {
                      key: "name",
                      label: "Budget category",
                      render: (r) => <strong>{r.name}</strong>,
                    },
                    { key: "year", label: "Year" },
                    {
                      key: "amount",
                      label: "Budget",
                      right: true,
                      render: (r) => rm(r.amount),
                    },
                    {
                      key: "actual",
                      label: "Actual",
                      right: true,
                      render: (r) => rm(r.actual),
                    },
                    {
                      key: "committed",
                      label: "Committed",
                      right: true,
                      render: (r) => rm(r.committed),
                    },
                    {
                      key: "remaining",
                      label: "Variance",
                      right: true,
                      render: (r) => (
                        <span
                          className={
                            Number(r.remaining) < 0 ? "negative" : "positive"
                          }
                        >
                          {rm(r.remaining)}
                        </span>
                      ),
                    },
                    {
                      key: "utilization",
                      label: "Utilisation",
                      render: (r) => (
                        <div className="budget-progress">
                          <div className="project-progress">
                            <span
                              style={{
                                width:
                                  Math.min(
                                    (Number(r.actual) / Number(r.amount)) * 100,
                                    100,
                                  ) + "%",
                              }}
                            />
                          </div>
                          <small>
                            {(
                              (Number(r.actual) / Number(r.amount)) *
                              100
                            ).toFixed(1)}
                            %
                          </small>
                        </div>
                      ),
                    },
                    {
                      key: "status",
                      label: "Approval",
                      render: (r) =>
                        r.status === "Draft" ? (
                          <button
                            className="btn small"
                            onClick={() =>
                              act(
                                `/api/budgets/${r.id}/approve`,
                                {},
                                "Budget approved",
                              )
                            }
                          >
                            Approve budget
                          </button>
                        ) : (
                          status(r.status)
                        ),
                    },
                  ]}
                />
              </section>
              <ResourcePanel
                title="Forecast scenarios"
                data={resourcesQ.data ?? []}
                onAdd={() => openCreate("resource")}
                onTransition={(r: any) =>
                  setModal({ kind: "transition", record: r })
                }
              />
            </>
          )}
          {page === "treasury" && (
            <>
              <div className="kpi-grid three">
                <div className="simple-stat">
                  <span>Cash available</span>
                  <strong>{rm(k.cash)}</strong>
                  <small>Current posted bank balances</small>
                </div>
                <div className="simple-stat">
                  <span>Receivable inflows</span>
                  <strong>{rm(k.ar)}</strong>
                  <small>Outstanding invoice exposure</small>
                </div>
                <div className="simple-stat">
                  <span>Payable outflows</span>
                  <strong>{rm(k.ap)}</strong>
                  <small>Outstanding supplier obligations</small>
                </div>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Cash movement trend</h2>
                    <p>
                      Posted bank movements; projections require approved
                      assumptions.
                    </p>
                  </div>
                </div>
                <div className="treasury-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={(d?.monthly ?? []).map((m: any) => ({
                        name: [
                          "Jan",
                          "Feb",
                          "Mar",
                          "Apr",
                          "May",
                          "Jun",
                          "Jul",
                          "Aug",
                          "Sep",
                          "Oct",
                          "Nov",
                          "Dec",
                        ][m.month - 1],
                        amount: Number(m.cash_flow),
                      }))}
                    >
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} />
                      <YAxis
                        tickFormatter={(v) => short(v)}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<ChartTooltip />} />
                      <Bar
                        dataKey="amount"
                        fill="var(--lf-series-1)"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={32}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
              <ResourcePanel
                title="Bank facilities & financing"
                data={resourcesQ.data ?? []}
                onAdd={() => openCreate("resource")}
                onTransition={(r: any) =>
                  setModal({ kind: "transition", record: r })
                }
              />
            </>
          )}
          {["assets", "reconciliation"].includes(page) && (
            <>
              <div className="banner">
                <ShieldCheck size={18} />
                <span>
                  {page === "assets"
                    ? "Asset records are maintained separately from GL postings. Capitalisation and depreciation must be reviewed through journals."
                    : "Prepare, review, verify, approve and lock each reconciliation with a complete audit history."}
                </span>
              </div>
              <ResourcePanel
                title={
                  page === "assets"
                    ? "Fixed asset register"
                    : "Reconciliation workspace"
                }
                data={resourcesQ.data ?? []}
                onAdd={() => openCreate("resource")}
                onTransition={(r: any) =>
                  setModal({ kind: "transition", record: r })
                }
                onAsset={
                  page === "assets"
                    ? (r: any, action: string) =>
                        setModal({ kind: "asset-action", record: r, action })
                    : undefined
                }
              />
            </>
          )}
          {page === "tax" && (
            <>
              <div className="integration-card">
                <div className="integration-logo">
                  my<span>invois</span>
                </div>
                <div>
                  <div className="integration-title">
                    <h2>LHDN MyInvois</h2>
                    <span className="status draft">
                      <span />
                      Not Connected
                    </span>
                  </div>
                  <p>
                    Local invoices have not been validated by LHDN. Live
                    submission is disabled.
                  </p>
                  <div className="integration-meta">
                    <span>
                      <ShieldCheck size={13} />
                      Sandbox first
                    </span>
                    <span>
                      <Lock size={13} />
                      Credentials required
                    </span>
                    <a
                      href="https://sdk.myinvois.hasil.gov.my/einvoicingapi/"
                      target="_blank"
                    >
                      Official API documentation
                      <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
                <button
                  className="btn"
                  onClick={() => setModal({ kind: "integration" })}
                >
                  Integration details
                  <ArrowRight size={15} />
                </button>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Effective-dated tax classifications</h2>
                    <p>
                      Rates and applicability require review by your company’s
                      tax adviser.
                    </p>
                  </div>
                </div>
                <DataTable
                  rows={taxQ.data?.codes ?? []}
                  columns={[
                    {
                      key: "code",
                      label: "Code",
                      render: (r) => <strong>{r.code}</strong>,
                    },
                    { key: "name", label: "Tax classification" },
                    {
                      key: "rate",
                      label: "Rate",
                      render: (r) => Number(r.rate).toFixed(2) + "%",
                    },
                    {
                      key: "effective_from",
                      label: "Effective from",
                      render: (r) => dt(r.effective_from),
                    },
                    { key: "classification", label: "Treatment / scope" },
                    {
                      key: "reviewed",
                      label: "Review",
                      render: (r) =>
                        status(r.reviewed ? "Reviewed" : "Review required"),
                    },
                  ]}
                />
              </section>
              <div className="source-note">
                Reference sources:{" "}
                <a
                  href="https://mysst.customs.gov.my/service-tax-policy/"
                  target="_blank"
                >
                  Royal Malaysian Customs — SST policies{" "}
                  <ExternalLink size={11} />
                </a>
                <a href="https://sdk.myinvois.hasil.gov.my/" target="_blank">
                  LHDN MyInvois SDK <ExternalLink size={11} />
                </a>
              </div>
            </>
          )}
          {page === "intercompany" && (
            <>
              <div className="banner">
                <ArrowLeftRight size={18} />
                <span>
                  <strong>
                    Two entities. Two approvals. Balanced ledgers.
                  </strong>{" "}
                  Both companies must approve before corresponding entries post
                  atomically.
                </span>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Intercompany register</h2>
                    <p>Expense payments on behalf of another entity</p>
                  </div>
                </div>
                <DataTable
                  rows={interQ.data ?? []}
                  empty="No intercompany requests yet."
                  columns={[
                    {
                      key: "reference",
                      label: "Reference",
                      render: (r) => <strong>{r.reference}</strong>,
                    },
                    { key: "description", label: "Description" },
                    { key: "from_code", label: "Paying entity" },
                    { key: "to_code", label: "Beneficiary entity" },
                    {
                      key: "amount",
                      label: "Amount",
                      right: true,
                      render: (r) => rm(r.amount),
                    },
                    {
                      key: "status",
                      label: "Status",
                      render: (r) => status(r.status),
                    },
                    {
                      key: "action",
                      label: "",
                      render: (r) =>
                        r.status !== "Posted" && !group ? (
                          <button
                            className="btn small"
                            onClick={() =>
                              act(
                                `/api/intercompany/${r.id}/approve`,
                                {},
                                "Company approval recorded",
                              )
                            }
                          >
                            Approve for {current?.code}
                          </button>
                        ) : (
                          <CheckCheck size={17} />
                        ),
                    },
                  ]}
                />
              </section>
              {group && (
                <div className="banner margin-top">
                  <TriangleAlert size={18} />
                  <span>
                    Group management aggregation is available. Formal
                    consolidation and elimination worksheets require further
                    implementation and accountant review.
                  </span>
                </div>
              )}
            </>
          )}
          {page === "reports" && (
            <div className="report-layout">
              <section className="panel report-list">
                <div className="panel-heading">
                  <h2>Report library</h2>
                </div>
                {reports.map((r, i) => (
                  <button
                    className={report === r ? "active" : ""}
                    key={r}
                    onClick={() => setReport(r)}
                  >
                    <FileText size={15} />
                    <span>{r}</span>
                    {report === r && <ChevronRight size={14} />}
                  </button>
                ))}
              </section>
              <section className="panel report-preview">
                <div className="panel-heading">
                  <div>
                    <h2>{report}</h2>
                    <p>
                      {group ? "Group management aggregation" : current?.name} ·{" "}
                      {year} · MYR
                    </p>
                  </div>
                  <button
                    className="btn"
                    onClick={() => setModal({ kind: "export" })}
                  >
                    <Download size={15} />
                    Download
                  </button>
                </div>
                <div className="statement-brand">
                  <Logo />
                  <span>
                    {current?.name ?? "LENOG GROUP OF COMPANIES"}
                    <small>
                      {report}
                      <br />
                      For the period ended{" "}
                      {new Date(year, month, 0).toLocaleDateString("en-GB")} ·
                      Accrual basis
                    </small>
                  </span>
                  <strong>MYR (RM)</strong>
                </div>
                <DataTable
                  noPagination
                  rows={reportQ.data?.rows ?? []}
                  columns={(reportQ.data?.columns ?? []).map((c: any) => ({
                    key: c.key,
                    label: c.label,
                    right: c.money,
                    render: (r: any) =>
                      c.money ? (
                        r[c.key] === null ? (
                          ""
                        ) : (
                          <span className={r.total ? "report-total" : ""}>
                            {rm(r[c.key])}
                          </span>
                        )
                      ) : (
                        <span
                          className={
                            r.section
                              ? "report-section"
                              : r.total
                                ? "report-total"
                                : ""
                          }
                        >
                          {r[c.key]}
                        </span>
                      ),
                  }))}
                />
                {reportQ.data?.notes?.map((n: string, i: number) => (
                  <div className="report-note" key={i}>
                    {n}
                  </div>
                ))}
                <div className="statement-note">
                  {me.data.demo ? "FICTIONAL DEMONSTRATION DATA · " : ""}
                  Prepared {dt(new Date())} · Ledger-derived report
                  {group
                    ? " · Management aggregation, before eliminations"
                    : ""}
                </div>
              </section>
            </div>
          )}
          {["master", "chart-accounts"].includes(page) && (
            <>
              {page === "master" && <div className="section-tabs standalone">
                {["customers", "suppliers", "accounts", "companies"].map(
                  (t) => (
                    <button
                      className={masterTab === t ? "selected" : ""}
                      onClick={() => setMasterTab(t)}
                      key={t}
                    >
                      {t.charAt(0).toUpperCase() + t.slice(1)}
                    </button>
                  ),
                )}
              </div>}
              {page === "chart-accounts" && group && <p role="status">Select a company to view its chart of accounts.</p>}
              {page === "chart-accounts" && accountsQ.isFetching && !group && <p role="status">Loading accounts…</p>}
              {page === "chart-accounts" && accountsQ.isError && <p role="alert">Unable to load accounts. <button className="btn" onClick={() => accountsQ.refetch()}>Retry</button></p>}
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>
                      {masterTab === "accounts"
                        ? "Chart of accounts"
                        : masterTab === "companies"
                          ? "Legal entity profiles"
                          : masterTab === "customers"
                            ? "Customer directory"
                            : "Supplier directory"}
                    </h2>
                    <p>
                      {masterTab === "accounts" ? "Universal Chart of Accounts · Shared with all existing and future companies. Changes apply everywhere; financial figures remain separate." : "Company-scoped records, consistent across financial workflows"}
                    </p>
                  </div>
                  <SearchBox value={search} change={setSearch} />
                </div>
                {masterTab === "companies" ? (
                  <DataTable
                    rows={companies}
                    columns={[
                      {
                        key: "code",
                        label: "Code",
                        render: (r) => (
                          <span className="company-initial">{r.code}</span>
                        ),
                      },
                      {
                        key: "name",
                        label: "Registered name",
                        render: (r) => <strong>{r.name}</strong>,
                      },
                      {
                        key: "ssm",
                        label: "SSM",
                        render: (r) => r.ssm || "Unverified",
                      },
                      { key: "year_end", label: "Year end", render: (r) => formatCompanyYearEnd(r.year_end, undefined, r.year_end_year) },
                      {
                        key: "action",
                        label: "",
                        render: (r) => (
                          <button
                            className="text-link"
                            onClick={() =>
                              setModal({ kind: "company-edit", record: r })
                            }
                          >
                            Edit profile
                            <ArrowRight size={13} />
                          </button>
                        ),
                      },
                    ]}
                  />
                ) : masterTab === "accounts" ? (
                  <>
                  <Field label="Filter by category">
                    <select value={accountCategoryFilter} onChange={e => setAccountCategoryFilter(e.target.value)}>
                      <option value="all">All categories</option>
                      <option value="uncategorized">Uncategorized</option>
                      {accountCategories.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                  {categoriesQ.isPending ? <p role="status">Loading categories…</p> :
                    categoriesQ.isError ? <p role="alert">Unable to load categories. <button className="btn" onClick={() => categoriesQ.refetch()}>Retry</button></p> :
                    <GroupedAccountsTable accounts={accounts} categories={accountCategories}
                      filter={accountCategoryFilter} search={search}
                      canEdit={canManageChart && !group && accountsQ.isSuccess}
                      onAdd={(categoryId, parentAccount) => setModal({ kind: "account", categoryId, parentAccount })}
                      onEdit={record => setModal({ kind: "account-edit", record })} />}
                  </>
                ) : (
                  <DataTable
                    rows={parties.filter(
                      (r: any) =>
                        r.kind ===
                          (masterTab === "customers"
                            ? "customer"
                            : "supplier") &&
                        r.name.toLowerCase().includes(search.toLowerCase()),
                    )}
                    columns={[
                      {
                        key: "code",
                        label: "Code",
                        render: (r) => <strong>{r.code}</strong>,
                      },
                      { key: "name", label: "Registered name" },
                      {
                        key: "email",
                        label: "Email",
                        render: (r) => r.email || "—",
                      },
                      {
                        key: "terms",
                        label: "Payment terms",
                        render: (r) => r.terms + " days",
                      },
                      {
                        key: "active",
                        label: "Status",
                        render: (r) => status(r.active ? "Active" : "Inactive"),
                      },
                      {
                        key: "action",
                        label: "",
                        render: (r) => (
                          <button
                            className="text-link"
                            onClick={() =>
                              setModal({ kind: "counterparty-edit", record: r })
                            }
                          >
                            Edit profile
                          </button>
                        ),
                      },
                    ]}
                  />
                )}
              </section>
            </>
          )}
          {["master", "opex"].includes(page) && (
            <section className="panel margin-top">
              <div className="panel-heading">
                <div>
                  <h2>Import history</h2>
                  <p>
                    Roll back unposted imports without changing legitimate
                    records.
                  </p>
                </div>
              </div>
              <DataTable
                rows={importsQ.data ?? []}
                empty="No data imports yet."
                columns={[
                  {
                    key: "filename",
                    label: "Source file",
                    render: (r) => <strong>{r.filename}</strong>,
                  },
                  { key: "module", label: "Record type" },
                  { key: "record_count", label: "Rows" },
                  {
                    key: "created_at",
                    label: "Imported",
                    render: (r) => dt(r.created_at),
                  },
                  {
                    key: "status",
                    label: "Status",
                    render: (r) => status(r.status),
                  },
                  {
                    key: "action",
                    label: "",
                    render: (r) =>
                      r.status === "Imported" ? (
                        <button
                          className="text-link"
                          onClick={() =>
                            act(
                              `/api/imports/${r.id}/rollback`,
                              {},
                              "Unposted import rolled back",
                            )
                          }
                        >
                          Roll back import
                        </button>
                      ) : null,
                  },
                ]}
              />
            </section>
          )}
          {page === "admin" && (
            <>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Company access & users</h2>
                    <p>Permissions apply to every backend request.</p>
                  </div>
                  <button className="btn" onClick={() => openCreate("user")}>
                    <Plus size={14} />
                    Add user
                  </button>
                </div>
                <DataTable
                  rows={usersQ.data ?? []}
                  columns={[
                    {
                      key: "name",
                      label: "User",
                      render: (r) => (
                        <strong>
                          {r.name}
                          <small className="block muted">{r.email}</small>
                        </strong>
                      ),
                    },
                    {
                      key: "role",
                      label: "Role",
                      render: (r) => <span className="role-tag">{r.role}</span>,
                    },
                    {
                      key: "companies",
                      label: "Company access",
                      render: (r) => (
                        <div className="access-tags">
                          {companies.map((c: any) => (
                            <button
                              key={c.id}
                              className={
                                r.companies.includes(c.id) ? "granted" : ""
                              }
                              title="Toggle company access"
                              onClick={async () => {
                                try {
                                  await api(
                                    `/api/users/${r.id}/access?company=${c.id}`,
                                    "POST",
                                    { allowed: !r.companies.includes(c.id) },
                                  );
                                  refresh();
                                  notify("User company access updated");
                                } catch (e: any) {
                                  notify(e.message, true);
                                }
                              }}
                            >
                              {r.companies.includes(c.id) && (
                                <Check size={11} />
                              )}{" "}
                              {c.code}
                            </button>
                          ))}
                        </div>
                      ),
                    },
                  ]}
                />
              </section>
              <section className="panel margin-top">
                <div className="panel-heading">
                  <div>
                    <h2>Accounting period control</h2>
                    <p>
                      Locked periods reject new postings, including automated
                      transactions.
                    </p>
                  </div>
                  <button
                    className="btn"
                    onClick={() => setModal({ kind: "period" })}
                  >
                    <Lock size={14} />
                    Manage period lock
                  </button>
                </div>
                <DataTable
                  rows={periodsQ.data ?? []}
                  empty="No accounting periods have been locked."
                  columns={[
                    { key: "month", label: "Accounting month" },
                    {
                      key: "locked",
                      label: "Status",
                      render: (r) => status(r.locked ? "Locked" : "Open"),
                    },
                  ]}
                />
              </section>
              <section className="panel margin-top">
                <div className="panel-heading">
                  <div>
                    <h2>Financial audit trail</h2>
                    <p>Permission changes and financial actions</p>
                  </div>
                </div>
                <DataTable
                  rows={auditQ.data ?? []}
                  columns={[
                    {
                      key: "created_at",
                      label: "Date",
                      render: (r) =>
                        new Date(r.created_at).toLocaleString("en-GB", {
                          timeZone: "Asia/Kuala_Lumpur",
                        }),
                    },
                    { key: "user_name", label: "User" },
                    {
                      key: "action",
                      label: "Action",
                      render: (r) => <strong>{r.action}</strong>,
                    },
                    { key: "entity", label: "Record type" },
                    { key: "entity_id", label: "Record reference" },
                  ]}
                />
              </section>
            </>
          )}
          {page === "admin" && me.data.demo && (
            <section className="panel margin-top demo-controls">
              <div>
                <h2>Demonstration workspace controls</h2>
                <p>
                  Archive demonstration companies from the selector. Ledger
                  history stays intact; production companies are untouched.
                </p>
              </div>
              <button
                className="btn"
                onClick={() =>
                  act("/api/demo/archive", {}, "Demonstration company archived")
                }
              >
                Archive selected demo company
              </button>
              <button
                className="btn"
                onClick={() =>
                  act(
                    "/api/demo/restore",
                    {},
                    "Assigned demonstration companies restored",
                  )
                }
              >
                Restore demo companies
              </button>
            </section>
          )}
          <footer className="app-footer">
            <span>© {year} LENOG Group of Companies</span>
            <span>
              All amounts in Malaysian Ringgit (MYR)
              <span className="footer-divider">|</span>Asia/Kuala_Lumpur
            </span>
          </footer>
        </main>
      </div>
      {detail && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => e.target === e.currentTarget && setDetail(null)}
        >
          <div className="modal document-modal">
            <div className="modal-heading">
              <div>
                <span className="eyebrow">FINANCIAL DOCUMENT</span>
                <h2>{detail.reference}</h2>
              </div>
              <button className="icon-btn" onClick={() => setDetail(null)}>
                <X size={21} />
              </button>
            </div>
            <div className="document-status">
              {status(detail.status)}
              <span>
                {detail.kind === "sales"
                  ? "Customer invoice"
                  : detail.kind === "purchase"
                    ? "Supplier invoice"
                    : detail.kind === "purchase_order"
                      ? "Purchase order"
                      : detail.kind === "journal"
                        ? "General journal"
                        : "Operating expense"}
              </span>
            </div>
            <h3>{detail.description}</h3>
            <div className="detail-grid">
              <div>
                <span>Customer / Supplier</span>
                <strong>{detail.party_name ?? "Internal"}</strong>
              </div>
              <div>
                <span>Accounting date</span>
                <strong>{dt(detail.date)}</strong>
              </div>
              <div>
                <span>Due date</span>
                <strong>{dt(detail.due_date)}</strong>
              </div>
              <div>
                <span>Prepared by</span>
                <strong>{detail.prepared_by}</strong>
              </div>
              <div>
                <span>Project</span>
                <strong>{detail.project_name ?? "Unassigned"}</strong>
              </div>
              <div>
                <span>Department</span>
                <strong>{detail.department}</strong>
              </div>
            </div>
            <div className="document-amount">
              <div>
                <span>Subtotal</span>
                <strong>{rm(detail.amount)}</strong>
              </div>
              <div>
                <span>Tax</span>
                <strong>{rm(detail.tax_amount)}</strong>
              </div>
              <div className="total">
                <span>Total amount</span>
                <strong>{rm(add(detail.amount, detail.tax_amount))}</strong>
              </div>
              {detail.status === "Posted" && (
                <>
                  <div>
                    <span>Paid / received</span>
                    <strong>{rm(detail.paid)}</strong>
                  </div>
                  <div>
                    <span>Outstanding</span>
                    <strong>{rm(detail.balance)}</strong>
                  </div>
                </>
              )}
            </div>
            <div className="document-notice">
              <ShieldCheck size={16} />
              {detail.kind === "sales"
                ? "Local invoice · Not submitted to or validated by LHDN"
                : "Company-scoped document with financial audit trail"}
            </div>
            <AttachmentList id={detail.id} scope={scope} notify={notify} />
            <div className="modal-actions">
              <button
                className="btn"
                onClick={() =>
                  window.open(
                    `/api/documents/${detail.id}/pdf?${scope}`,
                    "_blank",
                  )
                }
              >
                <Download size={15} />
                PDF
              </button>
              <span className="spacer" />
              {canWrite && detail.status === "Draft" && (
                <button
                  className="btn primary"
                  onClick={async () => {
                    if (
                      await act(
                        `/api/documents/${detail.id}/submit`,
                        {},
                        "Document submitted for independent approval",
                      )
                    )
                      setDetail(null);
                  }}
                >
                  Submit for approval
                  <ArrowRight size={15} />
                </button>
              )}
              {canWrite && detail.status === "Pending approval" && (
                <>
                  <button
                    className="btn danger"
                    onClick={async () => {
                      if (
                        await act(
                          `/api/documents/${detail.id}/reject`,
                          {},
                          "Document rejected",
                        )
                      )
                        setDetail(null);
                    }}
                  >
                    Reject
                  </button>
                  <button
                    className="btn primary"
                    onClick={async () => {
                      if (
                        await act(
                          `/api/documents/${detail.id}/approve`,
                          {},
                          "Document approved",
                        )
                      )
                        setDetail(null);
                    }}
                  >
                    <Check size={15} />
                    Approve
                  </button>
                </>
              )}
              {canWrite &&
                detail.status === "Approved" &&
                detail.kind !== "purchase_order" && (
                  <button
                    className="btn primary"
                    onClick={async () => {
                      if (
                        await act(
                          `/api/documents/${detail.id}/post`,
                          {},
                          "Balanced journal posted to the ledger",
                        )
                      )
                        setDetail(null);
                    }}
                  >
                    Post to general ledger
                    <ArrowRight size={15} />
                  </button>
                )}
              {canWrite &&
                detail.status === "Posted" &&
                Number(detail.balance) > 0 &&
                ["sales", "purchase", "expense"].includes(detail.kind) && (
                  <button
                    className="btn primary"
                    onClick={() => {
                      setModal({ kind: "payment", record: detail });
                      setDetail(null);
                    }}
                  >
                    {detail.kind === "sales"
                      ? "Record receipt"
                      : "Record payment"}
                    <ArrowRight size={15} />
                  </button>
                )}
            </div>
          </div>
        </div>
      )}
      {accountResetTarget && <AccountResetDialog
        companyId={accountResetTarget.id} companyName={accountResetTarget.name}
        onClose={() => setAccountResetTarget(null)}
        onReset={count => {
          refresh(); qc.invalidateQueries({ queryKey: ["accounts-reset-status"] }); setAccountCategoryFilter("all"); setSearch(""); setAccountResetTarget(null);
          notify(`${count} shared accounts deleted for all companies. Category headings have been kept.`);
        }} />}
      {importKind && <ProfitLossImportDialog kind={importKind}
        scopeCompanyId={(companies.find((c: any) => String(c.id) === company) ?? companies[0])?.id}
        companies={importKind === "budget" ? [{ id: 0, name: "Consolidated (all companies)", short_name: "Group" }] : companies}
        onClose={() => setImportKind(null)}
        onApplied={versionId => notify(`Version ${versionId} applied. ${IMPORT_KINDS[importKind].report} now shows its figures.`)}
        onImported={result => {
          const cfg = IMPORT_KINDS[importKind];
          setImportKind(null);
          queryClient.invalidateQueries({ queryKey: [cfg.reportKey] });
          queryClient.invalidateQueries({ queryKey: [cfg.versionsKey] });
          if (importKind === "budget") notify(`${result.name || `Version ${result.versionId}`} ${result.edited ? "updated" : "saved"}: ${result.months} month${result.months === 1 ? "" : "s"} of consolidated budget.`);
          else notify(result.edited ? `${result.name || `Version ${result.versionId}`} updated: ${result.months} company-month${result.months === 1 ? "" : "s"} replaced for ${result.companies} compan${result.companies === 1 ? "y" : "ies"}.` : `${result.name || `Version ${result.versionId}`} saved: ${result.months} company-month${result.months === 1 ? "" : "s"} across ${result.companies} compan${result.companies === 1 ? "y" : "ies"}.`);
        }} />}
      {accountImportTarget && <AccountImportDialog
        companyId={accountImportTarget.id} companyName={accountImportTarget.name}
        onClose={() => setAccountImportTarget(null)}
        onImported={result => {
          refresh();
          setAccountCategoryFilter("all");
          setSearch("");
          setAccountImportTarget(null);
          notify(`${result.inserted} accounts imported; ${result.skipped} existing accounts skipped.`);
        }} />}
      {modal && (
        <Modal
          modal={modal}
          close={() => setModal(null)}
          company={company}
          companies={companies}
          accounts={accounts}
          accountCategories={accountCategories}
          parties={parties}
          projects={projects}
          taxCodes={taxQ.data?.codes ?? []}
          documents={docs}
          onDetail={(r: any) => {
            setModal(null);
            setDetail(r);
          }}
          scope={scope}
          resourceModule={resourceModule}
          notify={notify}
          refresh={refresh}
          onCompanyCreated={(created: any) => {
            queryClient.setQueryData(["companies", me.data.user.id], (previous: any[] = []) =>
              [...previous.filter(c => c.id !== created.id), created]);
            setCompany(String(created.id));
          }}
          report={report}
          exportReport={exportReport}
          year={year}
          month={month}
        />
      )}
      {toast && <Toast {...toast} close={() => setToast(null)} />}
    </div>
  );
}
function Logo() {
  return (
    <div className="logo">
      <img src="/lenog-mark.png" alt="Lenog" />
      <span>LENOG</span>
    </div>
  );
}

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <strong>{label ?? payload[0].name}</strong>
      {payload.map((p: any, i: number) => (
        <div key={i}>
          <span style={{ color: p.color ?? p.fill }}>{p.name}</span>
          <b>{rm(p.value)}</b>
        </div>
      ))}
    </div>
  );
}
function Field({ label, children, hint }: any) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function SearchBox({ value, change }: any) {
  return (
    <div className="search-box">
      <Search size={15} />
      <input
        placeholder="Search records…"
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {value && (
        <button className="icon-btn" onClick={() => change("")}>
          <X size={12} />
        </button>
      )}
    </div>
  );
}
function Toast({ text, error, close }: any) {
  return (
    <div className={"toast " + (error ? "toast-error" : "")}>
      <span>
        {error ? <TriangleAlert size={19} /> : <CheckCircle2 size={19} />}
      </span>
      <p>{text}</p>
      <button onClick={close}>
        <X size={16} />
      </button>
    </div>
  );
}
type Col = {
  key: string;
  label: string;
  right?: boolean;
  render?: (r: any) => React.ReactNode;
};
function DataTable({
  rows,
  columns,
  empty = "No records yet. Create a new record to get started.",
  compact = false,
  noPagination = false,
}: {
  rows: any[];
  columns: Col[];
  empty?: string;
  compact?: boolean;
  noPagination?: boolean;
}) {
  const [page, setPage] = useState(1),
    [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  useEffect(() => {
    setPage(1);
  }, [rows.length]);
  const sorted = useMemo(
    () =>
      sort
        ? [...rows].sort((a, b) => {
            const av = a[sort.key],
              bv = b[sort.key];
            return (
              (isNaN(Number(av)) || isNaN(Number(bv))
                ? String(av ?? "").localeCompare(String(bv ?? ""))
                : Number(av) - Number(bv)) * (sort.desc ? -1 : 1)
            );
          })
        : rows,
    [rows, sort],
  );
  const size = 10;
  const shown =
    compact || noPagination
      ? sorted
      : sorted.slice((page - 1) * size, page * size);
  return (
    <>
      <div className="table-scroll">
        <table className={compact ? "compact" : ""}>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={c.right ? "align-right" : ""}>
                  <button
                    onClick={() =>
                      setSort({
                        key: c.key,
                        desc: sort?.key === c.key ? !sort.desc : false,
                      })
                    }
                  >
                    {c.label}
                    {c.label && <ChevronDown size={10} />}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.id ? String(r.id) + i : i}>
                {columns.map((c) => (
                  <td key={c.key} className={c.right ? "align-right" : ""}>
                    {c.render ? c.render(r) : (r[c.key] ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <div className="empty-state">
            <FileText size={30} />
            <strong>{empty}</strong>
            <p>Your saved records will appear here.</p>
          </div>
        )}
      </div>
      {!compact && !noPagination && rows.length > 0 && (
        <div className="pagination">
          <span>
            Showing {(page - 1) * size + 1}–{Math.min(page * size, rows.length)}{" "}
            of {rows.length} records
          </span>
          <div>
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <span className="current-page">{page}</span>
            <button
              disabled={page * size >= rows.length}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </>
  );
}
function ResourcePanel({ title, data, onAdd, onTransition, onAsset }: any) {
  return (
    <section className="panel margin-top">
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          <p>Saved records and controlled status history</p>
        </div>
        <button className="btn" onClick={onAdd}>
          <Plus size={14} />
          Add record
        </button>
      </div>
      <DataTable
        rows={data}
        columns={[
          {
            key: "reference",
            label: "Reference",
            render: (r) => <strong>{r.reference}</strong>,
          },
          {
            key: "name",
            label: "Description",
            render: (r) => (
              <span>
                {r.name}
                <small className="block muted">
                  {Object.entries(r.details ?? {})
                    .map(([k, v]) => k + ": " + v)
                    .slice(0, 3)
                    .join(" · ")}
                </small>
              </span>
            ),
          },
          {
            key: "amount",
            label: "Amount",
            right: true,
            render: (r) => rm(r.amount),
          },
          ...(onAsset
            ? [
                {
                  key: "accumulated",
                  label: "Accumulated depreciation",
                  right: true,
                  render: (r: any) => rm(r.accumulated),
                },
                {
                  key: "net_book_value",
                  label: "Net book value",
                  right: true,
                  render: (r: any) => (
                    <span>
                      {rm(r.net_book_value)}
                      <small className="block muted">
                        {r.capitalization_status}
                      </small>
                    </span>
                  ),
                },
              ]
            : []),
          {
            key: "status",
            label: "Status",
            render: (r) => (
              <span
                className={
                  "status " + r.status.toLowerCase().replaceAll(" ", "-")
                }
              >
                <span />
                {r.status}
              </span>
            ),
          },
          {
            key: "action",
            label: "",
            render: (r) => (
              <div className="row-actions">
                {onAsset && (
                  <>
                    <button
                      className="text-link"
                      onClick={() => onAsset(r, "capitalize")}
                    >
                      Capitalise
                    </button>
                    <button
                      className="text-link"
                      onClick={() => onAsset(r, "depreciation")}
                    >
                      Depreciate
                    </button>
                  </>
                )}
                <button className="text-link" onClick={() => onTransition(r)}>
                  Update status
                  <ChevronRight size={13} />
                </button>
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
function AttachmentList({ id, scope, notify }: any) {
  const q = useQuery({
    queryKey: ["attachments", id],
    queryFn: () => api(`/api/documents/${id}/attachments?${scope}`),
  });
  const queryClient = useQueryClient();
  return (
    <div className="attachment-section">
      <div>
        <Paperclip size={14} />
        <strong>Supporting documents</strong>
        <label className="text-link">
          Upload
          <input
            type="file"
            hidden
            onChange={async (e) => {
              if (!e.target.files?.[0]) return;
              const f = new FormData();
              f.append("file", e.target.files[0]);
              try {
                await api(
                  `/api/documents/${id}/attachments?${scope}`,
                  "POST",
                  f,
                );
                queryClient.invalidateQueries({
                  queryKey: ["attachments", id],
                });
                notify("Supporting document uploaded");
              } catch (e: any) {
                notify(e.message, true);
              }
            }}
          />
        </label>
      </div>
      {q.data?.map((a: any) => (
        <a
          className="attachment"
          href={`/api/attachments/${a.id}?${scope}`}
          key={a.id}
        >
          <FileText size={13} />
          {a.name}
          <Download size={13} />
        </a>
      ))}
      {!q.data?.length && <small>No supporting documents attached.</small>}
    </div>
  );
}
function Modal({
  modal,
  close,
  company,
  companies,
  accounts,
  accountCategories,
  parties,
  projects,
  taxCodes,
  documents,
  onDetail,
  scope,
  resourceModule,
  notify,
  refresh,
  onCompanyCreated,
  report,
  exportReport,
  year,
  month,
}: any) {
  const kind = modal.kind,
    r = modal.record;
  const [searchTerm, setSearchTerm] = useState("");
  const [importErrors, setImportErrors] = useState<any[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [preview, setPreview] = useState<any>(null),
    [file, setFile] = useState<File | null>(null),
    [paymentOptions, setPaymentOptions] = useState<any[]>([]),
    [lines, setLines] = useState([
      { code: "1000", debit: "", credit: "" },
      { code: "3000", debit: "", credit: "" },
    ]);
  useEffect(() => {
    if (kind === "match") api("/api/payments?" + scope).then(setPaymentOptions);
  }, [kind]);
  const isDoc = [
      "sales",
      "purchase",
      "expense",
      "journal",
      "purchase_order",
    ].includes(kind),
    isResource = kind === "resource";
  const name =
    (
      {
        sales: "Create customer invoice",
        purchase: "Register supplier invoice",
        expense: "Record operating expense",
        journal: "Create journal entry",
        purchase_order: "Create purchase order",
        customer: "Add customer",
        supplier: "Add supplier",
        company: "Add a company",
        "company-edit": "Edit company profile",
        project: "Register project",
        budget: "Create annual budget",
        account: "Add GL account",
        tax: "Add tax classification",
        intercompany: "Create intercompany request",
        payment:
          r?.kind === "sales"
            ? "Record customer receipt"
            : "Record supplier payment",
        reverse: "Reverse posted journal",
        period: "Manage accounting period",
        transition: "Update record status",
        match: "Match bank transaction",
        import: "Import bank statement",
        export: "Export financial report",
        "payroll-import": "Import HRMS payroll summary",
        "master-import": "Import master data",
        "account-edit": "Edit GL account",
        "counterparty-edit": "Edit counterparty profile",
        "project-edit": "Edit project financial plan",
        user: "Add workspace user",
        receive: "Record goods / service receipt",
        "asset-action":
          modal.action === "capitalize"
            ? "Generate capitalisation journal"
            : "Generate depreciation journal",
        search: "Search your financial records",
        help: "Your LFMS workspace",
        integration: "MyInvois integration readiness",
      } as any
    )[kind] ?? "Create " + resourceModule + " record";
  const input = (
    name: string,
    label: string,
    type = "text",
    value?: any,
    required = true,
  ) => (
    <Field label={label}>
      <input
        name={name}
        type={type}
        defaultValue={value ?? ""}
        required={required}
        step={type === "number" ? "0.01" : undefined}
        min={type === "number" ? "0" : undefined}
      />
    </Field>
  );
  const select = (name: string, label: string, options: any[], value?: any) => (
    <Field label={label}>
      <select name={name} defaultValue={value ?? ""}>
        {options.map((o: any) => (
          <option value={o.value ?? o} key={o.value ?? o}>
            {o.label ?? o}
          </option>
        ))}
      </select>
    </Field>
  );
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const f = new FormData(e.currentTarget),
        v: any = Object.fromEntries(f.entries());
      let url = "",
        body: any = v,
        method = "POST";
      if (isDoc) {
        url = "/api/documents";
        body = {
          ...v,
          kind,
          party_id: v.party_id ? Number(v.party_id) : null,
          project_id: v.project_id ? Number(v.project_id) : null,
          tax_code_id: v.tax_code_id ? Number(v.tax_code_id) : null,
          tax_confirmed: v.tax_confirmed === "on",
        };
        if (v.purchase_order_id)
          body.purchase_order_id = Number(v.purchase_order_id);
        if (kind === "journal") {
          body.lines = lines.map((l) => ({
            ...l,
            debit: l.debit || "0",
            credit: l.credit || "0",
          }));
          body.amount = add(...lines.map((l) => l.debit || "0"));
          body.account_code = lines[0].code;
        }
      } else if (kind === "customer" || kind === "supplier") {
        url = "/api/counterparties";
        body = { ...v, kind };
      } else if (kind === "company") {
        url = "/api/companies";
      } else if (kind === "company-edit") {
        url = "/api/companies/" + r.id;
        method = "PATCH";
        // Month and year only: the year end is the last day of the chosen month.
        const month = Number(v.year_end_month), endYear = Number(v.year_end_year);
        const day = new Date(Date.UTC(endYear, month, 0)).getUTCDate();
        const { year_end_month: _m, ...rest } = v;
        body = { ...rest, active: v.active === "true",
          year_end: `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}`, year_end_year: endYear };
      } else if (kind === "account-edit") {
        url = "/api/accounts/" + r.id;
        method = "PATCH";
        body = {
          ...v,
          parent_code: v.parent_code || null,
          category_id: v.category_id ? Number(v.category_id) : null,
          active: v.active === "true",
        };
      } else if (kind === "counterparty-edit") {
        url = "/api/counterparties/" + r.id;
        method = "PATCH";
        body = { ...v, active: v.active === "true" };
      } else if (kind === "project-edit") {
        url = "/api/projects/" + r.id;
        method = "PATCH";
      } else if (kind === "user") {
        url = "/api/users";
      } else if (kind === "receive") {
        url = `/api/procurement/${r.id}/receive`;
      } else if (kind === "asset-action") {
        url = `/api/assets/${r.id}/${modal.action}`;
      } else if (kind === "project") {
        url = "/api/projects";
      } else if (kind === "budget") {
        url = "/api/budgets";
      } else if (kind === "account") {
        url = "/api/accounts";
        body = { ...v, category_id: v.category_id ? Number(v.category_id) : null, parent_code: v.parent_code || null };
      } else if (kind === "tax") {
        url = "/api/tax";
      } else if (kind === "intercompany") {
        url = "/api/intercompany";
      } else if (kind === "payment") {
        url = `/api/documents/${r.id}/pay`;
      } else if (kind === "reverse") {
        url = `/api/journals/${r.id}/reverse`;
      } else if (kind === "period") {
        url = "/api/periods";
        body = { ...v, locked: v.locked === "true" };
      } else if (kind === "transition") {
        url = `/api/resources/${r.id}/transition`;
      } else if (kind === "match") {
        url = `/api/banking/${r.id}/match`;
      } else if (isResource) {
        url = "/api/resources/" + resourceModule;
        body = {
          ...v,
          details: {
            notes: v.notes ?? "",
            category: v.category ?? "",
            owner: v.owner ?? "",
            usefulLife: v.usefulLife ?? "",
            method: v.method ?? "",
          },
        };
      } else if (["import", "master-import", "payroll-import"].includes(kind)) {
        if (!file) throw Error("Choose a CSV or Excel statement");
        const fd = new FormData();
        fd.append("file", file);
        fd.append("confirm", preview ? "true" : "false");
        if (v.mapping) fd.append("mapping", v.mapping);
        const result = await api(
          (kind === "import"
            ? "/api/banking/import"
            : "/api/imports/" +
              (kind === "payroll-import" ? "payroll" : v.import_module)) +
            "?" +
            scope,
          "POST",
          fd,
        );
        if (!preview) {
          setPreview(result);
          setBusy(false);
          return;
        }
        notify(
          `${result.inserted} transactions imported; ${result.duplicates} duplicates skipped`,
        );
        refresh();
        close();
        return;
      } else if (kind === "export") {
        exportReport(v.format, v.report);
        close();
        return;
      }
      if (url) {
        const saved = await api(
          url + "?" + (kind === "company-edit" ? `company=${r.id}` : scope),
          method,
          body,
        );
        if (kind === "company") onCompanyCreated(saved);
        refresh();
        notify(
          kind === "payment"
            ? "Payment recorded, allocated and posted to the ledger."
            : kind === "reverse"
              ? "Reversal posted. Original journal preserved."
              : "Record saved successfully.",
        );
        close();
      }
    } catch (e: any) {
      setError(e.message);
      setImportErrors(e.details ?? []);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className={"modal " + (isDoc ? "wide" : "")}>
        <div className="modal-heading">
          <div>
            <span className="eyebrow">
              {companies.find((c: any) => String(c.id) === company)?.name ??
                "LENOG FINANCE"}
            </span>
            <h2>{name}</h2>
          </div>
          <button className="icon-btn" onClick={close}>
            <X size={21} />
          </button>
        </div>
        {kind === "search" ? (
          <div className="global-search-results">
            <SearchBox value={searchTerm} change={setSearchTerm} />
            <p className="search-hint">
              Search document references, counterparties and descriptions in
              your selected company.
            </p>
            {documents
              .filter((r: any) =>
                (r.reference + r.description + (r.party_name ?? ""))
                  .toLowerCase()
                  .includes(searchTerm.toLowerCase()),
              )
              .slice(0, 8)
              .map((r: any) => (
                <button key={r.id} onClick={() => onDetail(r)}>
                  <FileText size={18} />
                  <span>
                    <strong>{r.reference}</strong>
                    <small>{r.description}</small>
                  </span>
                  <b>{rm(r.amount)}</b>
                  <ChevronRight size={15} />
                </button>
              ))}
          </div>
        ) : kind === "help" ? (
          <div className="help-body">
            <p>
              LFMS connects your company records to a central double-entry
              ledger.
            </p>
            <ol>
              <li>Select your legal entity in the top bar.</li>
              <li>Create master records and financial documents.</li>
              <li>Submit drafts for independent approval.</li>
              <li>Sign in as another authorized user to approve.</li>
              <li>Post approved documents, then record payments.</li>
              <li>Match bank statement items and export reports.</li>
            </ol>
            <div className="banner">
              Demo users: director@lenog.demo and finance@lenog.demo
              <br />
              Password: LenogDemo2026!
            </div>
            <p>
              All seed records are fictional. MyInvois is not connected. See the
              project documentation for implemented features and limitations.
            </p>
            <button className="btn primary" onClick={close}>
              Got it
              <Check size={15} />
            </button>
          </div>
        ) : kind === "integration" ? (
          <div className="help-body">
            <div className="banner warning">
              <TriangleAlert size={18} />
              Not Connected · Live submission disabled
            </div>
            <p>
              Local sales documents and PDF invoices are available. The
              production integration requires encrypted company credentials,
              compliant signed UBL documents, TIN validation, sandbox
              validation, and submission/retry/status handling.
            </p>
            <p>
              No document is presented as LHDN validated without an authority
              response.
            </p>
            <a
              className="btn"
              href="https://sdk.myinvois.hasil.gov.my/einvoicingapi/"
              target="_blank"
            >
              Read official MyInvois API specification
              <ExternalLink size={14} />
            </a>
          </div>
        ) : (
          <form onSubmit={submit}>
            {error && (
              <div className="form-error">
                <TriangleAlert size={16} />
                {error}
              </div>
            )}
            <div className="form-grid">
              {isDoc && (
                <>
                  {input(
                    "reference",
                    "Document reference",
                    "text",
                    `${kind === "sales" ? "INV" : kind === "purchase" ? "BILL" : kind === "journal" ? "JV" : kind === "purchase_order" ? "PO" : "EXP"}-${Date.now().toString().slice(-7)}`,
                  )}
                  {input("date", "Accounting date", "date", today())}
                  {kind !== "journal" &&
                    input(
                      "due_date",
                      "Due date",
                      "date",
                      new Date(Date.now() + 30 * 86400000)
                        .toISOString()
                        .slice(0, 10),
                    )}
                  {kind === "journal" && (
                    <input hidden name="due_date" value={today()} readOnly />
                  )}
                  {["sales", "purchase", "purchase_order"].includes(kind) &&
                    select(
                      "party_id",
                      kind === "sales" ? "Customer" : "Supplier",
                      [
                        {
                          value: "",
                          label:
                            "Select " +
                            (kind === "sales" ? "customer" : "supplier"),
                        },
                        ...parties
                          .filter(
                            (p: any) =>
                              p.kind ===
                              (kind === "sales" ? "customer" : "supplier"),
                          )
                          .map((p: any) => ({ value: p.id, label: p.name })),
                      ],
                    )}
                  {input("description", "Description")}
                  {kind !== "journal" &&
                    input("amount", "Amount (RM)", "number")}
                  {kind !== "journal" &&
                    select(
                      "account_code",
                      "GL account",
                      accounts
                        .filter((a: any) =>
                          kind === "sales"
                            ? a.type === "revenue"
                            : ["cost", "expense", "asset"].includes(a.type),
                        )
                        .map((a: any) => ({
                          value: a.code,
                          label: a.code + " · " + a.name,
                        })),
                      kind === "sales"
                        ? "4100"
                        : kind === "purchase" || kind === "purchase_order"
                          ? "5100"
                          : "6800",
                    )}
                  {select("department", "Department", [
                    "Corporate",
                    "Operations",
                    "Engineering",
                    "Human Resources",
                    "Finance",
                  ])}
                  {select("project_id", "Project (optional)", [
                    { value: "", label: "No project" },
                    ...projects.map((p: any) => ({
                      value: p.id,
                      label: p.code + " · " + p.name,
                    })),
                  ])}
                  {kind !== "journal" &&
                    select("tax_code_id", "Tax classification", [
                      { value: "", label: "No SST — review and confirm" },
                      ...taxCodes.map((t: any) => ({
                        value: t.id,
                        label:
                          t.code +
                          " · " +
                          t.name +
                          " (" +
                          Number(t.rate) +
                          "%)",
                      })),
                    ])}
                  {kind === "purchase" &&
                    select("purchase_order_id", "Purchase order (optional)", [
                      { value: "", label: "No purchase order" },
                      ...documents
                        .filter(
                          (p: any) =>
                            p.kind === "purchase_order" &&
                            p.status === "Approved",
                        )
                        .map((p: any) => ({
                          value: p.id,
                          label: p.reference + " · " + rm(p.amount),
                        })),
                    ])}
                  {kind === "journal" && (
                    <div className="full-field journal-lines">
                      <div className="journal-line-head">
                        <span>GL account</span>
                        <span>Debit (RM)</span>
                        <span>Credit (RM)</span>
                      </div>
                      {lines.map((l, i) => (
                        <div className="journal-line" key={i}>
                          <select
                            value={l.code}
                            onChange={(e) =>
                              setLines(
                                lines.map((r, k) =>
                                  k === i ? { ...r, code: e.target.value } : r,
                                ),
                              )
                            }
                          >
                            {accounts.map((a: any) => (
                              <option key={a.code} value={a.code}>
                                {a.code} · {a.name}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            value={l.debit}
                            onChange={(e) =>
                              setLines(
                                lines.map((r, k) =>
                                  k === i
                                    ? {
                                        ...r,
                                        debit: e.target.value,
                                        credit: "",
                                      }
                                    : r,
                                ),
                              )
                            }
                          />
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            value={l.credit}
                            onChange={(e) =>
                              setLines(
                                lines.map((r, k) =>
                                  k === i
                                    ? {
                                        ...r,
                                        credit: e.target.value,
                                        debit: "",
                                      }
                                    : r,
                                ),
                              )
                            }
                          />
                        </div>
                      ))}
                      <button
                        type="button"
                        className="text-link"
                        onClick={() =>
                          setLines([
                            ...lines,
                            { code: "1000", debit: "", credit: "" },
                          ])
                        }
                      >
                        <Plus size={14} />
                        Add line
                      </button>
                    </div>
                  )}
                  {!["journal", "purchase_order"].includes(kind) && (
                    <label className="check-field full-field">
                      <input name="tax_confirmed" type="checkbox" required />
                      <span>
                        I have reviewed and confirmed the SST classification and
                        effective date for this transaction.
                      </span>
                    </label>
                  )}
                  <div className="form-hint full-field">
                    <ShieldCheck size={15} />
                    Saved as a draft. Independent approval is required before
                    posting.
                  </div>
                </>
              )}
              {["customer", "supplier"].includes(kind) && (
                <>
                  {input("name", "Registered company name")}
                  {input(
                    "code",
                    "Code",
                    "text",
                    (kind === "customer" ? "CUS" : "SUP") +
                      "-" +
                      Date.now().toString().slice(-5),
                  )}
                  {input("email", "Email", "email", undefined, false)}
                  {input("terms", "Payment terms (days)", "number", "30")}
                  {input("ssm", "SSM registration number", "text", "", false)}
                  {input("tin", "TIN", "text", "", false)}
                  {input("address", "Business address", "text", "", false)}
                </>
              )}
              {["company", "company-edit"].includes(kind) && (
                <>
                  {input("name", "Registered company name", "text", r?.name)}
                  {input("short_name", "Short name", "text", r?.short_name)}
                  {input("code", "Company code", "text", r?.code)}
                  {kind === "company-edit" && (
                    <>
                      {input(
                        "ssm",
                        "SSM registration number",
                        "text",
                        r.ssm,
                        false,
                      )}
                      {input("tin", "TIN", "text", r.tin, false)}
                      {input(
                        "sst_number",
                        "SST registration number",
                        "text",
                        r.sst_number,
                        false,
                      )}
                      {select(
                        "sst_status",
                        "SST status",
                        ["Not registered", "Registered", "Pending review"],
                        r.sst_status,
                      )}
                      {input("address", "Address", "text", r.address, false)}
                      {input(
                        "contact",
                        "Contact details",
                        "text",
                        r.contact,
                        false,
                      )}
                      {select(
                        "year_end_month",
                        "Financial year end month",
                        MONTH_NAMES.map((label, i) => ({ value: String(i + 1), label })),
                        /^\d{2}\/\d{2}$/.test(r.year_end ?? "") ? String(Number(r.year_end.slice(3))) : "12",
                      )}
                      {select(
                        "year_end_year",
                        "Financial year end year",
                        Array.from({ length: 101 }, (_, i) => String(2000 + i)),
                        String(companyYearEndYear(r.year_end, r.year_end_year)),
                      )}
                      {select(
                        "active",
                        "Company status",
                        [
                          { value: "true", label: "Active" },
                          { value: "false", label: "Inactive" },
                        ],
                        String(r.active),
                      )}
                    </>
                  )}
                  <div className="form-hint full-field">
                    Legal particulars must be verified by your administrator.
                    New companies start with an empty ledger and their own chart
                    of accounts.
                  </div>
                </>
              )}
              {["account", "account-edit"].includes(kind) && (
                <Field label="Category">
                  <small>Shared chart: changes apply to all companies. Financial figures stay separate.</small>
                  <select name="category_id" defaultValue={r?.category_id ?? modal.categoryId ?? ""}>
                    <option value="">Uncategorized</option>
                    {accountCategories.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <small>Classification only; the account type controls ledger calculations.</small>
                </Field>
              )}
              {kind === "account-edit" && (
                <>
                  {input("name", "Account name", "text", r.name)}
                  {select(
                    "parent_code",
                    "Parent account",
                    [
                      { value: "", label: "No parent" },
                      ...accounts
                        .filter((a: any) => a.type === r.type && a.id !== r.id)
                        .map((a: any) => ({
                          value: a.code,
                          label: a.code + " · " + a.name,
                        })),
                    ],
                    r.parent_code ?? "",
                  )}
                  {select(
                    "active",
                    "Account status",
                    [
                      { value: "true", label: "Active" },
                      { value: "false", label: "Inactive" },
                    ],
                    String(r.active),
                  )}
                  <div className="full-field form-hint">
                    GL code {r.code} and its classification are preserved to
                    protect historical postings.
                  </div>
                </>
              )}
              {kind === "counterparty-edit" && (
                <>
                  {input("name", "Registered name", "text", r.name)}
                  {input("email", "Email", "email", r.email, false)}
                  {input("terms", "Payment terms (days)", "number", r.terms)}
                  {input("ssm", "SSM registration", "text", r.ssm, false)}
                  {input("tin", "TIN", "text", r.tin, false)}
                  {input("address", "Address", "text", r.address, false)}
                  {select(
                    "active",
                    "Status",
                    [
                      { value: "true", label: "Active" },
                      { value: "false", label: "Inactive" },
                    ],
                    String(r.active),
                  )}
                </>
              )}
              {kind === "project-edit" && (
                <>
                  {input("name", "Project name", "text", r.name)}
                  {input("customer", "Customer", "text", r.customer, false)}
                  {input(
                    "manager",
                    "Project manager",
                    "text",
                    r.manager,
                    false,
                  )}
                  {input(
                    "contract_value",
                    "Contract value (RM)",
                    "number",
                    r.contract_value,
                  )}
                  {input(
                    "budget",
                    "Approved project budget (RM)",
                    "number",
                    r.budget,
                  )}
                  {input(
                    "forecast_cost",
                    "Forecast cost to complete (RM)",
                    "number",
                    r.forecast_cost,
                  )}
                  {select(
                    "status",
                    "Project status",
                    ["Active", "On hold", "Completed"],
                    r.status,
                  )}
                </>
              )}
              {kind === "user" && (
                <>
                  {input("name", "Full name")}
                  {input("email", "Work email", "email")}
                  {select("role", "Role", ["finance", "director", "auditor"])}
                  {input(
                    "password",
                    "Initial password (12+ characters)",
                    "password",
                  )}
                  <div className="full-field form-hint">
                    The user receives access to the currently selected company.
                    Grant additional entities in the access table.
                  </div>
                </>
              )}
              {kind === "receive" && (
                <>
                  {input(
                    "reference",
                    "Receipt reference",
                    "text",
                    "GRN-" + Date.now().toString().slice(-7),
                  )}
                  {input("date", "Received date", "date", today())}
                  {input(
                    "amount",
                    "Received service / goods value (RM)",
                    "number",
                    sub(r.amount, r.received),
                  )}
                  <div className="full-field form-hint">
                    PO: {r.reference}. Received values must not exceed the
                    approved PO. Supplier invoices cannot post beyond received
                    value.
                  </div>
                </>
              )}
              {kind === "asset-action" && (
                <>
                  {input(
                    "month",
                    "Accounting month",
                    "month",
                    `${year}-${String(month).padStart(2, "0")}`,
                  )}
                  <div className="full-field form-hint">
                    Generates a draft double-entry journal for review,
                    independent approval and posting. Capitalisation records a
                    cash purchase. Depreciation uses reviewed straight-line
                    useful life and a separate accumulated depreciation account.
                  </div>
                </>
              )}
              {kind === "project" && (
                <>
                  {input("name", "Project name")}
                  {input("code", "Project code")}
                  {input("customer", "Customer name")}
                  {input("contract_value", "Contract value (RM)", "number")}
                  {input("budget", "Approved budget (RM)", "number")}
                  {input("manager", "Project manager")}
                </>
              )}
              {kind === "budget" && (
                <>
                  {input("name", "Budget name")}
                  {input("year", "Financial year", "number", year)}
                  {select(
                    "account_code",
                    "GL account",
                    accounts
                      .filter((a: any) => ["cost", "expense"].includes(a.type))
                      .map((a: any) => ({
                        value: a.code,
                        label: a.code + " · " + a.name,
                      })),
                  )}
                  {input("amount", "Annual budget (RM)", "number")}
                  {select("department", "Department", [
                    "Corporate",
                    "Engineering",
                    "Operations",
                    "Finance",
                  ])}
                </>
              )}
              {kind === "account" && (
                <>
                  {input("code", "GL account code")}
                  {input("name", "Account name")}
                  {select("type", "Classification", [
                    "asset",
                    "liability",
                    "equity",
                    "revenue",
                    "cost",
                    "expense",
                  ], modal.parentAccount?.type)}
                  {select("parent_code", "Parent account", [
                    { value: "", label: "No parent (top-level account)" },
                    ...accounts.map((a: any) => ({
                      value: a.code, label: `${a.code} · ${a.name} (${a.type})`,
                    })),
                  ], modal.parentAccount?.code ?? "")}
                  <small className="full-field form-hint">A child account must use the same ledger classification as its parent.</small>
                </>
              )}
              {kind === "tax" && (
                <>
                  {input("code", "Classification code")}
                  {input("name", "Tax description")}
                  {input("rate", "Rate (%)", "number")}
                  {input("effective_from", "Effective from", "date", today())}
                  {input("classification", "Applicability and treatment")}
                  <div className="form-hint full-field">
                    Confirm the applicable official RMCD policy. No exemption is
                    applied automatically.
                  </div>
                </>
              )}
              {kind === "intercompany" && (
                <>
                  {input(
                    "reference",
                    "Intercompany reference",
                    "text",
                    "IC-" + Date.now().toString().slice(-7),
                  )}
                  {select(
                    "to_company",
                    "Beneficiary company",
                    companies
                      .filter((c: any) => String(c.id) !== company)
                      .map((c: any) => ({ value: c.id, label: c.name })),
                  )}
                  {input("amount", "Amount (RM)", "number")}
                  {input("date", "Accounting date", "date", today())}
                  {input("description", "Expense paid on behalf")}
                  <div className="form-hint full-field">
                    Due-from and bank entries post in the paying company.
                    Expense and due-to entries post in the beneficiary after
                    both company approvals.
                  </div>
                </>
              )}
              {kind === "payment" && (
                <>
                  {input(
                    "reference",
                    "Receipt / payment reference",
                    "text",
                    (r.kind === "sales" ? "REC" : "PV") +
                      "-" +
                      Date.now().toString().slice(-7),
                  )}
                  {input("date", "Payment date", "date", today())}
                  {input("amount", "Amount (RM)", "number", r.balance)}
                  <div className="form-hint full-field">
                    Outstanding: {rm(r.balance)}. Partial payments are
                    supported. The bank and control account are updated
                    atomically.
                  </div>
                </>
              )}
              {kind === "reverse" && (
                <>
                  {input("date", "Reversal date", "date", today())}
                  <div className="form-hint full-field">
                    Creates a new journal with opposite debit and credit lines.
                    The original journal stays in the ledger.
                  </div>
                </>
              )}
              {kind === "period" && (
                <>
                  {input(
                    "month",
                    "Accounting month",
                    "month",
                    `${year}-${String(month).padStart(2, "0")}`,
                  )}
                  {select("locked", "Control", [
                    { value: "true", label: "Lock period" },
                    { value: "false", label: "Reopen period" },
                  ])}
                  <div className="form-hint full-field">
                    Only authorized management may lock or reopen a period. This
                    action is logged.
                  </div>
                </>
              )}
              {kind === "transition" && (
                <>
                  {select(
                    "status",
                    "New status",
                    (
                      {
                        Draft: ["Under review"],
                        Prepared: ["Under review"],
                        "Under review": ["Adjustment required", "Verified"],
                        "Adjustment required": ["Under review"],
                        Verified: ["Approved"],
                        Approved: ["Locked", "Active"],
                        Active: ["Retired"],
                        "In service": ["Retired"],
                      } as Record<string, string[]>
                    )[r.status] ?? [],
                  )}
                  <div className="form-hint full-field">
                    Current status: {r.status}. Approval and locking require
                    independent management authority.
                  </div>
                </>
              )}
              {kind === "match" && (
                <>
                  <div className="full-field form-hint">
                    Statement: {r.description} · {rm(r.amount)} · {dt(r.date)}
                  </div>
                  {select(
                    "payment_id",
                    "Select recorded payment or receipt",
                    paymentOptions
                      .filter((p) =>
                        new Decimal(p.amount)
                          .times(p.kind === "sales" ? 1 : -1)
                          .eq(r.amount),
                      )
                      .map((p) => ({
                        value: p.id,
                        label:
                          p.reference +
                          " · " +
                          p.invoice_reference +
                          " · " +
                          rm(p.amount),
                      })),
                  )}
                  <div className="full-field form-hint">
                    Only exact signed amount matches are offered. A payment can
                    match only one statement entry.
                  </div>
                </>
              )}
              {["import", "master-import", "payroll-import"].includes(kind) && (
                <>
                  {kind === "master-import" && (
                    <>
                      <Field label="Record type">
                        <select
                          name="import_module"
                          onChange={() => setPreview(null)}
                        >
                          {[
                            "customers",
                            "suppliers",
                            "accounts",
                            "projects",
                          ].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Column mapping (optional JSON)">
                        <input
                          name="mapping"
                          placeholder={
                            '{"name":"Company Name","code":"Customer Code"}'
                          }
                        />
                      </Field>
                    </>
                  )}
                  {kind === "payroll-import" && (
                    <div className="full-field form-hint">
                      Import summary data only: category (HM / FTE / ICS),
                      department, period (YYYY-MM), amount. Individual employee
                      pay details are not exposed in the dashboard. Imported
                      costs become draft expenses for review and independent
                      approval.
                    </div>
                  )}
                  {kind === "master-import" && (
                    <div className="full-field form-hint">
                      Customers / suppliers: code, name, email, terms, tin, ssm.
                      Accounts: code, name, type. Projects: code, name,
                      contract_value, budget, customer, manager. Required fields
                      are validated before any record is saved.
                    </div>
                  )}
                  <div className="full-field upload-zone">
                    <Upload size={28} />
                    <strong>
                      {kind === "import"
                        ? "Upload a CSV or Excel bank statement"
                        : kind === "payroll-import"
                          ? "Upload payroll expense summaries"
                          : "Upload a master data file"}
                    </strong>
                    <span>
                      {kind === "import"
                        ? "Required columns: date, description, amount"
                        : "Use column headers described above"}
                    </span>
                    <small>
                      {kind === "import"
                        ? "Date format: YYYY-MM-DD. Payments use negative amounts."
                        : "CSV or .xlsx · Maximum 5,000 rows per batch"}
                    </small>
                    <input
                      type="file"
                      accept=".csv,.xlsx"
                      onChange={(e) => {
                        setFile(e.target.files?.[0] ?? null);
                        setPreview(null);
                      }}
                      required
                    />
                  </div>
                  {preview && (
                    <div className="full-field">
                      <h3>Preview · {preview.count} transactions</h3>
                      <DataTable
                        rows={preview.preview}
                        columns={Object.keys(preview.preview[0] ?? {}).map(
                          (key) => ({
                            key,
                            label: key.replaceAll("_", " "),
                            render: (r: any) =>
                              key === "amount" ? rm(r[key]) : r[key],
                          }),
                        )}
                      />
                      <div className="form-hint">
                        Review these records before confirming. Exact duplicate
                        rows are skipped.
                      </div>
                    </div>
                  )}
                  {importErrors.length > 0 && (
                    <div className="full-field">
                      <DataTable
                        rows={importErrors}
                        columns={[
                          { key: "row", label: "Spreadsheet row" },
                          { key: "error", label: "Validation error" },
                        ]}
                      />
                    </div>
                  )}
                </>
              )}
              {kind === "export" && (
                <>
                  {select("report", "Financial report", reports, report)}
                  {select("format", "File format", [
                    { value: "xlsx", label: "Excel workbook (.xlsx)" },
                    { value: "pdf", label: "PDF document (.pdf)" },
                    { value: "csv", label: "CSV spreadsheet (.csv)" },
                  ])}
                  <div className="full-field form-hint">
                    Company:{" "}
                    {company === "all"
                      ? "LENOG Group — management aggregation"
                      : companies.find((c: any) => String(c.id) === company)
                          ?.name}
                    <br />
                    Financial year {year} · MYR · Accrual basis
                  </div>
                </>
              )}
              {isResource && (
                <>
                  {input("name", "Record name")}
                  {input(
                    "reference",
                    "Reference",
                    "text",
                    resourceModule.toUpperCase().slice(0, 3) +
                      "-" +
                      Date.now().toString().slice(-7),
                  )}
                  {input("amount", "Amount (RM)", "number", "0")}
                  {input("category", "Category", "text", "", false)}
                  {input("owner", "Responsible person", "text", "", false)}
                  {resourceModule === "assets" && (
                    <>
                      {input(
                        "usefulLife",
                        "Useful life (months)",
                        "number",
                        "36",
                      )}
                      {select("method", "Depreciation method", [
                        "Straight line",
                        "Reducing balance",
                      ])}
                    </>
                  )}
                  {input("notes", "Notes / assumptions", "text", "", false)}
                </>
              )}
            </div>
            <div className="modal-actions">
              <button className="btn" type="button" onClick={close}>
                Cancel
              </button>
              <button className="btn primary" type="submit" disabled={busy}>
                {busy ? (
                  <Loader2 className="spin" size={15} />
                ) : kind === "export" ? (
                  <Download size={15} />
                ) : (
                  <Check size={15} />
                )}{" "}
                {busy
                  ? "Saving…"
                  : ["import", "master-import", "payroll-import"].includes(kind)
                    ? preview
                      ? "Confirm import"
                      : "Preview import"
                    : kind === "export"
                      ? "Download report"
                      : kind === "match"
                        ? "Confirm match"
                        : kind === "period"
                          ? "Apply control"
                          : isDoc
                            ? "Save draft"
                            : "Save changes"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={qc}>
    <TutorialProvider>
      <App />
    </TutorialProvider>
  </QueryClientProvider>,
);
