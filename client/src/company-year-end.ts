const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatCompanyYearEnd(value: string | null | undefined, now = new Date()) {
  if (!value || !/^\d{2}\/\d{2}$/.test(value)) return "—";
  const [day, month] = value.split("/").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(2000, month, 0)).getUTCDate()) return "—";
  const year = new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Asia/Kuala_Lumpur" }).format(now);
  return `${months[month - 1]} ${year}`;
}
