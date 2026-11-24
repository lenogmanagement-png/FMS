import { describe, expect, it } from "vitest";
import { hasNonZeroMonths, nonZeroReportRows } from "../client/src/report-row-visibility";

describe("Profit and Loss zero filtering", () => {
  it("retains positive/negative monthly values even when the annual sum is zero", () => {
    expect(hasNonZeroMonths(["0.00", "-0.00"])).toBe(false);
    expect(hasNonZeroMonths(["10.00", "-10.00"])).toBe(true);
    expect(hasNonZeroMonths(["-0.01"])).toBe(true);
    expect(hasNonZeroMonths(undefined)).toBe(true);
  });
  it("keeps ancestor headings of non-zero children but removes zero siblings", () => {
    const rows = [
      { account: { id: 1, code: "root" }, depth: 0 },
      { account: { id: 2, code: "parent" }, depth: 1 },
      { account: { id: 3, code: "positive" }, depth: 2 },
      { account: { id: 4, code: "negative" }, depth: 2 },
      { account: { id: 5, code: "zero" }, depth: 1 },
      { account: { id: 6, code: "empty-root" }, depth: 0 },
    ];
    const values = { root: ["0"], parent: ["0"], positive: ["10"], negative: ["-10"], zero: ["0"], "empty-root": ["0"] };
    expect(nonZeroReportRows(rows, values).map(row => row.account.code)).toEqual(["root", "parent", "positive", "negative"]);
    expect(nonZeroReportRows(rows, Object.fromEntries(rows.map(row => [row.account.code, ["0"]])))).toEqual([]);
  });
});
