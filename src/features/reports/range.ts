export type ReportPreset = "today" | "yesterday" | "current-week" | "previous-week" | "current-month" | "previous-month" | "current-year" | "previous-year" | "custom";
export type DateRange = { start: string; end: string; preset: ReportPreset };

export function indiaToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function validDateKey(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function shift(key: string, days: number) {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}
function monthStart(key: string) { return `${key.slice(0, 7)}-01`; }
function monthEnd(key: string) {
  const [year, month] = key.split("-").map(Number);
  return `${year}-${String(month).padStart(2, "0")}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, "0")}`;
}

export function resolveReportRange(presetValue: string | undefined, from: string | undefined, to: string | undefined, now = new Date()): DateRange {
  const today = indiaToday(now);
  let preset: ReportPreset = ["today", "yesterday", "current-week", "previous-week", "current-month", "previous-month", "current-year", "previous-year", "custom"].includes(presetValue ?? "") ? presetValue as ReportPreset : "current-month";
  if (preset === "custom") {
    if (validDateKey(from) && validDateKey(to) && from <= to) return { start: from, end: to, preset };
    preset = "current-month";
  }
  if (preset === "today") return { start: today, end: today, preset };
  if (preset === "yesterday") return { start: shift(today, -1), end: shift(today, -1), preset };
  const [year, month] = today.split("-").map(Number);
  if (preset === "current-week" || preset === "previous-week") {
    const date = new Date(Date.UTC(year, month - 1, Number(today.slice(-2))));
    const monday = shift(today, -((date.getUTCDay() + 6) % 7) + (preset === "previous-week" ? -7 : 0));
    return { start: monday, end: shift(monday, 6), preset };
  }
  if (preset === "current-year") return { start: `${year}-01-01`, end: `${year}-12-31`, preset };
  if (preset === "previous-year") return { start: `${year - 1}-01-01`, end: `${year - 1}-12-31`, preset };
  const anchor = preset === "previous-month" ? new Date(Date.UTC(year, month - 2, 15)) : new Date(Date.UTC(year, month - 1, 15));
  const anchorKey = `${anchor.getUTCFullYear()}-${String(anchor.getUTCMonth() + 1).padStart(2, "0")}-15`;
  return { start: monthStart(anchorKey), end: monthEnd(anchorKey), preset };
}

export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
  return `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}
