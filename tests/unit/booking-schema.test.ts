import { describe, expect, it } from "vitest";
import { bookingDraftSchema, bookingFormSchema, createBookingDefaults } from "@/features/bookings/booking-schema";

function validBooking() {
  const values = createBookingDefaults();
  values.customerName = "Synthetic Customer";
  values.mobileNumber = "+91 98765 43210";
  values.defaultVenue = "Synthetic Hall";
  values.sessions[0].plateRate = "200.00";
  values.sessions[0].menuRows = [{ item: "Rice", foodType: "vegetarian", category: "rice", notes: "" }];
  return values;
}

describe("booking server validation", () => {
  it("accepts a valid Indian mobile and explicit HTTPS map URL", () => {
    const values = validBooking();
    values.locationUrl = "https://maps.google.com/?q=synthetic";
    expect(bookingFormSchema.safeParse(values).success).toBe(true);
  });

  it("rejects impossible calendar dates and equal session times", () => {
    const values = validBooking();
    values.sessions[0].date = "2027-02-31";
    values.sessions[0].endTime = values.sessions[0].startTime;
    const result = bookingFormSchema.safeParse(values);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((issue) => issue.path.join("."))).toEqual(expect.arrayContaining(["sessions.0.date", "sessions.0.endTime"]));
  });

  it("rejects unsafe event-location links", () => {
    const values = validBooking();
    values.locationUrl = "javascript:alert(1)";
    expect(bookingFormSchema.safeParse(values).success).toBe(false);
  });

  it("allows confirmation without an advance and requires payment details for a non-zero advance", () => {
    const unpaid = validBooking();
    expect(bookingFormSchema.safeParse(unpaid).success).toBe(true);
    unpaid.paymentMethod = "upi";
    expect(bookingFormSchema.safeParse(unpaid).success).toBe(true);
    const paid = validBooking();
    paid.advanceAmount = "1.00";
    expect(bookingFormSchema.safeParse(paid).success).toBe(false);
    paid.paymentMethod = "cash";
    paid.receivingAccountId = "00000000-0000-4000-8000-000000000001";
    expect(bookingFormSchema.safeParse(paid).success).toBe(true);
  });

  it("requires method-specific receiving and reference details for positive UPI and bank transfer payments", () => {
    const upi = validBooking();
    upi.advanceAmount = "500.00";
    upi.paymentMethod = "upi";
    upi.receivingAccountId = "00000000-0000-4000-8000-000000000001";
    upi.upiAccountId = "00000000-0000-4000-8000-000000000002";
    expect(bookingFormSchema.safeParse(upi).success).toBe(false);
    upi.paymentReference = "SYNTHETIC-UTR-1";
    expect(bookingFormSchema.safeParse(upi).success).toBe(true);

    const transfer = validBooking();
    transfer.advanceAmount = "800.00";
    transfer.paymentMethod = "bank_transfer";
    transfer.receivingAccountId = "00000000-0000-4000-8000-000000000001";
    transfer.transferMethod = "neft";
    transfer.paymentReference = "SYNTHETIC-UTR-2";
    expect(bookingFormSchema.safeParse(transfer).success).toBe(true);
    transfer.transferMethod = "";
    expect(bookingFormSchema.safeParse(transfer).success).toBe(false);
  });

  it("rejects percentage discounts above one hundred percent", () => {
    const values = validBooking();
    values.discountType = "percentage";
    values.discount = "100.01";
    expect(bookingFormSchema.safeParse(values).success).toBe(false);
  });

  it("accepts an incomplete draft while confirmation validation still rejects it", () => {
    const values = createBookingDefaults();
    values.sessions = [];
    values.customerName = "";
    values.defaultVenue = "";
    expect(bookingDraftSchema.safeParse(values).success).toBe(true);
    expect(bookingFormSchema.safeParse(values).success).toBe(false);
  });
});
