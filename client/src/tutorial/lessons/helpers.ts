import type { LessonStep, Text } from "../types";

export const t = (en: string, ms: string): Text => ({ en, ms });

/** Upper-cased, trimmed text, for comparing what a learner typed. */
export const norm = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ").toUpperCase();

/** A step the learner reads and moves on from with Next. */
export function readStep(id: string, title: Text, body: Text, extra: Partial<LessonStep> = {}): LessonStep {
  return { id, title, body, check: { kind: "next" }, ...extra };
}

/** A step that passes once the learner opens LFMS page `page` (a sidebar id). */
export function pageStep(id: string, title: Text, body: Text, page: string, extra: Partial<LessonStep> = {}): LessonStep {
  return { id, title, body, check: { kind: "page", page }, target: `[data-tour="nav:${page}"]`, ...extra };
}

/** Builds the error list a request check returns: one entry per failed rule. */
export function rules(...checks: [boolean, Text][]): Text[] {
  return checks.filter(([okay]) => !okay).map(([, message]) => message);
}

/** Text of the first visible element matching `selector`, or "" when none is. */
export function visibleText(selector: string): string {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
    if (el.closest("[data-tutorial-ui]")) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el.innerText ?? "";
  }
  return "";
}
