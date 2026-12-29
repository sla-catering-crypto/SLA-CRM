import { notFound } from "next/navigation";
import { ReportWorkspace, type ReportKind } from "@/features/reports/workspace";

const reportKinds: Record<string, ReportKind> = {
  events: "events", monthly: "monthly", customers: "customers", expenses: "expenses", staff: "staff", outstanding: "outstanding", "cash-flow": "cash-flow",
};

export default async function ReportDetailPage({ params, searchParams }: { params: Promise<{ report: string }>; searchParams: Promise<{ preset?: string; from?: string; to?: string }> }) {
  const { report } = await params;
  const kind = reportKinds[report];
  if (!kind) notFound();
  return <ReportWorkspace kind={kind} searchParams={searchParams} />;
}
