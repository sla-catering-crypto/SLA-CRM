import Link from "next/link";
import { InlineNotification } from "@carbon/react";
import { FormSection, PageContainer, PageHeader, SummaryTile } from "@/components/page-layout";
import { ReverseMovementControl } from "@/features/finance/reverse-movement-control";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR } from "@/lib/format/india";

export default async function TransactionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const { supabase, user } = await requireOwner();
  const [movementResult, readinessResult] = await Promise.all([
    supabase.from("money_movements").select("id,transaction_code,booking_id,account_id,movement_type,amount,payment_method,transaction_date,transaction_time,reference_number,notes,original_transaction_id,expense_id,supplier_id,counterparty_name,created_by,transfer_group_id").eq("id", id).maybeSingle(),
    supabase.rpc("get_finance_readiness"),
  ]);
  const movement = movementResult.data;
  if (movementResult.error || !movement) return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Transaction unavailable" current="Transactions" /><InlineNotification kind="error" lowContrast hideCloseButton title="Transaction could not be loaded" subtitle="Verify the transaction ID and owner access." /></div></PageContainer>;
  const readiness = readinessResult.data as Record<string, unknown> | null;
  const [customerProof, staffProof, lifecycleResult] = await Promise.all([
    supabase.from("money_movement_payment_details").select("proof_path").eq("money_movement_id", id).maybeSingle(),
    supabase.from("staff_salary_payment_details").select("proof_path").eq("money_movement_id", id).maybeSingle(),
    supabase.from("record_lifecycle").select("current_state").eq("entity_type", "payment_attachment").eq("entity_id", id).maybeSingle(),
  ]);
  const hasPaymentProof = Boolean(customerProof.data?.proof_path || staffProof.data?.proof_path);
  const canReverse = !["opening_balance", "staff_salary_payment", "reversal"].includes(movement.movement_type);
  return <PageContainer className="finance-page"><div className="booking-page__column">
    <PageHeader title={movement.transaction_code} current="Transactions" description="A posted movement is never deleted. Corrections use a linked reversal." actions={<Link href="/finance/transactions" className="cds--btn cds--btn--tertiary">All transactions</Link>} />
    <section className="summary-grid"><SummaryTile label="Movement type">{movement.movement_type.replaceAll("_", " ")}</SummaryTile><SummaryTile label="Amount">{formatINR(movement.amount)}</SummaryTile><SummaryTile label="Method">{movement.payment_method}</SummaryTile><SummaryTile label="Date">{formatDate(movement.transaction_date)}</SummaryTile></section>
    <FormSection title="Transaction details"><dl className="finance-details-grid">
      <div><dt>Reference</dt><dd>{movement.reference_number || "—"}</dd></div><div><dt>Account ID</dt><dd>{movement.account_id}</dd></div>
      <div><dt>Counterparty</dt><dd>{movement.counterparty_name || "—"}</dd></div><div><dt>Booking ID</dt><dd>{movement.booking_id ?? "—"}</dd></div>
      <div><dt>Expense</dt><dd>{movement.expense_id ? <Link href={`/finance/expenses/${movement.expense_id}`}>Open linked expense</Link> : "—"}</dd></div>
      <div><dt>Original movement</dt><dd>{movement.original_transaction_id ? <Link href={`/finance/transactions/${movement.original_transaction_id}`}>Open original transaction</Link> : "—"}</dd></div>
      <div><dt>Transfer pair</dt><dd>{movement.transfer_group_id ?? "—"}</dd></div><div><dt>Notes</dt><dd>{movement.notes || "—"}</dd></div>
      {hasPaymentProof ? <div><dt>Payment proof</dt><dd>Private attachment <RecordActionsMenu entityType="payment_attachment" entityId={movement.id} label="payment proof" state={lifecycleResult.data?.current_state ?? "active"} userEmail={user.email ?? undefined} /></dd></div> : null}
    </dl></FormSection>
    {movement.original_transaction_id ? <InlineNotification kind="info" lowContrast hideCloseButton title="Linked correction" subtitle="This row is the reversal of the original movement shown above." /> : canReverse ? <FormSection title="Correction"><ReverseMovementControl movementId={movement.id} amount={movement.amount} movementType={movement.movement_type} blocked={readiness?.phase5_enabled !== true} /></FormSection> : null}
  </div></PageContainer>;
}
