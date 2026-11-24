import { useState } from "react";

export function AccountCategorySelect({ code, value, categories, disabled, onSave }: {
  code: string;
  value: number | null;
  categories: { id: number; name: string }[];
  disabled: boolean;
  onSave: (categoryId: number | null) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  return <div>
    <select aria-label={`Category for account ${code}`} value={value ?? ""}
      disabled={disabled || saving} aria-busy={saving}
      onChange={async event => {
        const next = event.target.value ? Number(event.target.value) : null;
        setSaving(true);
        setError("");
        try { await onSave(next); }
        catch (error: any) { setError(error.message || "Unable to save category. Please try again."); }
        finally { setSaving(false); }
      }}>
      <option value="">Uncategorized</option>
      {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
    </select>
    {saving && <small role="status">Saving…</small>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
