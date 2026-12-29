"use client";

import dynamic from "next/dynamic";
import "@carbon/charts/styles.css";
import { useEffect, useState } from "react";
import type { ChartTabularData, LineChartOptions, BarChartOptions, DonutChartOptions } from "@carbon/charts-react";
import { formatINR } from "@/lib/format/india";

const LineChart = dynamic(() => import("@carbon/charts-react").then((module) => module.LineChart), { ssr: false, loading: () => <div className="chart-loading" role="status">Loading chart…</div> });
const GroupedBarChart = dynamic(() => import("@carbon/charts-react").then((module) => module.GroupedBarChart), { ssr: false, loading: () => <div className="chart-loading" role="status">Loading chart…</div> });
const SimpleBarChart = dynamic(() => import("@carbon/charts-react").then((module) => module.SimpleBarChart), { ssr: false, loading: () => <div className="chart-loading" role="status">Loading chart…</div> });
const DonutChart = dynamic(() => import("@carbon/charts-react").then((module) => module.DonutChart), { ssr: false, loading: () => <div className="chart-loading" role="status">Loading chart…</div> });

export type ChartPoint = { group: string; key: string; value: number; exact: string };
type ChartKind = "line" | "bar" | "grouped" | "donut";
function options(kind: ChartKind, title: string, theme: string, currency: boolean) {
  const common = { title, theme, height: "300px", legend: { enabled: true }, tooltip: { enabled: true, ...(currency ? { valueFormatter: (value: unknown) => formatINR(String(value)) } : {}) }, accessibility: { svgAriaLabel: title } };
  return { ...common, axes: { bottom: { mapsTo: "key", scaleType: "labels" }, left: { mapsTo: "value", scaleType: "linear", title: currency ? "INR" : "Count" } } };
}

function Panel({ title, kind, data, theme, currency = true }: { title: string; kind: ChartKind; data: ChartPoint[]; theme: string; currency?: boolean }) {
  const values = data as ChartTabularData;
  const chartOptions = options(kind, title, theme, currency);
  return <section className="report-chart-panel" aria-label={title}>
    <h3>{title}</h3>
    {!data.length || data.every((row) => row.value === 0) ? <p className="report-chart-empty">No authorized records are available for this range.</p> : <>
      {kind === "line" ? <LineChart data={values} options={chartOptions as unknown as LineChartOptions} /> : null}
      {kind === "grouped" ? <GroupedBarChart data={values} options={chartOptions as unknown as BarChartOptions} /> : null}
      {kind === "bar" ? <SimpleBarChart data={values} options={chartOptions as unknown as BarChartOptions} /> : null}
      {kind === "donut" ? <DonutChart data={values} options={{ title, theme, height: "300px", legend: { enabled: true }, tooltip: { enabled: true, ...(currency ? { valueFormatter: (value: unknown) => formatINR(String(value)) } : {}) }, accessibility: { svgAriaLabel: title } } as unknown as DonutChartOptions} /> : null}
      <details className="report-chart-data"><summary>View chart data</summary><div className="responsive-table-wrap"><table><thead><tr><th scope="col">Period / category</th><th scope="col">Series</th><th scope="col">Value</th></tr></thead><tbody>{data.map((row, index) => <tr key={`${row.group}:${row.key}:${index}`}><td>{row.key}</td><td>{row.group}</td><td>{currency ? formatINR(row.exact) : row.exact}</td></tr>)}</tbody></table></div></details>
    </>}
  </section>;
}

export function AnalyticsCharts({ charts }: { charts: Record<string, ChartPoint[]> }) {
  const [theme, setTheme] = useState("g10");
  useEffect(() => {
    const root = document.documentElement;
    const update = () => setTheme(root.dataset.carbonTheme === "g100" ? "g100" : "g10");
    update();
    const observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ["class", "data-carbon-theme"] });
    return () => observer.disconnect();
  }, []);
  return <div className="reports-chart-grid">
    <Panel title="Monthly earned revenue trend" kind="line" data={charts.revenue ?? []} theme={theme} />
    <Panel title="Customer collections vs expenses paid" kind="grouped" data={charts.collectionsExpenses ?? []} theme={theme} />
    <Panel title="Monthly operating result (provisional)" kind="bar" data={charts.operatingResult ?? []} theme={theme} />
    <Panel title="Expense category breakdown" kind="donut" data={charts.expenses ?? []} theme={theme} />
    <Panel title="Regular catering vs Outside Vanta" kind="donut" data={charts.bookingTypes ?? []} theme={theme} currency={false} />
    <Panel title="Completed event trend" kind="bar" data={charts.completed ?? []} theme={theme} currency={false} />
    <Panel title="Outstanding payment breakdown" kind="bar" data={charts.outstanding ?? []} theme={theme} />
    <Panel title="Monthly cash flow trend" kind="grouped" data={charts.cashFlow ?? []} theme={theme} />
  </div>;
}
