import { describe, expect, it } from "vitest";
import { reportPeriod } from "../server/report-period";

describe("company fiscal report periods", () => {
  it("uses the current company fiscal year, ignoring the calendar year", () => {
    const period = reportPeriod(2000, "30/06", new Date("2026-11-24T12:00:00Z"));
    expect(period.start).toBe("2026-07-01");
    expect(period.end).toBe("2027-06-30");
    expect(period.year).toBe(2027);
    expect(period.months.map(m => m.label)).toEqual([
      "Jul 2026", "Aug 2026", "Sep 2026", "Oct 2026", "Nov 2026", "Dec 2026",
      "Jan 2027", "Feb 2027", "Mar 2027", "Apr 2027", "May 2027", "Jun 2027",
    ]);
    expect(reportPeriod(2100, "30/06", new Date("2026-11-24T12:00:00Z"))).toEqual(period);
  });
  it("switches fiscal years at midnight in Malaysia, not UTC", () => {
    expect(reportPeriod(0, "30/06", new Date("2026-06-30T15:59:59Z")).end).toBe("2026-06-30");
    expect(reportPeriod(0, "30/06", new Date("2026-06-30T16:00:00Z")).end).toBe("2027-06-30");
  });
  it("supports leap-day and mid-month year ends with contiguous monthly periods", () => {
    for (const yearEnd of ["29/02", "28/02", "15/06", "31/12", "30/06"]) {
      for (const now of ["2024-02-29T12:00:00Z", "2026-11-24T12:00:00Z"]) {
        const period = reportPeriod(0, yearEnd, new Date(now));
        expect(period.months).toHaveLength(12);
        expect(period.months[0].start_date).toBe(period.start);
        expect(period.months[11].end_date).toBe(period.endExclusive);
        period.months.forEach((month, index) => {
          expect(month.end_date > month.start_date).toBe(true);
          if (index) expect(month.start_date).toBe(period.months[index - 1].end_date);
        });
      }
    }
    expect(reportPeriod(0, "29/02", new Date("2024-02-29T12:00:00Z")).end).toBe("2024-02-29");
    expect(reportPeriod(0, "29/02", new Date("2024-03-01T12:00:00Z")).end).toBe("2025-02-28");
    const midMonth = reportPeriod(0, "15/06", new Date("2026-11-24T12:00:00Z"));
    expect(midMonth.start).toBe("2026-06-16");
    expect(midMonth.months[0].end_date).toBe("2026-07-16");
    expect(midMonth.end).toBe("2027-06-15");
    expect(() => reportPeriod(0, "31/04")).toThrow();
  });
  it("preserves January–December calendar reporting when disabled", () => {
    const period = reportPeriod(2020);
    expect(period.start).toBe("2020-01-01");
    expect(period.end).toBe("2020-12-31");
    expect(period.months[1].end_date).toBe("2020-03-01");
  });
});
