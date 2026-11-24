import { useState } from "react";

const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function CompanyFiscalYearDialog({ company, onClose, onSaved }: {
  company: { id: number; name: string; year_end: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const initial = /^\d{2}\/\d{2}$/.test(company.year_end) ? company.year_end.split("/").map(Number) : [];
  const [day, setDay] = useState(initial[0] || 0);
  const [month, setMonth] = useState(initial[1] || 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const daysInMonth = (value: number) => new Date(Date.UTC(2000, value, 0)).getUTCDate();
  const valid = month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(month);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setError("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(`/api/companies/${company.id}/fiscal-year`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year_end: `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}` }),
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Unable to save the financial year end.");
      onSaved();
    } catch (err: any) {
      setError(controller.signal.aborted ? "Saving timed out. Please try again." : err.message);
    } finally { window.clearTimeout(timeout); setBusy(false); }
  }

  return <div className="modal-backdrop">
    <section className="modal" role="dialog" aria-modal="true" aria-labelledby="fiscal-year-title">
      <div className="modal-heading"><div><h2 id="fiscal-year-title">Fiscal Year</h2><p>{company.name}</p></div></div>
      <form onSubmit={save}>
        <p>Select this company's annual financial year-end date.</p>
        <div className="form-grid">
          <label className="field"><span>Month</span>
            <select aria-label="Financial year-end month" autoFocus value={month} disabled={busy}
              onChange={event => {
                const value = Number(event.target.value);
                setMonth(value);
                if (value) setDay(current => Math.min(current, daysInMonth(value)));
              }}>
              <option value={0} disabled>Select month</option>
              {months.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
            </select>
          </label>
          <label className="field"><span>Day</span>
            <select aria-label="Financial year-end day" value={day} disabled={busy} onChange={event => setDay(Number(event.target.value))}>
              <option value={0} disabled>Select day</option>
              {Array.from({ length: month >= 1 && month <= 12 ? daysInMonth(month) : 31 }, (_, index) =>
                <option key={index + 1} value={index + 1}>{index + 1}</option>)}
            </select>
          </label>
        </div>
        <p className="form-hint">This updates only the selected company's year-end setting. Existing transactions and report period selections are unchanged.</p>
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          <button className="btn" type="button" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="btn primary" type="submit" disabled={busy || !valid}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </section>
  </div>;
}
