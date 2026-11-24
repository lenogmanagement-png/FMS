import { describe, expect, it } from "vitest";
import { financialYearEndSchema } from "../server/fiscal-year";

describe("annual financial year end", () => {
  it.each(["31/12", "30/06", "31/03", "28/02", "29/02", "01/01"])("accepts valid annual date %s", value => {
    expect(financialYearEndSchema.safeParse(value).success).toBe(true);
  });
  it.each(["31/04", "31/06", "30/02", "00/01", "01/00", "01/13", "32/12", "1/1", "2026-12-31", ""])("rejects invalid annual date %s", value => {
    expect(financialYearEndSchema.safeParse(value).success).toBe(false);
  });
});
