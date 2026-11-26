import { financialYearEndSchema } from "./fiscal-year";

const iso = (date: Date) => date.toISOString().slice(0, 10);
const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
const dateAt = (year: number, month: number, day: number) => {
  const first = new Date(Date.UTC(year, month, 1));
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(),
    Math.min(day, lastDay(first.getUTCFullYear(), first.getUTCMonth()))));
};
const nextDay = (date: Date) => new Date(date.getTime() + 86400000);
const previousDay = (date: Date) => new Date(date.getTime() - 86400000);
const monthLabel = (date: Date) => `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][date.getUTCMonth()]} ${date.getUTCFullYear()}`;
const dateLabel = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Fiscal mode deliberately ignores the selected calendar year.
export function reportPeriod(year: number, yearEnd?: string, now = new Date(), endYear?: number | null) {
  let boundaries: Date[];
  let reportingYear = year;
  if (yearEnd !== undefined) {
    const [day, month] = financialYearEndSchema.parse(yearEnd).split("/").map(Number);
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "numeric", day: "numeric",
    }).formatToParts(now);
    const part = (type: string) => Number(parts.find(p => p.type === type)!.value);
    const today = new Date(Date.UTC(part("year"), part("month") - 1, part("day")));
    reportingYear = part("year");
    if (today > dateAt(reportingYear, month - 1, day)) reportingYear++;
    // A saved year-end year pins the fiscal year instead of rolling forward with today.
    if (endYear) reportingYear = endYear;
    const end = dateAt(reportingYear, month - 1, day);
    const monthEnd = end.getUTCDate() === lastDay(reportingYear, month - 1);
    boundaries = Array.from({ length: 13 }, (_, index) => {
      // Keep the exact configured annual boundaries, including leap years.
      if (index === 0) return nextDay(dateAt(reportingYear - 1, month - 1, day));
      if (index === 12) return nextDay(end);
      return nextDay(dateAt(reportingYear - 1, month - 1 + index, monthEnd ? 31 : day));
    });
  } else {
    boundaries = Array.from({ length: 13 }, (_, index) => new Date(Date.UTC(year, index, 1)));
  }
  const months = boundaries.slice(0, 12).map((start, index) => {
    const endExclusive = boundaries[index + 1];
    return {
      month: index + 1,
      start_date: iso(start),
      end_date: iso(endExclusive),
      label: start.getUTCDate() === 1 && endExclusive.getUTCDate() === 1
        ? monthLabel(start) : `${dateLabel(start)} – ${dateLabel(previousDay(endExclusive))}`,
    };
  });
  return {
    mode: yearEnd === undefined ? "calendar" : "fiscal",
    year: reportingYear,
    yearEnd,
    start: iso(boundaries[0]),
    end: iso(previousDay(boundaries[12])),
    endExclusive: iso(boundaries[12]),
    label: `${dateLabel(boundaries[0])} – ${dateLabel(previousDay(boundaries[12]))}`,
    months,
  };
}

export const MAX_CUSTOM_MONTHS = 36;

// Custom ranges are whole calendar months; days are never selectable.
export function customPeriod(from: { year: number; month: number }, to: { year: number; month: number }) {
  const count = (to.year * 12 + to.month) - (from.year * 12 + from.month) + 1;
  if (count < 1) throw new RangeError("The start month must be on or before the end month.");
  if (count > MAX_CUSTOM_MONTHS) throw new RangeError(`Choose a range of ${MAX_CUSTOM_MONTHS} months or fewer.`);
  const boundaries = Array.from({ length: count + 1 }, (_, index) => new Date(Date.UTC(from.year, from.month - 1 + index, 1)));
  return {
    mode: "custom",
    year: from.year,
    yearEnd: undefined,
    start: iso(boundaries[0]),
    end: iso(previousDay(boundaries[count])),
    endExclusive: iso(boundaries[count]),
    label: `${monthLabel(boundaries[0])} – ${monthLabel(previousDay(boundaries[count]))}`,
    months: boundaries.slice(0, count).map((start, index) => ({
      month: index + 1, start_date: iso(start), end_date: iso(boundaries[index + 1]), label: monthLabel(start),
    })),
  };
}
