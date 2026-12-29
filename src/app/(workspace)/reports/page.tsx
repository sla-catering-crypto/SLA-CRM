import { ReportWorkspace } from "@/features/reports/workspace";

export default function ReportsPage({ searchParams }: { searchParams: Promise<{ preset?: string; from?: string; to?: string }> }) {
  return <ReportWorkspace kind="overview" searchParams={searchParams} />;
}
