import Link from "next/link";
import Decimal from "decimal.js";
import { InlineNotification } from "@carbon/react";
import { CurrencyRupee, Money, UserMultiple, Wallet } from "@carbon/icons-react";
import { EmptyState, PageContainer, PageHeader, StatusTag, SummaryTile } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { AdjustStaffWageDialog, StaffPaymentDialog } from "@/features/staff/staff-payment-dialog";
import { paymentAccountListSchema } from "@/features/settings/payment-account-schema";
import { receivingAccountSchema } from "@/features/settings/policy-types";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR } from "@/lib/format/india";
import { calculateWageBalances } from "@/lib/money/staff-wages";

export default async function StaffPaymentsPage({ searchParams }: Readonly<{ searchParams: Promise<{ view?: string }> }>) {
  const params = await searchParams;
  const view = params.view === "payments" || params.view === "outstanding" ? params.view : "assignments";
  const { supabase } = await requireOwner();
  const [staffResult, expenseResult, movementResult, accountResult, readinessResult, lifecycleResult] = await Promise.all([
    supabase.from("booking_staff").select("id, booking_id, worker_name, worker_role, work_date, agreed_salary, assignment_status").order("work_date", { ascending: false }).limit(500),
    supabase.from("expenses").select("id, booking_id, source_id, amount, status").eq("source_type", "booking_staff").limit(1000),
    supabase.from("money_movements").select("id, expense_id, transaction_code, movement_type, amount, original_transaction_id, transaction_date").not("expense_id", "is", null).order("transaction_date", { ascending: false }).limit(2000),
    supabase.rpc("get_payment_accounts"),
    supabase.rpc("get_phase4_readiness"),
    supabase.from("record_lifecycle").select("entity_id").eq("entity_type", "staff_assignment").in("current_state", ["archived", "recycle_bin", "permanently_deleted"]),
  ]);
  const assignments = staffResult.data ?? [];
  const hiddenAssignmentIds = new Set((lifecycleResult.data ?? []).map((record) => record.entity_id));
  const expenses = expenseResult.data ?? [];
  const movements = movementResult.data ?? [];
  const expenseById = new Map(expenses.map((expense) => [expense.id, expense]));
  const bookedIds = [...new Set(assignments.map((assignment) => assignment.booking_id))];
  const bookingResult = bookedIds.length ? await supabase.from("bookings").select("id, booking_code, booking_type").in("id", bookedIds) : { data: [], error: null };
  const bookingById = new Map((bookingResult.data ?? []).map((booking) => [booking.id, booking]));
  const parsedAccounts = accountResult.error ? null : paymentAccountListSchema.safeParse(accountResult.data);
  const accounts = (parsedAccounts?.success ? parsedAccounts.data.accounts : []).filter((account) => account.active).flatMap((account) => {
    const parsed = receivingAccountSchema.safeParse(account); return parsed.success ? [parsed.data] : [];
  });
  const readiness = typeof readinessResult.data === "object" && readinessResult.data !== null ? readinessResult.data as Record<string, unknown> : null;
  const enabled = readiness?.transactions_available === true && Boolean(parsedAccounts?.success) && !accountResult.error;
  const wageMovements = movements.flatMap((movement) => {
    const expense = movement.expense_id ? expenseById.get(movement.expense_id) : undefined;
    if (!expense || (movement.movement_type !== "staff_salary_payment" && movement.movement_type !== "reversal")) return [];
    return [{ id: movement.id, assignmentId: expense.source_id, movementType: movement.movement_type, amount: movement.amount, originalTransactionId: movement.original_transaction_id }];
  });
  const balances = calculateWageBalances(assignments.map((assignment) => ({
    id: assignment.id, agreedSalary: assignment.agreed_salary,
    incurred: assignment.assignment_status === "work_confirmed" && expenses.some((expense) => expense.source_id === assignment.id && expense.status === "incurred"),
  })), wageMovements);
  const balanceById = new Map(balances.map((balance) => [balance.assignmentId, balance]));
  const balance = balances.reduce((total, item) => ({
    agreed: new Decimal(total.agreed).plus(item.agreed).toFixed(2),
    paid: new Decimal(total.paid).plus(item.paid).toFixed(2),
    pending: new Decimal(total.pending).plus(item.pending).toFixed(2),
  }), { agreed: "0.00", paid: "0.00", pending: "0.00" });
  const visibleAssignments = assignments.filter((assignment) => !hiddenAssignmentIds.has(assignment.id)).filter((assignment) => {
    const wage = balanceById.get(assignment.id);
    if (view === "payments") return Boolean(wage && new Decimal(wage.paid).greaterThan(0));
    if (view === "outstanding") return Boolean(wage && new Decimal(wage.pending).greaterThan(0));
    return true;
  });
  const rows: ResponsiveTableRow[] = visibleAssignments.map((assignment) => {
    const wage = balanceById.get(assignment.id);
    const booking = bookingById.get(assignment.booking_id);
    const status = assignment.assignment_status !== "work_confirmed" ? "Not incurred" : wage?.status.replaceAll("_", " ") ?? "Unavailable";
    return {
      id: assignment.id,
      searchText: `${assignment.worker_name} ${assignment.worker_role} ${booking?.booking_code ?? ""} ${assignment.work_date} ${status}`,
      cells: [
        assignment.worker_name,
        <Link key={`${assignment.id}-event`} href={`${booking?.booking_type === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${assignment.booking_id}`}>{booking?.booking_code ?? "Event unavailable"}</Link>,
        assignment.worker_role,
        formatDate(assignment.work_date),
        formatINR(wage?.agreed ?? assignment.agreed_salary),
        formatINR(wage?.paid ?? "0.00"),
        formatINR(wage?.pending ?? "0.00"),
        <StatusTag key={`${assignment.id}-status`} label={status} type={status === "paid" ? "green" : status === "Not incurred" ? "warm-gray" : "blue"} />,
        <div key={`${assignment.id}-actions`} className="outside-vanta-directory__actions">
          {assignment.assignment_status === "work_confirmed" && wage ? <>
            <AdjustStaffWageDialog assignmentId={assignment.id} workerName={assignment.worker_name} currentSalary={assignment.agreed_salary} enabled={enabled} />
            <StaffPaymentDialog target={{ assignmentId: assignment.id, workerName: assignment.worker_name, eventCode: booking?.booking_code ?? "Event", agreedSalary: wage.agreed, paid: wage.paid, pending: wage.pending }} accounts={accounts} enabled={enabled} />
          </> : <Link href={`${booking?.booking_type === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${assignment.booking_id}`}>Review event</Link>}
        </div>,
      ],
    };
  });
  const unavailable = Boolean(staffResult.error || expenseResult.error || movementResult.error || bookingResult.error || lifecycleResult.error);
  const emptyTitle = view === "payments" ? "No salary payments yet" : view === "outstanding" ? "No outstanding wages" : "No staff assignments yet";
  const emptyDescription = view === "assignments" ? "Assign workers to an event to track wages." : view === "payments" ? "Recorded salary payments will appear here." : "All confirmed staff wages have been settled.";
  return <PageContainer className="outside-vanta-page page-container--wide"><div className="booking-page__column">
    <PageHeader title="Staff Payments" current={view === "assignments" ? "Assignments" : view === "payments" ? "Salary Payments" : "Outstanding Wages"} description="Manage daily wages and staff payments." actions={<Link href="/outside-vanta" className="cds--btn cds--btn--tertiary">Outside Vanta events</Link>} />
    {!enabled ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Salary payment posting is locked" subtitle="The Phase 3.14 hosted verification and Phase 4 posting gate have not passed. Records remain visible to the authorized owner; settlement controls are disabled." /> : null}
    {unavailable ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Staff financial data is unavailable" subtitle="Apply the reviewed Phase 4 migration and verify owner read policies before relying on these amounts." /> : null}
    <section className="summary-grid" aria-label="Staff payment totals">
      <SummaryTile label="Agreed wages" detail="Total wages recorded for assigned workers" icon={<CurrencyRupee size={20} />}>{unavailable ? "Unavailable" : formatINR(balance.agreed)}</SummaryTile>
      <SummaryTile label="Paid wages" detail="Salary payments recorded to date" icon={<Money size={20} />}>{unavailable ? "Unavailable" : formatINR(balance.paid)}</SummaryTile>
      <SummaryTile label="Pending wages" detail="Remaining staff wage obligations" icon={<Wallet size={20} />}>{unavailable ? "Unavailable" : formatINR(balance.pending)}</SummaryTile>
    </section>
    {unavailable ? null : rows.length ? <ResponsiveDataTable label="Staff payment obligations" headers={["Worker name", "Event", "Role", "Work date", "Agreed salary", "Paid amount", "Pending amount", "Status", "Actions"]} rows={rows} searchable pageSize={10} priorityColumns={[0, 1]} monetaryColumns={[4, 5, 6]} /> : <EmptyState title={emptyTitle} description={emptyDescription} icon={<UserMultiple size={48} />} action={view === "assignments" ? <Link href="/outside-vanta" className="cds--btn cds--btn--primary">View Outside Vanta Events</Link> : undefined} />}
  </div></PageContainer>;
}
