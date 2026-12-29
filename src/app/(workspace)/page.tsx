import { Dashboard } from "@/features/dashboard/dashboard";

export default function DashboardPage({ searchParams }: { searchParams: Promise<{ month?: string; year?: string }> }) {
  return <Dashboard searchParams={searchParams} />;
}
