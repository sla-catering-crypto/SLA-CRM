import { indiaDateKey } from "@/features/calendar/model";

export function defaultClosingMonth(currentDate = indiaDateKey(new Date())) {
  const [year, month] = currentDate.split("-").map(Number);
  const previous = new Date(Date.UTC(year, month - 2, 1));
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, "0")}-01`;
}
