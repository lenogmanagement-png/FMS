import { useState } from "react";

export function AccountResetDialog({ companyId, companyName, onClose, onReset }: {
  companyId: string; companyName: string; onClose: () => void; onReset: (count: number) => void;
}) {
  const [preview, setPreview] = useState<{ id: string; count: number } | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/accounts/${preview ? "reset" : "reset-preview"}?company=${encodeURIComponent(companyId)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preview ? { previewId: preview.id, confirmation } : {}),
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
        <p>Company: <strong>{companyName}</strong></p>
        <p>This permanently deletes <strong>all accounts</strong> for this company, including uploaded, manually created, parent and child accounts—not just the rows currently filtered or displayed.</p>
        <p>Account categories and other companies remain unchanged. This cannot be undone here. Accounts linked to financial records, budgets or bank accounts will block the entire reset; those records will not be deleted.</p>
      </div>
      {preview && <label className="field"><span>Type RESET to confirm deletion of {preview.count} accounts</span>
        <input autoFocus value={confirmation} onChange={e => setConfirmation(e.target.value)} disabled={busy} autoComplete="off" />
      </label>}
      {error && <p role="alert">{error}</p>}
      <div className="modal-footer">
        <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="btn account-reset-danger" disabled={busy || (!!preview && confirmation !== "RESET")} onClick={submit}>
          {busy ? "Processing…" : preview ? "Delete all accounts" : "Continue to confirmation"}
        </button>
      </div>
    </section>
  </div>;
}
