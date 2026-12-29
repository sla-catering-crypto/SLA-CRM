"use client";

import Decimal from "decimal.js";
import { useState, useTransition } from "react";
import { Button, InlineNotification, Select, SelectItem, TextArea, TextInput } from "@carbon/react";
import { useRouter } from "next/navigation";
import { allocateExpenseAcrossBookings } from "./allocation-actions";

export type AllocationBookingOption = { id: string; code: string; details: string };
type SelectedAllocation = { bookingId: string; amount: string };

export function ExpenseBookingAllocationForm({ expenseId, expenseCode, expenseAmount, bookings }: {
  expenseId: string; expenseCode: string; expenseAmount: string; bookings: AllocationBookingOption[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<SelectedAllocation[]>([]);
  const [candidate, setCandidate] = useState("");
  const [reason, setReason] = useState("");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [busy, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const selectedIds = new Set(selected.map((row) => row.bookingId));
  const remaining = bookings.filter((booking) => !selectedIds.has(booking.id));
  const total = selected.reduce((sum, row) => {
    try { return sum.plus(row.amount || "0"); } catch { return sum; }
  }, new Decimal(0));

  function addBooking() {
    if (!candidate || selected.length >= 100) return;
    setSelected((rows) => [...rows, { bookingId: candidate, amount: "" }]);
    setCandidate("");
  }
  function changeAmount(bookingId: string, amount: string) {
    setSelected((rows) => rows.map((row) => row.bookingId === bookingId ? { ...row, amount } : row));
  }
  function removeBooking(bookingId: string) {
    setSelected((rows) => rows.filter((row) => row.bookingId !== bookingId));
  }
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage("");
    startTransition(async () => {
      try {
        const result = await allocateExpenseAcrossBookings({ expenseId, requestKey, reason, allocations: selected });
        setSuccess(result.ok); setMessage(result.message);
        if (result.ok) { setRequestKey(crypto.randomUUID()); router.refresh(); }
      } catch {
        setSuccess(false); setMessage("Allocation could not be confirmed. Refresh the expense allocation history before retrying.");
      }
    });
  }
  const completeAmounts = selected.length >= 2 && selected.every((row) => /^\d{1,14}(?:\.\d{1,2})?$/.test(row.amount));
  const exactTotal = completeAmounts && total.eq(expenseAmount);

  return <form className="finance-form booking-allocation-form" onSubmit={submit}>
    <div className="booking-allocation-form__expense"><strong>{expenseCode}</strong><span>Bill total: ₹{expenseAmount}</span></div>
    {message ? <InlineNotification kind={success ? "success" : "error"} lowContrast hideCloseButton title={success ? "Allocation recorded" : "Allocation not saved"} subtitle={message} /> : null}
    {bookings.length < 2 ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Two eligible bookings are required" subtitle="Confirmed, in-progress or completed bookings are needed to allocate this bill." /> : null}
    <div className="booking-allocation-form__add">
      <Select id={`${expenseId}-allocation-booking`} labelText="Add a booking" value={candidate} onChange={(event) => setCandidate(event.currentTarget.value)}>
        <SelectItem value="" text="Choose a booking" />
        {remaining.map((booking) => <SelectItem key={booking.id} value={booking.id} text={`${booking.code} | ${booking.details}`} />)}
      </Select>
      <Button type="button" kind="tertiary" onClick={addBooking} disabled={!candidate || selected.length >= 100}>Add booking</Button>
    </div>
    {selected.map((row) => {
      const booking = bookings.find((item) => item.id === row.bookingId);
      return <div className="booking-allocation-row" key={row.bookingId}>
        <div><strong>{booking?.code ?? "Booking"}</strong><span>{booking?.details}</span></div>
        <TextInput id={`${expenseId}-${row.bookingId}-amount`} labelText="Allocated bill amount (INR)" inputMode="decimal" pattern="\d+(\.\d{1,2})?" value={row.amount} onChange={(event) => changeAmount(row.bookingId, event.currentTarget.value)} required />
        <Button type="button" kind="ghost" onClick={() => removeBooking(row.bookingId)}>Remove</Button>
      </div>;
    })}
    <TextArea id={`${expenseId}-allocation-reason`} labelText="Why is this bill shared across these bookings?" value={reason} onChange={(event) => setReason(event.currentTarget.value)} minLength={3} maxLength={1000} rows={2} required />
    <p className="booking-allocation-form__total">Allocation total: ₹{total.toFixed(2)} of ₹{expenseAmount}</p>
    <Button type="submit" disabled={busy || !exactTotal || reason.trim().length < 3}>{busy ? "Saving allocation..." : "Save exact allocation"}</Button>
  </form>;
}
