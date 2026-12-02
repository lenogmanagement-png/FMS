import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

type Column = { column: number; label: string; kind: "month" | "mtd" | "ignored"; year?: number; month?: number };
type Line = { row: number; code: string; name: string; depth: number; fileAmounts: string[]; errors: string[] };
type Check = { label: string; column: string; file: string; calculated: string; matches: boolean };
type Entry = {
  key: string; filename: string; sheet: string; columns: Column[]; mtdDefault: { year: number; month: number } | null;
  lines: Line[]; errors: string[]; warnings: string[]; checks: Check[]; suggestedCompanyId: number | null;
};
type Company = { id: number; name: string; short_name: string };
type Preview = { id: string; entries: Entry[]; companies: Company[] };
// companyId 0 is the consolidated group (Budget), so test against null, not falsiness.
type Assignment = { companyId: number | null; mtd: string };

export type ImportKind = "profit_loss" | "balance_sheet" | "budget";
// Each report has its own import routes, versions and report query; the workflow is identical.
export const IMPORT_KINDS: Record<ImportKind, {
  api: string; report: string; versionsKey: string; reportKey: string; source: string; fileLabel: string;
  mtdLabel: string; checkLabel: string; intro: string; categoryHint: string; scope: string;
}> = {
  profit_loss: { api: "profit-loss-imports", report: "Profit and Loss", versionsKey: "profit-loss-import-versions", reportKey: "profit-loss-monthly",
    source: "AutoCount Profit and Loss Statement", fileLabel: "AutoCount file (.xlsx)", mtdLabel: "M-T-D month", checkLabel: "AutoCount totals check",
    intro: "Upload the AutoCount Profit and Loss export for each company you want to update, preview, then confirm.", categoryHint: "Profit and Loss", scope: "One or more companies per upload" },
  balance_sheet: { api: "balance-sheet-imports", report: "Balance Sheet", versionsKey: "balance-sheet-import-versions", reportKey: "balance-sheet-monthly",
    source: "AutoCount Balance Sheet Statement", fileLabel: "AutoCount file (.xlsx)", mtdLabel: "Balance as at", checkLabel: "AutoCount totals check",
    intro: "Upload the AutoCount Balance Sheet export for each company you want to update, choose the month-end the balances are as at, preview, then confirm.", categoryHint: "Balance Sheet", scope: "One or more companies per upload" },
  budget: { api: "budget-imports", report: "Budget", versionsKey: "budget-import-versions", reportKey: "budget-monthly",
    source: "Budget file with one column per month", fileLabel: "Budget file (.xlsx)", mtdLabel: "M-T-D month", checkLabel: "Totals check",
    intro: "Upload the consolidated budget file for all companies, preview, then confirm.", categoryHint: "Profit and Loss", scope: "One consolidated budget for all companies" },
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthValue = (p: { year: number; month: number }) => `${p.year}-${String(p.month).padStart(2, "0")}`;
const monthLabel = (value: string) => { const [y, m] = value.split("-").map(Number); return `${MONTHS[m - 1]} ${y}`; };
const formatAmount = (value: string) => Number(value).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function currentMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit" }).format(new Date());
  return parts.slice(0, 7);
}

export function ProfitLossImportDialog({ kind = "profit_loss", scopeCompanyId, companies, onClose, onImported, onApplied }: {
  kind?: ImportKind;
  scopeCompanyId: number;
  companies: Company[];
  onClose: () => void;
  onImported: (result: { versionId: number; name: string | null; edited: boolean; companies: number; months: number }) => void;
  onApplied: (versionId: number) => void;
}) {
  const cfg = IMPORT_KINDS[kind];
  const [files, setFiles] = useState<Record<number, File>>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [assignments, setAssignments] = useState<Record<string, Assignment>>({});
  const [openEntry, setOpenEntry] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"upload" | "versions">("upload");
  const [editing, setEditing] = useState<Version | null>(null);
  const [versionName, setVersionName] = useState("");
  const currentFiles = (companyId: number) => editing?.companies.find(c => c.id === companyId)?.filenames ?? [];
  const inputs = useRef<Record<number, HTMLInputElement | null>>({});
  const selected = companies.filter(c => files[c.id]);

  async function request(path: string, method: string, body?: FormData | object) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch(`/api/${cfg.api}${path}?company=${scopeCompanyId}`, {
        method, signal: controller.signal,
        ...(body instanceof FormData ? { body } : body ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(result.error || "Import request failed.");
      return result;
    } finally { window.clearTimeout(timer); }
  }
  async function act(action: () => Promise<void>) {
    setBusy(true); setError("");
    try { await action(); }
    catch (e: any) { setError(e.name === "AbortError" ? "The request timed out. You can retry safely; a confirmed import is never saved twice." : e.message); }
    finally { setBusy(false); }
  }
  async function discard(close: boolean) {
    if (preview) await request(`/${preview.id}`, "DELETE");
    setPreview(null); setFiles({}); setAssignments({}); setOpenEntry(null); setEditing(null); setVersionName("");
    Object.values(inputs.current).forEach(el => { if (el) el.value = ""; });
    if (close) onClose();
  }
  async function upload() {
    const data = new FormData();
    selected.forEach(c => data.append("files", files[c.id]));
    data.append("companyIds", JSON.stringify(selected.map(c => c.id)));
    const result: Preview = await request("/preview", "POST", data);
    setPreview(result);
    setAssignments(Object.fromEntries(result.entries.map(e => [e.key, {
      companyId: e.suggestedCompanyId,
      mtd: e.mtdDefault ? monthValue(e.mtdDefault) : currentMonth(),
    }])));
    setOpenEntry(result.entries[0]?.key ?? null);
  }

  const entries = preview?.entries ?? [];
  const entryInvalid = (e: Entry) => e.errors.length > 0 || e.lines.some(l => l.errors.length > 0);
  const periodsOf = (e: Entry) => e.columns.filter(c => c.kind !== "ignored")
    .map(c => c.kind === "mtd" ? assignments[e.key]?.mtd : monthValue({ year: c.year!, month: c.month! }));
  const duplicates = new Set<string>();
  const seen = new Set<string>();
  for (const e of entries) {
    const companyId = assignments[e.key]?.companyId;
    if (companyId == null) continue;
    for (const p of periodsOf(e)) { const k = `${companyId}|${p}`; if (seen.has(k)) duplicates.add(e.key); seen.add(k); }
  }
  const unassigned = entries.filter(e => assignments[e.key]?.companyId == null).length;
  const invalid = entries.filter(entryInvalid).length;
  const canConfirm = !!preview && entries.length > 0 && !unassigned && !invalid && !duplicates.size;
  // Every invalid line item across all files, so users know exactly what to fix in Chart of Accounts.
  const invalidLines = entries.flatMap(e => e.lines.filter(l => l.errors.length).map(l => ({ entry: e, line: l })));
  const missingFromChart = (l: Line) => l.errors.some(m => m.includes("is not in the Chart of Accounts"));
  const companyName = (id: number | null) => companies.find(c => c.id === id)?.name ?? preview?.companies.find(c => c.id === id)?.name ?? "";

  return <div className="modal-backdrop">
    <section className="modal wide account-import-dialog" role="dialog" aria-modal="true" aria-labelledby="pl-import-title">
      <div className="modal-heading"><div>
        <h2 id="pl-import-title">Import {cfg.report}</h2>
        <p><strong>{cfg.source} · {cfg.scope}</strong></p>
      </div></div>
      <div className="company-report-tabs pl-import-tabs" role="tablist" aria-label={`Import ${cfg.report} sections`}>
        {([["upload", "Upload"], ["versions", "Upload versions"]] as const).map(([id, label], index, all) =>
          <button key={id} type="button" role="tab" id={`pl-import-tab-${id}`} aria-controls={`pl-import-panel-${id}`}
            aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}
            onKeyDown={e => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const next = all[(index + 1) % all.length][0];
              setTab(next); document.getElementById(`pl-import-tab-${next}`)?.focus();
            }}>{label}</button>)}
      </div>
      {tab === "versions" && <div className="account-import-body" id="pl-import-panel-versions" role="tabpanel" aria-labelledby="pl-import-tab-versions">
        <UploadVersions kind={kind} scopeCompanyId={scopeCompanyId} disabled={busy} onApplied={onApplied}
          editDisabled={busy || !!preview} editingId={editing?.id ?? null}
          onEdit={v => { setFiles({}); setError(""); Object.values(inputs.current).forEach(el => { if (el) el.value = ""; });
            setEditing(v); setVersionName(v.name ?? ""); setTab("upload"); }} />
      </div>}
      <div className="account-import-body" id="pl-import-panel-upload" role="tabpanel" aria-labelledby="pl-import-tab-upload" hidden={tab !== "upload"}>
        {editing ? <div className="pl-import-editing" role="status">
          <p><strong>Editing {versionLabel(editing)}.</strong> Upload a file for each company you want to replace or add, preview, then save.
            Companies without a new file keep their current figures. {editing.active_count > 0
              ? `This version is in use, so ${cfg.report} updates as soon as you save.`
              : "This version is not in use; apply it from Upload versions to use its figures."}</p>
          <button className="btn" type="button" disabled={busy || !!preview} onClick={() => { setEditing(null); setFiles({}); setVersionName("");
            Object.values(inputs.current).forEach(el => { if (el) el.value = ""; }); }}>Stop editing</button>
        </div> : <p>{cfg.intro} All files are saved together as one import version.</p>}
        <p>Each confirmed month replaces any earlier imported figures for {kind === "budget" ? "that month" : "that company and month"}. {kind === "budget"
          ? "Each row is saved as that account's own amount; parent accounts add up their child accounts."
          : "Parent accounts are recalculated from their child accounts, so totals are not double-counted."} Nothing is saved until you confirm.</p>
        <label className="field pl-import-name">
          <span>Upload version name</span>
          <input type="text" value={versionName} maxLength={80} disabled={busy}
            placeholder={editing ? `Version ${editing.id}` : "Example: Nov 2026 management accounts"}
            onChange={e => setVersionName(e.target.value)} />
          <small>Optional. Leave blank to use {editing ? `"Version ${editing.id}"` : "the version number"}.</small>
        </label>
        {!preview && <div className="account-import-preview pl-import-companies">
          <table aria-label="Companies to import">
            <thead><tr><th>Company</th><th>{cfg.fileLabel}</th><th></th></tr></thead>
            <tbody>{companies.map(c => <tr key={c.id}>
              <td>{c.name}</td>
              <td>
                <input ref={el => { inputs.current[c.id] = el; }} id={`pl-file-${c.id}`} type="file" accept=".xlsx" hidden disabled={busy}
                  aria-label={`Upload file for ${c.name}`}
                  onChange={e => { const f = e.target.files?.[0]; setError("");
                    setFiles(s => { const next = { ...s }; if (f) next[c.id] = f; else delete next[c.id]; return next; }); }} />
                {files[c.id] ? <span className="pl-import-filename">{files[c.id].name}{currentFiles(c.id).length > 0 && <small className="pl-import-empty"> · replaces {currentFiles(c.id).join(", ")}</small>}</span>
                  : currentFiles(c.id).length ? <span>Current: {currentFiles(c.id).join(", ")}</span> : <span className="pl-import-empty">No file</span>}
              </td>
              <td className="pl-import-actions">
                <button className="btn" type="button" disabled={busy} onClick={() => inputs.current[c.id]?.click()}>
                  {files[c.id] ? "Change" : currentFiles(c.id).length ? "Replace" : "Upload"}</button>
                {files[c.id] && <button className="btn" type="button" disabled={busy} aria-label={`Remove file for ${c.name}`}
                  onClick={() => { setFiles(s => { const next = { ...s }; delete next[c.id]; return next; });
                    const el = inputs.current[c.id]; if (el) el.value = ""; }}>Remove</button>}
              </td>
            </tr>)}</tbody>
          </table>
        </div>}
        {selected.length > 0 && !preview && <p>{selected.length} of {companies.length} companies have a file.</p>}
        {error && <p role="alert">{error}</p>}
        {busy && <p role="status">Processing…</p>}
        {preview && <>
          <h3>Preview</h3>
          <p>{entries.length} statement{entries.length === 1 ? "" : "s"} · {new Set(entries.map(e => assignments[e.key]?.companyId).filter(id => id != null)).size} compan{new Set(entries.map(e => assignments[e.key]?.companyId).filter(id => id != null)).size === 1 ? "y" : "ies"} · this preview expires in 30 minutes.</p>
          {invalid > 0 && <div className="pl-import-blocked" role="alert">
            <p><strong>Import blocked.</strong> {invalid} statement{invalid === 1 ? " has" : "s have"} errors, so nothing can be imported until every line is valid.
              {invalidLines.some(x => missingFromChart(x.line)) && ` Add the accounts below to Chart of Accounts (under a ${cfg.categoryHint} category),`} then Reset and upload again.</p>
            {invalidLines.length > 0 && <div className="account-import-preview">
              <table aria-label="Invalid line items">
                <thead><tr><th>Company</th><th>File</th><th>Row</th><th>Account code</th><th>Account name</th><th>Problem</th></tr></thead>
                <tbody>{invalidLines.map(({ entry, line }) => <tr key={entry.key + line.row} className="import-invalid">
                  <td>{companyName(assignments[entry.key]?.companyId ?? null) || "—"}</td>
                  <td>{entry.filename}</td><td>{line.row}</td>
                  <td><strong>{line.code}</strong></td><td>{line.name}</td>
                  <td>{line.errors.join(" ")}</td>
                </tr>)}</tbody>
              </table>
            </div>}
          </div>}
          {unassigned > 0 && <p role="alert">Select a company for every statement.</p>}
          {duplicates.size > 0 && <p role="alert">The same company and month appears in more than one statement. Change the company or {cfg.mtdLabel}.</p>}
          <div className="account-import-preview pl-import-entries">
            <table aria-label={`${cfg.report} import statements`}>
              <thead><tr>{["Company", "File", "Months", cfg.mtdLabel, "Accounts", cfg.checkLabel, "Status", ""].map(h => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{entries.map(e => {
                const a = assignments[e.key];
                const hasMtd = e.columns.some(c => c.kind === "mtd");
                const mismatches = e.checks.filter(c => !c.matches).length;
                const status = entryInvalid(e) ? "Errors" : duplicates.has(e.key) ? "Duplicate month" : a?.companyId == null ? "Choose company" : "Ready";
                return <tr key={e.key} className={entryInvalid(e) || duplicates.has(e.key) ? "import-invalid" : ""}>
                  <td>{companyName(a?.companyId ?? null) || "—"}</td>
                  <td>{e.filename}{e.sheet && <><br /><small>Sheet: {e.sheet}</small></>}</td>
                  <td>{periodsOf(e).filter(Boolean).sort().map(p => monthLabel(p!)).join(", ") || "—"}</td>
                  <td>{hasMtd ? <input type="month" aria-label={`${cfg.mtdLabel} for ${e.filename}`} value={a?.mtd ?? ""}
                    onChange={ev => setAssignments(s => ({ ...s, [e.key]: { ...s[e.key], mtd: ev.target.value } }))} /> : "—"}</td>
                  <td>{e.lines.length}</td>
                  <td>{e.checks.length === 0 ? "No totals in file" : mismatches ? `${mismatches} difference${mismatches === 1 ? "" : "s"}` : "Matches"}</td>
                  <td>{status}</td>
                  <td><button className="btn" type="button" onClick={() => setOpenEntry(openEntry === e.key ? null : e.key)}>
                    {openEntry === e.key ? "Hide" : "View"}</button></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          {entries.filter(e => e.key === openEntry).map(e => {
            const columns = e.columns.filter(c => c.kind !== "ignored");
            const a = assignments[e.key];
            const labels = columns.map(c => c.kind === "mtd" ? `${kind === "balance_sheet" ? "As at" : "M-T-D"} (${a?.mtd ? monthLabel(a.mtd) : "?"})` : c.label);
            return <div key={e.key} className="pl-import-detail">
              <h3>{e.filename} → {companyName(a?.companyId ?? null) || "No company selected"}</h3>
              {e.errors.map(m => <p key={m} role="alert">{m}</p>)}
              {e.warnings.map(m => <p key={m}>{m}</p>)}
              {e.checks.length > 0 && <div className="account-import-preview">
                <table aria-label="AutoCount totals check">
                  <thead><tr><th>Total</th>{labels.map(l => <th key={l} className="num">{l}</th>)}</tr></thead>
                  <tbody>{[...new Set(e.checks.map(c => c.label))].map(label => <tr key={label}>
                    <td>{label}</td>
                    {columns.map(col => { const c = e.checks.find(x => x.label === label && x.column === col.label)!;
                      return <td key={col.label} className={`num${c.matches ? "" : " import-invalid"}`}
                        title={c.matches ? "Matches the AutoCount file" : `File ${formatAmount(c.file)} · calculated ${formatAmount(c.calculated)}`}>
                        {formatAmount(c.calculated)}{c.matches ? " ✓" : " ✗"}</td>; })}
                  </tr>)}</tbody>
                </table>
              </div>}
              <div className="account-import-preview">
                <table aria-label={`${cfg.report} import rows`}>
                  <thead><tr><th>Row</th><th>Account</th><th>Description</th>{labels.map(l => <th key={l} className="num">{l}</th>)}<th>Validation</th></tr></thead>
                  <tbody>{e.lines.map(l => <tr key={l.row} className={l.errors.length ? "import-invalid" : ""}>
                    <td>{l.row}</td><td>{l.code}</td>
                    <td style={{ paddingLeft: 10 + l.depth * 16 }}>{l.name}</td>
                    {l.fileAmounts.map((v, i) => <td key={i} className="num">{formatAmount(v)}</td>)}
                    <td>{l.errors.join(" ") || "Valid"}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            </div>;
          })}
        </>}
      </div>
      <div className="modal-footer">
        <button className="btn" disabled={busy} onClick={() => act(() => discard(true))}>{tab === "upload" ? "Cancel" : "Close"}</button>
        {tab === "upload" && <>
        <button className="btn" disabled={busy || (!selected.length && !preview)} onClick={() => act(() => discard(false))}>Reset</button>
        {!preview ? <button className="btn primary" disabled={!selected.length || busy} onClick={() => act(upload)}>Preview upload</button> :
          <button className="btn primary" disabled={busy || !canConfirm} onClick={() => act(async () => {
            const result = await request(`/${preview.id}/confirm`, "POST", {
              ...(editing ? { versionId: editing.id } : {}),
              name: versionName.trim(),
              assignments: entries.map(e => {
                const a = assignments[e.key];
                const [year, month] = (a.mtd || "").split("-").map(Number);
                return { key: e.key, companyId: a.companyId, mtd: e.columns.some(c => c.kind === "mtd") && year ? { year, month } : null };
              }),
            });
            onImported(result);
          })}>{editing ? `Save changes to ${versionLabel(editing)}` : "Confirm import"}</button>}
        </>}
      </div>
    </section>
  </div>;
}

type Version = {
  id: number; name: string | null; created_at: string; applied_at: string; edited_at: string | null; unlinked_at: string | null; edited_by: string | null; filenames: string[]; created_by: string;
  period_count: number; active_count: number; companies: { id: number; name: string; months: string; filenames: string[] }[];
};
const versionLabel = (v: { id: number; name: string | null }) => v.name || `Version ${v.id}`;
const dateTime = (value: string) => new Date(value).toLocaleString("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });

function UploadVersions({ kind, scopeCompanyId, disabled, onApplied, onEdit, editDisabled, editingId }: {
  kind: ImportKind; scopeCompanyId: number; disabled: boolean; onApplied: (id: number) => void;
  onEdit: (version: Version) => void; editDisabled: boolean; editingId: number | null;
}) {
  const cfg = IMPORT_KINDS[kind];
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<{ id: number; action: "apply" | "unlink" } | null>(null);
  // Unlink is offered on Profit and Loss only (user request).
  const canUnlink = kind === "profit_loss";
  const [renaming, setRenaming] = useState<{ id: number; name: string } | null>(null);
  const versions = useQuery<Version[]>({
    queryKey: [cfg.versionsKey],
    queryFn: async () => {
      const r = await fetch(`/api/${cfg.api}?company=${scopeCompanyId}`);
      if (!r.ok) throw Error("Unable to load upload versions.");
      return r.json();
    },
  });
  const apply = useMutation({
    mutationFn: async ({ id, action }: { id: number; action: "apply" | "unlink" }) => {
      const r = await fetch(`/api/${cfg.api}/versions/${id}/${action}?company=${scopeCompanyId}`, { method: "POST" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(body.error || `Unable to ${action} this version.`);
      return { id, action };
    },
    onSuccess: ({ id, action }) => {
      setConfirming(null);
      queryClient.invalidateQueries({ queryKey: [cfg.versionsKey] });
      queryClient.invalidateQueries({ queryKey: [cfg.reportKey] });
      if (action === "apply") onApplied(id);
    },
  });
  const rename = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      const r = await fetch(`/api/${cfg.api}/versions/${id}?company=${scopeCompanyId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim() }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(body.error || "Unable to rename this version.");
    },
    onSuccess: () => {
      setRenaming(null);
      queryClient.invalidateQueries({ queryKey: [cfg.versionsKey] });
      queryClient.invalidateQueries({ queryKey: [cfg.reportKey] });
    },
  });
  const latest = versions.data?.[0]?.id;
  return <section className="pl-import-versions" aria-label="Upload versions">
    <p>Every confirmed upload is saved as a version. Apply an earlier version to use its figures again; newer versions stay in the list and can be applied back at any time.</p>
    {versions.isPending ? <p role="status">Loading upload versions…</p> :
      versions.isError ? <p role="alert">{(versions.error as Error).message} <button className="btn" onClick={() => versions.refetch()}>Retry</button></p> :
      !versions.data.length ? <p className="pl-import-empty">No uploads yet. Your first confirmed upload will appear here as Version 1.</p> :
      <div className="account-import-preview">
        <table aria-label="Upload versions">
          <thead><tr>{["Version", "Uploaded", "By", "Companies", "Status", ""].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{versions.data.map(v => {
            const status = v.unlinked_at ? "Unlinked" : v.active_count === v.period_count ? "In use" : v.active_count > 0 ? `Partly in use (${v.active_count} of ${v.period_count} months)` : "Not in use";
            return <tr key={v.id} className={v.active_count ? "pl-version-active" : ""}>
              <td>{renaming?.id === v.id ? <form className="pl-version-rename" onSubmit={e => { e.preventDefault(); rename.mutate(renaming); }}>
                  <input type="text" autoFocus maxLength={80} value={renaming.name} disabled={rename.isPending}
                    aria-label={`Name for version ${v.id}`} placeholder={`Version ${v.id}`}
                    onChange={e => setRenaming({ id: v.id, name: e.target.value })}
                    onKeyDown={e => { if (e.key === "Escape") setRenaming(null); }} />
                  <div>
                    <button className="btn primary" type="submit" disabled={rename.isPending}>{rename.isPending ? "Saving…" : "Save"}</button>
                    <button className="btn" type="button" disabled={rename.isPending} onClick={() => setRenaming(null)}>Cancel</button>
                  </div>
                  <small>Leave blank to use "Version {v.id}".</small>
                </form> : <>
                  <strong>{versionLabel(v)}</strong>{v.id === latest && <span className="pl-version-tag">Latest</span>}
                  {v.name && <><br /><small>Version {v.id}</small></>}
                  <br /><button className="text-link" type="button" disabled={disabled || renaming !== null}
                    aria-label={`Rename version ${v.id}`} onClick={() => { rename.reset(); setRenaming({ id: v.id, name: v.name ?? "" }); }}>Rename</button>
                </>}</td>
              <td>{dateTime(v.created_at)}{v.applied_at !== v.created_at && <><br /><small>Applied {dateTime(v.applied_at)}</small></>}
                {v.edited_at && <><br /><small>Edited {dateTime(v.edited_at)}{v.edited_by ? ` by ${v.edited_by}` : ""}</small></>}</td>
              <td>{v.created_by}</td>
              <td>{v.companies.map(c => <div key={c.name}>{c.name}</div>)}</td>
              <td>{status}</td>
              <td className="pl-import-actions">
                {confirming?.id === v.id ? <>
                  <button className="btn primary" type="button" disabled={disabled || apply.isPending}
                    aria-label={`Confirm ${confirming.action} version ${v.id}`} onClick={() => apply.mutate(confirming)}>
                    {confirming.action === "apply" ? "Confirm apply" : "Confirm unlink"}</button>
                  <button className="btn" type="button" disabled={apply.isPending} onClick={() => setConfirming(null)}>Cancel</button>
                </> : <>
                  <button className="btn" type="button" disabled={editDisabled || editingId === v.id}
                    aria-label={`Edit version ${v.id}`} onClick={() => onEdit(v)}>{editingId === v.id ? "Editing" : "Edit"}</button>
                  <button className="btn" type="button" disabled={disabled || apply.isPending || v.active_count === v.period_count}
                    aria-label={`Apply version ${v.id}`} onClick={() => { apply.reset(); setConfirming({ id: v.id, action: "apply" }); }}>Apply</button>
                  {canUnlink && <button className="btn" type="button" disabled={disabled || apply.isPending || v.active_count === 0}
                    aria-label={`Unlink version ${v.id}`} onClick={() => { apply.reset(); setConfirming({ id: v.id, action: "unlink" }); }}>Unlink</button>}
                </>}
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    {confirming?.action === "apply" && <p role="status">Applying Version {confirming.id} replaces the figures currently shown for its companies and months. Other versions are kept.</p>}
    {confirming?.action === "unlink" && <p role="status">Unlinking Version {confirming.id} immediately resets its companies and months to zero, as if no file was uploaded. The version is kept, so you can Apply it again later.</p>}
    {apply.isError && <p role="alert">{(apply.error as Error).message}</p>}
    {rename.isError && <p role="alert">{(rename.error as Error).message}</p>}
  </section>;
}
