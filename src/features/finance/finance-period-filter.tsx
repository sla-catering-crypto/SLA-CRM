import Link from "next/link";
import { Button, Select, SelectItem, TextInput } from "@carbon/react";

interface FinancePeriodFilterProps {
  label: string;
  year: number;
  month: number;
  from?: string;
  to?: string;
  action: "/finance" | "/finance/monthly-summary";
  previousMonth: { month: number; year: number };
  nextMonth: { month: number; year: number };
}

export function FinancePeriodFilter({ label, year, month, from = "", to = "", action, previousMonth, nextMonth }: FinancePeriodFilterProps) {
  return <section className="finance-month-toolbar" aria-labelledby="finance-period-heading">
    <div className="finance-month-toolbar__heading">
      <h2 id="finance-period-heading">{label}</h2>
      <nav aria-label="Report month">
        <Link href={`${action}?month=${previousMonth.month}&year=${previousMonth.year}`}>Previous month</Link>
        <Link href={`${action}?month=${nextMonth.month}&year=${nextMonth.year}`}>Next month</Link>
      </nav>
    </div>
    <form className="finance-period-controls" aria-label="Reporting period" method="get" action={action}>
      <Select id="finance-month" name="month" labelText="Month" defaultValue={String(month)}>
        {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => <SelectItem key={value} value={String(value)} text={new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "Asia/Kolkata" }).format(new Date(Date.UTC(2026, value - 1, 1)))} />)}
      </Select>
      <Select id="finance-year" name="year" labelText="Year" defaultValue={String(year)}>
        {[year - 3, year - 2, year - 1, year, year + 1].map((value) => <SelectItem key={value} value={String(value)} text={String(value)} />)}
      </Select>
      <TextInput id="finance-from" name="from" type="date" labelText="Custom from" defaultValue={from} />
      <TextInput id="finance-to" name="to" type="date" labelText="Custom to" defaultValue={to} />
      <div className="finance-period-controls__submit"><Button kind="secondary" type="submit">Show period</Button></div>
    </form>
  </section>;
}
