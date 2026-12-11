/**
 * The AutoCount import dialog (Profit and Loss, Balance Sheet, Budget).
 *
 * A lesson uploads one of the practice files in client/public/tutorial/. The
 * browser cannot read a workbook here, so the preview is the one the real
 * import parser produced for that same file (practice-previews.json, made by
 * scripts/make-tutorial-practice-files.ts). Any other file gets a preview with
 * an error, as an unreadable file does in LFMS. Versions, confirm and apply
 * keep their state in memory for the lesson.
 */
import practice from "./practice-previews.json";
import { nowIso, ok, type Json, type Routes, type SandboxContext } from "../sandbox-kit";
import type { SandboxRequest } from "../types";
import { DEMO_COMPANY_IDS } from "./finance";


const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const COMPANY_NAMES: Record<number, string> = {
  0: "Consolidated (all companies)",
  900001: "DEMO ALPHA SDN BHD",
  900002: "DEMO BETA SERVICES SDN BHD",
  900003: "DEMO GAMMA ENGINEERING SDN BHD",
  900004: "DEMO DELTA MARINE SDN BHD",
};

type Version = { id: number; name: string | null; created_at: string; applied_at: string; created_by: string; filenames: string[]; periods: string[] };
type Kind = { api: string; practice: Json | null; versions: Version[] };

const period = (companyId: number, year: number, month: number) => `${companyId}|${year}-${String(month).padStart(2, "0")}`;
const range = (companyIds: number[], year: number, from: number, to: number) =>
  companyIds.flatMap((c) => Array.from({ length: to - from + 1 }, (_, i) => period(c, year, from + i)));

function seedVersions(api: string): Version[] {
  const by = "Sarah Tan";
  if (api === "budget-imports")
    return [{ id: 900702, name: "DEMO Budget 2026", created_at: "2026-01-08T02:00:00.000Z", applied_at: "2026-01-08T02:00:00.000Z", created_by: by,
      filenames: ["DEMO Budget 2026.xlsx"], periods: range([0], 2026, 1, 12) }];
  const report = api === "balance-sheet-imports" ? "Balance Sheet" : "Profit and Loss";
  return [
    { id: api === "balance-sheet-imports" ? 900703 : 900701, name: "DEMO October close", created_at: "2026-11-05T01:00:00.000Z",
      applied_at: "2026-11-05T01:00:00.000Z", created_by: by, filenames: DEMO_COMPANY_IDS.map((c) => `${COMPANY_NAMES[c]} ${report} Oct 2026.xlsx`),
      periods: range(DEMO_COMPANY_IDS, 2026, 1, 10) },
    { id: api === "balance-sheet-imports" ? 900704 : 900700, name: "DEMO September close", created_at: "2026-10-06T01:00:00.000Z",
      applied_at: "2026-10-06T01:00:00.000Z", created_by: by, filenames: DEMO_COMPANY_IDS.map((c) => `${COMPANY_NAMES[c]} ${report} Sep 2026.xlsx`),
      periods: range(DEMO_COMPANY_IDS, 2026, 1, 9) },
  ];
}

/** Who holds each company month: the version applied to it most recently. */
function holders(versions: Version[]): Map<string, number> {
  const held = new Map<string, number>();
  for (const v of [...versions].sort((a, b) => a.applied_at.localeCompare(b.applied_at))) for (const p of v.periods) held.set(p, v.id);
  return held;
}

function monthsLabel(periods: string[]): string {
  const months = periods.map((p) => p.split("|")[1]).sort();
  const label = (m: string) => `${MON[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
  return months.length === 1 ? label(months[0]) : `${label(months[0])} – ${label(months[months.length - 1])}`;
}

function versionView(v: Version, held: Map<string, number>): Json {
  const companies = [...new Set(v.periods.map((p) => Number(p.split("|")[0])))];
  return {
    id: v.id, name: v.name, created_at: v.created_at, applied_at: v.applied_at, edited_at: null, edited_by: null,
    filenames: v.filenames, created_by: v.created_by, period_count: v.periods.length,
    active_count: v.periods.filter((p) => held.get(p) === v.id).length,
    companies: companies.map((id) => {
      const own = v.periods.filter((p) => p.startsWith(`${id}|`));
      return { id, name: COMPANY_NAMES[id] ?? `Company ${id}`, months: monthsLabel(own), filenames: v.filenames.filter((f) => f.includes(COMPANY_NAMES[id] ?? "?")) };
    }),
  };
}

function previewFor(kind: Kind, req: SandboxRequest, n: number): Json {
  const files = ((req.body?.files as { name: string }[]) ?? []);
  let chosen: number[] = [];
  try { chosen = JSON.parse(String((req.body?.fields as Json)?.companyIds ?? "[]")); } catch { /* keep none */ }
  const entries = files.map((file, i) => {
    const known = kind.practice && file.name === kind.practice.filename;
    const base = known ? structuredClone(kind.practice!) : {
      filename: file.name, sheet: "", columns: [], mtdDefault: null, lines: [], warnings: [], checks: [],
      errors: ["The tutorial reads only its practice file. Download it from the lesson card and upload that file."],
    };
    return { ...base, key: `tutorial-${n}-${i}`, suggestedCompanyId: chosen[i] ?? null };
  });
  return { id: `tutorial-preview-${n}`, entries, companies: Object.entries(COMPANY_NAMES).filter(([id]) => id !== "0")
    .map(([id, name]) => ({ id: Number(id), name, short_name: name })) };
}

export function registerImports(routes: Routes, ctx: SandboxContext): void {
  const kinds: Kind[] = [
    { api: "profit-loss-imports", practice: practice.profit_loss as unknown as Json, versions: seedVersions("profit-loss-imports") },
    { api: "balance-sheet-imports", practice: practice.balance_sheet as unknown as Json, versions: seedVersions("balance-sheet-imports") },
    { api: "budget-imports", practice: null, versions: seedVersions("budget-imports") },
  ];
  let previews = 0;
  let nextVersion = 990801;
  const pending = new Map<string, { kind: Kind; preview: Json }>();
  for (const kind of kinds) {
    const base = `/api/${kind.api}`;
    routes.get(base, () => {
      const held = holders(kind.versions);
      return [...kind.versions].sort((a, b) => b.id - a.id).map((v) => versionView(v, held));
    });
    routes.add("POST", `${base}/preview`, (req) => {
      const preview = previewFor(kind, req, ++previews);
      pending.set(preview.id as string, { kind, preview });
      return ok(preview);
    });
    routes.add("DELETE", new RegExp(`^${base}/(tutorial-preview-\\d+)$`), (_req, m) => {
      pending.delete(m[1]);
      return ok({ ok: true });
    });
    routes.add("POST", new RegExp(`^${base}/(tutorial-preview-\\d+)/confirm$`), (req, m) => {
      const found = pending.get(m[1]);
      if (!found) return { status: 404, body: { error: "Preview not found. Upload the files again." } };
      const entries = found.preview.entries as Json[];
      const assignments = (req.body?.assignments as { key: string; companyId: number; mtd: { year: number; month: number } | null }[]) ?? [];
      const periods: string[] = [];
      for (const a of assignments) {
        const entry = entries.find((e) => e.key === a.key);
        for (const c of ((entry?.columns as Json[]) ?? []).filter((c) => c.kind !== "ignored")) {
          const p = c.kind === "mtd" ? a.mtd : { year: c.year as number, month: c.month as number };
          if (!p) return { status: 400, body: { error: `${entry?.filename}: choose the month for the M-T-D column.` } };
          periods.push(period(a.companyId, p.year, p.month));
        }
      }
      const name = String(req.body?.name ?? "").trim() || null;
      const now = nowIso();
      const version: Version = { id: nextVersion++, name, created_at: now, applied_at: now, created_by: ctx.userName,
        filenames: [...new Set(entries.map((e) => String(e.filename)))], periods };
      kind.versions.push(version);
      pending.delete(m[1]);
      return ok({ versionId: version.id, name, edited: false, companies: new Set(assignments.map((a) => a.companyId)).size, months: periods.length, values: 0 });
    });
    routes.add("POST", new RegExp(`^${base}/versions/(\\d+)/apply$`), (_req, m) => {
      const v = kind.versions.find((x) => x.id === Number(m[1]));
      if (!v) return { status: 404, body: { error: "Upload version not found." } };
      v.applied_at = nowIso();
      return ok({ ok: true });
    });
    routes.add("PATCH", new RegExp(`^${base}/versions/(\\d+)$`), (req, m) => {
      const v = kind.versions.find((x) => x.id === Number(m[1]));
      if (!v) return { status: 404, body: { error: "Upload version not found." } };
      v.name = String(req.body?.name ?? "").trim() || null;
      return ok({ ok: true });
    });
  }
}
