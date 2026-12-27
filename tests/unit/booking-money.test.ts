import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { allocateSharedAmount, calculateBookingAmounts, calculateCustomerBalance, calculateNetCollections, calculatePaymentAccountBalance, calculateRefundDue, calculateSessionEarnedRevenue, sessionSubtotal } from "@/lib/money/booking";

describe("booking exact-decimal calculations", () => {
  it("calculates a single per-plate session and shared vehicle charge", () => {
    const totals = calculateBookingAmounts({
      sessions: [{ id: "lunch", pricingMode: "per_plate", billablePlates: 500, plateRate: "200.00" }],
      vehicleCharge: "5000.00", additionalCharges: "0.00", discount: "0.00",
    });
    expect(totals.foodSubtotal).toBe("100000.00");
    expect(totals.grandTotal).toBe("105000.00");
    expect(calculateCustomerBalance(totals.grandTotal, "25000.00")).toEqual({ outstanding: "80000.00", credit: "0.00" });
  });

  it("applies a percentage discount to the full subtotal and rounds to paise half up", () => {
    const totals = calculateBookingAmounts({
      sessions: [{ id: "lunch", pricingMode: "per_plate", billablePlates: 1, plateRate: "100.05" }],
      vehicleCharge: "10.00", additionalCharges: "0.00", discountType: "percentage", discount: "10.00",
    });
    expect(totals.foodSubtotal).toBe("100.05");
    expect(totals.discount).toBe("11.01");
    expect(totals.grandTotal).toBe("99.04");
    expect(() => calculateBookingAmounts({
      sessions: [{ id: "lunch", pricingMode: "per_plate", billablePlates: 1, plateRate: "10.00" }],
      vehicleCharge: "0.00", additionalCharges: "0.00", discountType: "percentage", discount: "100.01",
    })).toThrow("Percentage discounts must be between zero and 100.");
  });

  it("covers the no-advance, fixed-contract, full-payment and customer-credit fixtures", () => {
    const unpaid = calculateBookingAmounts({
      sessions: [{ id: "lunch", pricingMode: "per_plate", billablePlates: 100, plateRate: "150.00" }],
      vehicleCharge: "0.00", additionalCharges: "0.00", discount: "0.00",
    });
    expect(unpaid.grandTotal).toBe("15000.00");
    expect(calculateCustomerBalance(unpaid.grandTotal, "0.00")).toEqual({ outstanding: "15000.00", credit: "0.00" });

    const fixed = calculateBookingAmounts({
      sessions: [{ id: "dinner", pricingMode: "fixed_fee", billablePlates: 0, fixedFee: "50000.00" }],
      vehicleCharge: "3000.00", additionalCharges: "0.00", discount: "2000.00",
    });
    expect(fixed.grandTotal).toBe("51000.00");
    expect(calculateCustomerBalance(fixed.grandTotal, "20000.00")).toEqual({ outstanding: "31000.00", credit: "0.00" });
    expect(calculateCustomerBalance("25000.00", "25000.00")).toEqual({ outstanding: "0.00", credit: "0.00" });
    expect(calculateCustomerBalance("25000.00", "30000.00")).toEqual({ outstanding: "0.00", credit: "5000.00" });
  });

  it("calculates the approved synthetic multi-day wedding arithmetic", () => {
    const sessions = [
      { id: "breakfast", pricingMode: "per_plate" as const, billablePlates: 100, plateRate: "100.00" },
      { id: "lunch", pricingMode: "per_plate" as const, billablePlates: 200, plateRate: "200.00" },
      { id: "dinner", pricingMode: "per_plate" as const, billablePlates: 150, plateRate: "300.00" },
    ];
    expect(sessionSubtotal(sessions[0]).toFixed(2)).toBe("10000.00");
    const totals = calculateBookingAmounts({ sessions, vehicleCharge: "1900.00", additionalCharges: "0", discount: "0" });
    expect(totals).toMatchObject({ foodSubtotal: "95000.00", grandTotal: "96900.00" });
    expect(calculateCustomerBalance(totals.grandTotal, "30000.00").outstanding).toBe("66900.00");
    const earned = calculateSessionEarnedRevenue({ sessions: [
      { ...sessions[0], completed: true }, { ...sessions[1], completed: true }, { ...sessions[2], completed: true },
    ], vehicleCharge: "1900.00", additionalCharges: "0.00", discount: "0.00" });
    expect(earned.get("breakfast")).toBe("10200.00");
    expect(earned.get("lunch")).toBe("40800.00");
    expect(earned.get("dinner")).toBe("45900.00");
    expect(new Decimal(earned.get("breakfast")!).plus(earned.get("lunch")!).toFixed(2)).toBe("51000.00");
    const partial = calculateSessionEarnedRevenue({ sessions: [
      { ...sessions[0], completed: true }, { ...sessions[1], completed: true }, { ...sessions[2], completed: false },
    ], vehicleCharge: "1900.00", additionalCharges: "0.00", discount: "0.00" });
    expect(partial.get("dinner")).toBe("0.00");
  });

  it("allocates every paise deterministically", () => {
    const sessions = [
      { id: "december", pricingMode: "fixed_fee" as const, billablePlates: 0, fixedFee: "10000.00" },
      { id: "january", pricingMode: "fixed_fee" as const, billablePlates: 0, fixedFee: "20000.00" },
    ];
    const allocations = allocateSharedAmount("1001.00", sessions);
    expect(allocations.get("december")).toBe("333.67");
    expect(allocations.get("january")).toBe("667.33");
  });

  it("reports excess collections as credit and rejects negative plates", () => {
    expect(calculateCustomerBalance("100.00", "125.00")).toEqual({ outstanding: "0.00", credit: "25.00" });
    expect(() => sessionSubtotal({ id: "bad", pricingMode: "per_plate", billablePlates: -1, plateRate: "1.00" })).toThrow();
  });

  it("handles multiple collections, refund calculation, and linked reversals", () => {
    const movements = [
      { id: "advance", movementType: "customer_advance" as const, amount: "10000.00" },
      { id: "payment-2", movementType: "customer_payment" as const, amount: "15000.00" },
      { id: "payment-3", movementType: "customer_payment" as const, amount: "25000.00" },
    ];
    expect(calculateNetCollections(movements)).toBe("50000.00");
    expect(calculateCustomerBalance("50000.00", calculateNetCollections(movements))).toEqual({ outstanding: "0.00", credit: "0.00" });
    expect(calculateRefundDue("10000.00", "2000.00")).toBe("8000.00");
    expect(calculateNetCollections([...movements, { id: "reversal", movementType: "reversal", amount: "5000.00", originalTransactionId: "payment-2" }])).toBe("45000.00");
  });

  it("reconciles opening balance, UPI receipts and bank transfers in one bank ledger", () => {
    const movements = [
      { id: "opening", accountId: "bank-1", movementType: "opening_balance" as const, amount: "10000.00" },
      { id: "upi-receipt", accountId: "bank-1", movementType: "customer_advance" as const, amount: "5000.00" },
      { id: "transfer-receipt", accountId: "bank-1", movementType: "customer_payment" as const, amount: "3000.00" },
    ];
    expect(calculatePaymentAccountBalance(movements, "bank-1")).toBe("18000.00");
    expect(calculatePaymentAccountBalance(movements, "upi-config-1")).toBe("0.00");
  });
});
