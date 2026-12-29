import { Button, Select, SelectItem } from "@carbon/react";

export function DashboardPeriodFilter({ label, month, year, currentYear }: { label: string; month: number; year: number; currentYear: number }) {
  return <form className="dashboard-period-controls" method="get" aria-label="Dashboard reporting period">
    <span>{label}</span>
    <div className="dashboard-period-controls__fields">
      <Select id="dashboard-month" name="month" labelText="Month" size="sm" defaultValue={String(month)}>
        {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => <SelectItem key={value} value={String(value)} text={new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "Asia/Kolkata" }).format(new Date(Date.UTC(2026, value - 1, 1)))} />)}
      </Select>
      <Select id="dashboard-year" name="year" labelText="Year" size="sm" defaultValue={String(year)}>
        {Array.from(new Set([year, ...Array.from({ length: 5 }, (_, index) => currentYear - 2 + index)])).sort().map((value) => <SelectItem key={value} value={String(value)} text={String(value)} />)}
      </Select>
      <Button kind="tertiary" size="sm" type="submit">Apply</Button>
    </div>
  </form>;
}
