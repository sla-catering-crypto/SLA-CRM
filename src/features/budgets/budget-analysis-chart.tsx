"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import "@carbon/charts/styles.css";
import type { BarChartOptions, ChartTabularData } from "@carbon/charts-react";
import { formatINR } from "@/lib/format/india";

const GroupedBarChart = dynamic(() => import("@carbon/charts-react").then((module) => module.GroupedBarChart), { ssr: false, loading: () => <div className="chart-loading" role="status">Loading budget chart…</div> });
export type BudgetHistoryPoint = { month: string; budget: string | null; actual: string };

export function BudgetAnalysisChart({ periods }: { periods: BudgetHistoryPoint[] }) {
  const [theme, setTheme] = useState("g10");
  useEffect(() => {
    const root = document.documentElement;
    const update = () => setTheme(root.dataset.carbonTheme === "g100" ? "g100" : "g10");
    update(); const observer = new MutationObserver(update); observer.observe(root, { attributes: true, attributeFilter: ["class", "data-carbon-theme"] });
    return () => observer.disconnect();
  }, []);
  const data = periods.flatMap((period) => [
    ...(period.budget === null ? [] : [{ group: "Budget", key: period.month, value: Number(period.budget), exact: period.budget }]),
    { group: "Incurred expenditure", key: period.month, value: Number(period.actual), exact: period.actual },
  ]);
  const options = { title: "Monthly budget and incurred expenditure", theme, height: "320px", legend: { enabled: true }, tooltip: { enabled: true, valueFormatter: (value: unknown) => formatINR(String(value)) }, accessibility: { svgAriaLabel: "Monthly approved budget compared with incurred eligible expense" }, axes: { bottom: { mapsTo: "key", scaleType: "labels" }, left: { mapsTo: "value", scaleType: "linear", title: "INR" } } } as unknown as BarChartOptions;
  return <section className="report-chart-panel budget-analysis-chart"><h2>Budget versus actual</h2>
    {data.length ? <GroupedBarChart data={data as ChartTabularData} options={options} /> : <p>No monthly budget data is available.</p>}
    <details className="report-chart-data"><summary>View exact monthly values</summary><div className="responsive-table-wrap"><table><thead><tr><th>Month</th><th>Budget</th><th>Incurred expenditure</th></tr></thead><tbody>{periods.map((period) => <tr key={period.month}><th scope="row">{period.month}</th><td>{period.budget === null ? "Not configured" : formatINR(period.budget)}</td><td>{formatINR(period.actual)}</td></tr>)}</tbody></table></div></details>
  </section>;
}
