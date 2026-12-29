import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, FormSection } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR } from "@/lib/format/india";
import { ExpenseBookingAllocationForm, type AllocationBookingOption } from "@/features/finance/allocation-form";

type ExpenseRow = { id: string; expense_code: string; description: string; category: string; amount: string; incurred_date: string; status: string; booking_id: string | null; expense_classification: string };
type SetRow = { id: string; expense_id: string; revision: number; total_amount: string; allocation_reason: string; created_at: string };
type AllocationRow = { id: string; allocation_set_id: string; booking_id: string; amount: string };
type BookingRow = { id: string; booking_code: string; function_type: string; default_venue: string; booking_status: string };

export default async function ExpenseAllocationsPage() {
  const { supabase } = await requireOwner();
  const [expenseResult, bookingResult, setResult, allocationResult] = await Promise.all([
    supabase.from("expenses").select("id,expense_code,description,category,amount,incurred_date,status,booking_id,expense_classification")
      .eq("status", "incurred").is("booking_id", null).eq("expense_classification", "unallocated").order("incurred_date", { ascending: false }).limit(500),
    supabase.from("bookings").select("id,booking_code,function_type,default_venue,booking_status")
      .in("booking_status", ["confirmed", "in_progress", "completed"]).order("updated_at", { ascending: false }).limit(500),
    supabase.from("expense_booking_allocation_sets").select("id,expense_id,revision,total_amount,allocation_reason,created_at").order("revision", { ascending: false }).limit(5000),
    supabase.from("expense_booking_allocations").select("id,allocation_set_id,booking_id,amount").limit(10000),
  ]);
  const migrationReady = !setResult.error && !allocationResult.error;
  const dataUnavailable = Boolean(expenseResult.error || bookingResult.error);
  const bookings = (bookingResult.data ?? []) as BookingRow[];
  const bookingOptions: AllocationBookingOption[] = bookings.map((booking) => ({
    id: booking.id, code: booking.booking_code, details: `${booking.function_type} | ${booking.default_venue} | ${booking.booking_status.replaceAll("_", " ")}`,
  }));
  const latestSets = new Map<string, SetRow>();
  for (const row of (setResult.data ?? []) as SetRow[]) if (!latestSets.has(row.expense_id)) latestSets.set(row.expense_id, row);
  const allocationsBySet = new Map<string, AllocationRow[]>();
  for (const row of (allocationResult.data ?? []) as AllocationRow[]) allocationsBySet.set(row.allocation_set_id, [...(allocationsBySet.get(row.allocation_set_id) ?? []), row]);
  const expenseCodes = new Map(((expenseResult.data ?? []) as ExpenseRow[]).map((row) => [row.id, row.expense_code]));
  const latestAllocationRows: ResponsiveTableRow[] = [...latestSets.values()].flatMap((set) => (allocationsBySet.get(set.id) ?? []).map((allocation) => ({
    id: `${set.id}-${allocation.id}`, searchText: `${expenseCodes.get(set.expense_id) ?? set.expense_id} ${set.allocation_reason} ${bookings.find((booking) => booking.id === allocation.booking_id)?.booking_code ?? allocation.booking_id}`,
    cells: [expenseCodes.get(set.expense_id) ?? set.expense_id, `Revision ${set.revision}`, bookings.find((booking) => booking.id === allocation.booking_id)?.booking_code ?? allocation.booking_id, formatINR(allocation.amount), set.allocation_reason, formatDate(set.created_at)],
  })));

  return <PageContainer className="finance-page"><div className="content-column">
    <PageHeader title="Multi-booking expense allocation" current="Expense allocations" description="Assign an unallocated incurred bill across bookings using exact owner-entered INR amounts. Every revision remains in the audit history." />
    {!migrationReady ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Phase 10 allocation migration is not available" subtitle="Review the hosted Phase 10 preflight and install 021 only after its prerequisites pass. Existing expense records are unchanged." /> : null}
    {dataUnavailable ? <InlineNotification kind="error" lowContrast hideCloseButton title="Allocation data is unavailable" subtitle="Verify Phase 5 tables and owner read access before making a cost attribution decision." /> : null}
    <FormSection title="Bills awaiting allocation" description="The entered booking amounts must equal the source bill to the paise. The database rechecks the total and the expense period lock.">
      {migrationReady && (expenseResult.data ?? []).length ? <div className="booking-allocation-list">{(expenseResult.data as ExpenseRow[]).map((expense) => {
        const prior = latestSets.get(expense.id);
        const priorRows = prior ? allocationsBySet.get(prior.id) ?? [] : [];
        return <article className="booking-allocation-card" key={expense.id}>
          <header><div><h2>{expense.expense_code}</h2><p>{expense.description || expense.category} | incurred {formatDate(expense.incurred_date)}</p></div><strong>{formatINR(expense.amount)}</strong></header>
          {prior ? <details className="booking-allocation-history"><summary>Previous allocation revision {prior.revision}</summary><p>{prior.allocation_reason}</p><ul>{priorRows.map((row) => <li key={row.id}>{bookings.find((booking) => booking.id === row.booking_id)?.booking_code ?? row.booking_id}: {formatINR(row.amount)}</li>)}</ul></details> : null}
          <ExpenseBookingAllocationForm expenseId={expense.id} expenseCode={expense.expense_code} expenseAmount={expense.amount} bookings={bookingOptions} />
        </article>;
      })}</div> : <p className="empty-state">{migrationReady ? "No incurred unallocated bills need a booking split." : "Allocation controls will appear after the hosted Phase 10 migration is installed and verified."}</p>}
    </FormSection>
    {migrationReady ? <FormSection title="Latest booking allocations" description="Earlier revisions remain preserved and can be reviewed on each source bill.">
      {latestAllocationRows.length ? <ResponsiveDataTable label="Latest booking allocations" headers={["Expense", "Revision", "Booking", "Amount", "Reason", "Created"]} rows={latestAllocationRows} searchable pageSize={20} monetaryColumns={[3]} /> : <p>No multi-booking allocation revisions have been recorded.</p>}
    </FormSection> : null}
  </div></PageContainer>;
}
