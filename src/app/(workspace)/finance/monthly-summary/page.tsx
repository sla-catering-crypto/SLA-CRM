import { FinanceDashboard } from "@/features/finance/dashboard";

export default async function MonthlySummaryPage({ searchParams }: { searchParams: Promise<{ month?: string; year?: string }> }) {
  return <FinanceDashboard title="Monthly finance summary" current="Monthly Summary" searchParams={searchParams} />;
}
