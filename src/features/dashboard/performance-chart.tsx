"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import "@carbon/charts/styles.css";
import type { BarChartOptions, ChartTabularData } from "@carbon/charts-react";
import { formatINR } from "@/lib/format/india";

const GroupedBarChart = dynamic(() => import("@carbon/charts-react").then((module) => module.GroupedBarChart), { ssr: false, loading: () => <div className="chart-loading" role="status">Loading chart</div> });
type Measure = { label: string; amount: string };

export function PerformanceChart({ period, measures, available }: Readonly<{ period: string; measures: readonly Measure[]; available: boolean }>) {
  const [theme, setTheme] = useState("g10");
  useEffect(() => {
    const root = document.documentElement;
    const update = () => setTheme(root.dataset.carbonTheme === "g100" ? "g100" : "g10");
    update();
    const observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ["class", "data-carbon-theme"] });
    return () => observer.disconnect();
  }, []);
  const data = measures.map((measure) => ({ group: measure.label, key: period, value: Number(measure.amount), exact: measure.amount }));
  const options = {
    title: "Earned revenue and operating expenses",
    theme,
    height: "260px",
    legend: { enabled: true },
    tooltip: { enabled: true, valueFormatter: (value: unknown) => formatINR(String(value)) },
    accessibility: { svgAriaLabel: `Earned revenue and operating expenses for ${period}` },
    axes: { bottom: { mapsTo: "key", scaleType: "labels" }, left: { mapsTo: "value", scaleType: "linear", title: "INR" } },
  };
  return <section className="dashboard-panel dashboard-performance" aria-labelledby="dashboard-performance-title">
    <div className="dashboard-panel__heading"><h2 id="dashboard-performance-title">Performance</h2></div>
    {!available ? <p className="dashboard-panel__empty">Financial data is unavailable for this period.</p> : <>
      <GroupedBarChart data={data as ChartTabularData} options={options as unknown as BarChartOptions} />
      <dl className="dashboard-performance__values">{measures.map((measure) => <div key={measure.label}><dt>{measure.label}</dt><dd>{formatINR(measure.amount)}</dd></div>)}</dl>
    </>}
  </section>;
}
