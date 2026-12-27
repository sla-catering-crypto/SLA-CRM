import { FinanceDashboard } from "@/features/finance/dashboard";

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ month?: string; year?: string }> }) {
  return <FinanceDashboard searchParams={searchParams} />;
}
