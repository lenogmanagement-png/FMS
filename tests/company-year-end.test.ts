import { expect, it } from "vitest";
import { formatCompanyYearEnd } from "../client/src/company-year-end";

it("uses the current calendar year, not the fiscal ending year", () => {
  const now = new Date("2026-11-24T00:00:00Z");
  expect(formatCompanyYearEnd("30/06", now)).toBe("Jun 2026");
  expect(formatCompanyYearEnd("31/12", now)).toBe("Dec 2026");
  expect(formatCompanyYearEnd("30/09", now)).toBe("Sep 2026");
  expect(formatCompanyYearEnd("29/02", now)).toBe("Feb 2026");
});
it("uses Malaysia's calendar year and handles invalid settings", () => {
  expect(formatCompanyYearEnd("30/06", new Date("2026-12-31T16:00:00Z"))).toBe("Jun 2027");
  for (const value of [null, undefined, "", "31/04", "01/13"]) expect(formatCompanyYearEnd(value)).toBe("—");
});
