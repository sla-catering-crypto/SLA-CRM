import { formatINR } from "@/lib/format/india";

export function EventFinancialSummary({
  customer, staff, otherDirectCosts = null, earnedRevenue = null, estimatedContribution = null, provisional = true,
}: {
  customer: { food: string; vehicle: string; additional: string; discount: string; total: string; received: string; outstanding: string };
  staff: { agreed: string; incurred: string; paid: string; pending: string };
  otherDirectCosts?: string | null;
  earnedRevenue?: string | null;
  estimatedContribution?: string | null;
  provisional?: boolean;
}) {
  return <section className="outside-event-financial-summary" aria-label="Event financial summary">
    <section className="booking-financial-summary">
      <div className="booking-financial-summary__heading"><h2>Customer charges</h2></div>
      <dl>
        <div><dt>Food and cooking</dt><dd>{formatINR(customer.food)}</dd></div>
        <div><dt>Vehicle charges</dt><dd>{formatINR(customer.vehicle)}</dd></div>
        <div><dt>Additional charges</dt><dd>{formatINR(customer.additional)}</dd></div>
        <div><dt>Discount</dt><dd>−{formatINR(customer.discount)}</dd></div>
        <div className="booking-financial-summary__total"><dt>Grand total</dt><dd>{formatINR(customer.total)}</dd></div>
        <div><dt>Customer payments</dt><dd>{formatINR(customer.received)}</dd></div>
        <div className="booking-financial-summary__balance"><dt>Customer outstanding</dt><dd>{formatINR(customer.outstanding)}</dd></div>
      </dl>
    </section>
    <section className="booking-financial-summary booking-financial-summary--internal">
      <div className="booking-financial-summary__heading"><h2>Internal costs</h2></div>
      <dl>
        <div><dt>Agreed staff wages</dt><dd>{formatINR(staff.agreed)}</dd></div>
        <div><dt>Incurred staff wages</dt><dd>{formatINR(staff.incurred)}</dd></div>
        <div><dt>Staff wages paid</dt><dd>{formatINR(staff.paid)}</dd></div>
        <div><dt>Staff wages pending</dt><dd>{formatINR(staff.pending)}</dd></div>
        {otherDirectCosts !== null ? <div><dt>Other direct costs</dt><dd>{formatINR(otherDirectCosts)}</dd></div> : null}
        {earnedRevenue !== null ? <div><dt>Earned revenue</dt><dd>{formatINR(earnedRevenue)}</dd></div> : null}
        {estimatedContribution !== null ? <div><dt>Estimated contribution</dt><dd>{formatINR(estimatedContribution)}</dd></div> : null}
      </dl>
      <p>{provisional ? "Contribution remains provisional until all direct costs and eligible session revenue are verified." : "Internal wage and cost details are visible only to authorized staff."}</p>
    </section>
  </section>;
}
