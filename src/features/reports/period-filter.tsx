import Link from "next/link";
import { Button, Select, SelectItem, TextInput } from "@carbon/react";
import { FilterPanel } from "@/components/filter-panel";

export function ReportPeriodFilter({ preset, start, end }: { preset: string; start: string; end: string }) {
  return <FilterPanel title="Report filters"><form className="report-period-form" method="get" aria-label="Report filters">
    <Select id="report-preset" name="preset" labelText="Date range" defaultValue={preset}>
      {[["today", "Today"], ["yesterday", "Yesterday"], ["current-week", "Current week"], ["previous-week", "Previous week"], ["current-month", "Current month"], ["previous-month", "Previous month"], ["current-year", "Current year"], ["previous-year", "Previous year"], ["custom", "Custom range"]].map(([value, text]) => <SelectItem key={value} value={value} text={text} />)}
    </Select>
    <TextInput id="report-from" name="from" type="date" labelText="From" defaultValue={start} />
    <TextInput id="report-to" name="to" type="date" labelText="To" defaultValue={end} />
    <div className="filter-panel__actions"><Button kind="primary" type="submit">Apply range</Button><Link className="cds--btn cds--btn--tertiary" href="?preset=current-month">Reset filters</Link></div>
  </form></FilterPanel>;
}
