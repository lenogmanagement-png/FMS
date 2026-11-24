import { useState } from "react";

export function AccountResetDialog({ companyId, companyName, onClose, onReset }: {
  companyId: string; companyName: string; onClose: () => void; onReset: (count: number) => void;
}) {
  const [preview, setPreview] = useState<{ id: string; count: number; companyCount: number } | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/accounts/${preview ? "reset" : "reset-preview"}?company=${encodeURIComponent(companyId)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preview ? { previewId: preview.id, confirmation, scope: "all-companies" } : {}),
        signal: AbortSignal.timeout(30000),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Reset failed.");
      if (preview) onReset(result.deleted);
      else setPreview(result);
    } catch (e: any) {
      setError(e.name === "TimeoutError" ? "Request timed out. Retry to check the result safely." : e.message);
    } finally { setBusy(false); }
  }
  return <div className="modal-backdrop">
    <section className="modal" role="alertdialog" aria-modal="true" aria-labelledby="reset-title" aria-describedby="reset-warning">
      <div className="modal-heading"><h2 id="reset-title">{preview ? "Final confirmation" : "Reset Chart of Accounts?"}</h2></div>
      <div id="reset-warning">
        <p><strong>Warning: this affects ALL companies, including archived companies.</strong></p>
        <p>This permanently deletes the shared Chart of Accounts and every company's account records, including uploaded, manually created, parent and child accounts—not just the selected company or visible rows.</p>
        <p>Category headings and financial records are kept. If any company has accounts linked to financial records, budgets or bank accounts, the entire reset is blocked. This cannot be undone here.</p>
      </div>
      {preview && <label className="field"><span>Type RESET ALL COMPANIES to delete {preview.count} shared accounts across {preview.companyCount} companies</span>
        <input autoFocus value={confirmation} onChange={e => setConfirmation(e.target.value)} disabled={busy} autoComplete="off" />
      </label>}
      {error && <p role="alert">{error}</p>}
      <div className="modal-footer">
        <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="btn account-reset-danger" disabled={busy || (!!preview && confirmation !== "RESET ALL COMPANIES")} onClick={submit}>
          {busy ? "Processing…" : preview ? "Delete accounts for all companies" : "Continue to confirmation"}
        </button>
      </div>
    </section>
  </div>;
}
