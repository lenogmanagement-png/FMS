import { useRef, useState } from "react";

type Row = { row: number; code: string; parent_code: string | null; name: string; category: string; type: string; currency: string; action: string; errors: string[] };
type Preview = { id: string; rows: Row[]; filename: string };

export function AccountImportDialog({ companyId, companyName, onClose, onImported }: {
  companyId: string; companyName: string;
  onClose: () => void;
  onImported: (result: { inserted: number; skipped: number }) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const scope = `company=${encodeURIComponent(companyId)}`;
  async function request(path: string, method: string, body?: FormData) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch(`/api/account-imports${path}?${scope}`, { method, body, signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Import request failed.");
      return result;
    } finally { window.clearTimeout(timer); }
  }
  async function act(action: () => Promise<void>) {
    setBusy(true); setError("");
    try { await action(); }
    catch (e: any) { setError(e.name === "AbortError" ? "The request timed out. You can retry safely; confirmed imports are not duplicated." : e.message); }
    finally { setBusy(false); }
  }
  async function discard(close: boolean) {
    if (preview) await request(`/${preview.id}`, "DELETE");
    setPreview(null); setFile(null);
    if (input.current) input.current.value = "";
    if (close) onClose();
  }
  const invalid = preview?.rows.filter(r => r.errors.length).length ?? 0;
  const creates = preview?.rows.filter(r => r.action === "Create").length ?? 0;
  return <div className="modal-backdrop">
    <section className="modal wide account-import-dialog" role="dialog" aria-modal="true" aria-labelledby="account-import-title">
      <div className="modal-heading"><div>
        <h2 id="account-import-title">Import Chart of Accounts</h2>
        <p><strong>Universal Chart of Accounts · All companies</strong></p>
      </div></div>
      <div className="account-import-body">
        <p>Upload an .xlsx file with Acc. No., Parent Acc. No., Description, Account Type, and Currency columns. Account Type maps to your category rows.</p>
        <p>Confirmed accounts are shared with all existing and future companies. Existing codes are skipped, never overwritten. Currency labels are preserved for reference; ledger calculations remain in MYR with no currency conversion. No accounts are saved until you confirm.</p>
        <label className="field"><span>Excel workbook</span>
          <input ref={input} type="file" accept=".xlsx" disabled={busy || !!preview}
            onChange={e => { setFile(e.target.files?.[0] ?? null); setError(""); }} />
        </label>
        {error && <p role="alert">{error}</p>}
        {busy && <p role="status">Processing…</p>}
        {preview && <>
          <h3>Preview: {preview.filename}</h3>
          <p>{preview.rows.length} rows · {creates} new accounts · {preview.rows.length - creates} skipped · {invalid} invalid rows</p>
          <p>Ledger classification is separate from the file’s Account Type category. Review both below. This preview expires in 30 minutes.</p>
          {invalid > 0 && <p role="alert">Correct the highlighted rows in your file, then Reset and upload again. Import is blocked until all rows are valid.</p>}
          <div className="account-import-preview">
            <table aria-label="Account import preview">
              <thead><tr>{["Row", "Account code", "Parent code", "Description", "Account Type / Category", "Ledger classification", "Currency", "Action", "Validation"].map(h => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{preview.rows.map(row => <tr key={row.row} className={row.errors.length ? "import-invalid" : ""}>
                <td>{row.row}</td><td>{row.code}</td><td>{row.parent_code || "—"}</td>
                <td>{row.name}</td><td>{row.category}</td><td>{row.type}</td><td>{row.currency}</td>
                <td>{row.action}</td><td>{row.errors.join(" ") || "Valid"}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </>}
      </div>
      <div className="modal-footer">
        <button className="btn" disabled={busy} onClick={() => act(() => discard(true))}>Cancel</button>
        <button className="btn" disabled={busy || (!file && !preview)} onClick={() => act(() => discard(false))}>Reset</button>
        {!preview ? <button className="btn primary" disabled={!file || busy} onClick={() => act(async () => {
          const data = new FormData(); data.append("file", file!);
          setPreview(await request("/preview", "POST", data));
        })}>Preview upload</button> :
          <button className="btn primary" disabled={busy || invalid > 0 || creates === 0} onClick={() => act(async () => {
            const result = await request(`/${preview.id}/confirm`, "POST");
            onImported(result);
          })}>Confirm import</button>}
      </div>
    </section>
  </div>;
}
