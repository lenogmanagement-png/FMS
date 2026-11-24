import ExcelJS from "exceljs";

export const categoryTypes: Record<string, string> = {
  Capital: "equity", "Retained Earnings": "equity",
  "Non-Current Asset": "asset", "Other Assets": "asset", "Current Asset": "asset",
  "Current Liability": "liability", Sales: "revenue", "Sales Adjustment": "revenue",
  "Cost of Goods Sold": "cost", "Other Income": "revenue", Expenses: "expense", Tax: "expense",
  "Non-Current Liability": "liability",
};
export type ImportAccount = {
  row: number; code: string; parent_code: string | null; name: string;
  category: string; category_id: number | null; type: string; currency: string;
  action: "Create" | "Skip"; errors: string[];
};
export async function parseAccountWorkbook(path: string, categories: { id: number; name: string }[], existing: any[]) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(path);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("No worksheet found.");
  if (sheet.rowCount > 5001) throw new Error("Maximum 5,000 accounts per upload.");
  const required = ["Acc. No.", "Parent Acc. No.", "Description", "Account Type", "Currency"];
  const headers = new Map<string, number>();
  sheet.getRow(1).eachCell((cell, index) => headers.set(cell.text.trim().toLowerCase(), index));
  for (const header of required) if (!headers.has(header.toLowerCase())) throw new Error(`Missing column: ${header}`);
  const byCode = new Map(existing.map(a => [a.code, a]));
  const rows: ImportAccount[] = [];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const values = required.map(h => row.getCell(headers.get(h.toLowerCase())!).text.trim());
    if (values.every(v => !v)) return;
    const [code, parent, name, categoryName, currency] = values;
    const category = categories.find(c => c.name.toLowerCase() === categoryName.toLowerCase());
    const errors: string[] = [];
    if (!/^\d{3,8}(?:-\d{1,8})?$/.test(code)) errors.push("Invalid account code; use digits with an optional hyphen.");
    if (name.length < 3 || name.length > 250) errors.push("Description must be 3–250 characters.");
    if (!category || !categoryTypes[category.name]) errors.push(`Unknown Account Type: ${categoryName || "(empty)"}`);
    if (!Intl.supportedValuesOf("currency").includes(currency.toUpperCase())) errors.push("Use a valid three-letter currency code.");
    rows.push({ row: index, code, parent_code: parent || null, name, category: category?.name ?? categoryName,
      category_id: category?.id ?? null, type: category ? categoryTypes[category.name] : "",
      currency: currency.toUpperCase(), action: byCode.has(code) ? "Skip" : "Create", errors });
  });
  if (!rows.length) throw new Error("The worksheet has no accounts.");
  const occurrences = new Map<string, number>();
  rows.forEach(r => occurrences.set(r.code, (occurrences.get(r.code) ?? 0) + 1));
  // Existing accounts are not overwritten, so their hierarchy takes precedence.
  const hierarchy = new Map<string, any>(rows.map(r => [r.code, r]));
  existing.forEach(a => hierarchy.set(a.code, a));
  for (const row of rows) {
    if (occurrences.get(row.code)! > 1) row.errors.push("Duplicate account code in the uploaded file.");
    if (row.action === "Skip") continue;
    if (row.parent_code) {
      const parent = hierarchy.get(row.parent_code);
      if (!parent) row.errors.push(`Parent account ${row.parent_code} was not found.`);
      else if (parent.type !== row.type) row.errors.push("Parent and child must use the same ledger classification.");
    }
    const seen = new Set([row.code]);
    let parent = row.parent_code;
    while (parent && hierarchy.has(parent)) {
      if (seen.has(parent)) { row.errors.push("Circular parent-account relationship."); break; }
      seen.add(parent);
      parent = hierarchy.get(parent).parent_code;
    }
  }
  return rows;
}
