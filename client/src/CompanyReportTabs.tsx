import type { ReactNode } from "react";

type Company = { id: number; name: string; short_name: string };

export function CompanyReportTabs({ companies: companyList, selected, onSelect, report, renderContent, showCompanyTitle = true, variant = "boxed", leadingTab }: {
  companies: Company[];
  // Optional extra tab shown before the companies (e.g. Consolidated); passed to renderContent like a company.
  leadingTab?: Company;
  selected: string;
  onSelect: (id: string) => void;
  report: string;
  renderContent?: (company: Company) => ReactNode;
  showCompanyTitle?: boolean;
  variant?: "boxed" | "pill";
}) {
  const companies = leadingTab && companyList.length ? [leadingTab, ...companyList] : companyList;
  const current = companies.find(c => String(c.id) === selected) ?? companies[0];
  if (!current) return <div className="empty-state"><strong>No companies available</strong><p>Create a company in Workspace → Companies to get started.</p></div>;
  return <>
    <div className={`company-report-tabs${variant === "pill" ? " company-report-tabs-pill" : ""}`} role="tablist" aria-label={`${report} companies`}>
      {companies.map((c, index) => (
        <button key={c.id} type="button" role="tab"
          id={`company-tab-${c.id}`} aria-controls="company-report-panel"
          aria-selected={c.id === current.id}
          tabIndex={c.id === current.id ? 0 : -1}
          title={c.name}
          onClick={() => onSelect(String(c.id))}
          onKeyDown={event => {
            let next = index;
            if (event.key === "ArrowRight") next = (index + 1) % companies.length;
            else if (event.key === "ArrowLeft") next = (index - 1 + companies.length) % companies.length;
            else if (event.key === "Home") next = 0;
            else if (event.key === "End") next = companies.length - 1;
            else return;
            event.preventDefault();
            onSelect(String(companies[next].id));
            document.getElementById(`company-tab-${companies[next].id}`)?.focus();
          }}>
          {c.short_name || c.name}
        </button>
      ))}
    </div>
    <div id="company-report-panel" role="tabpanel" aria-labelledby={`company-tab-${current.id}`} tabIndex={0}>
      {renderContent ? <>{showCompanyTitle && <h3>{current.name}</h3>}{renderContent(current)}</> : <div className="empty-state">
        <strong>{current.name}</strong>
        <p>{report} reporting is not configured yet for this company.</p>
      </div>}
    </div>
  </>;
}
