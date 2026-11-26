const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The current financial year end's year: the saved year if any, else this year's end (or next year's once passed).
export function companyYearEndYear(value: string | null | undefined, savedYear?: number | null, now = new Date()) {
  if (savedYear) return savedYear;
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(now).split("-").map(Number);
  if (!value || !/^\d{2}\/\d{2}$/.test(value)) return y;
  const [day, month] = value.split("/").map(Number);
  return m > month || (m === month && d > day) ? y + 1 : y;
}

export function formatCompanyYearEnd(value: string | null | undefined, now = new Date(), savedYear?: number | null) {
  if (!value || !/^\d{2}\/\d{2}$/.test(value)) return "—";
  const [day, month] = value.split("/").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(2000, month, 0)).getUTCDate()) return "—";
  const year = savedYear ?? new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Asia/Kuala_Lumpur" }).format(now);
  return `${months[month - 1]} ${year}`;
}
