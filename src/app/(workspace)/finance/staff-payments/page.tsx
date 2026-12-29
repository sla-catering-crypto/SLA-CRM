import { redirect } from "next/navigation";

export default function FinanceStaffPaymentsPage() {
  redirect("/outside-vanta/staff-payments?view=payments");
}
