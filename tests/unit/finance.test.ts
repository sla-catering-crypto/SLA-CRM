import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { allocateProportionally, calculateAccountBalance, calculateClosingFunds, calculateExpenseTotals, calculateNetSettlement, calculateOperatingResult, calculateSupplierBalance } from "@/lib/money/finance";
import { calculateBookingAmounts, calculateCustomerBalance, calculateNetCollections } from "@/lib/money/booking";

describe("Phase 5 financial calculations", () => {
  it("calculates item extensions and bill totals using decimal arithmetic", () => {
    const result = calculateExpenseTotals({ items: [
      { quantity: "50", unitPrice: "60" }, { quantity: "10", unitPrice: "150" }, { quantity: "20", unitPrice: "30" },
    ] });
    expect(result.subtotal).toBe("5100.00");
    expect(result.total).toBe("5100.00");
  });

  it("allocates shared expense paise deterministically", () => {
    expect(allocateProportionally("1001.00", [{ id: "a", base: "10000" }, { id: "b", base: "20000" }]))
      .toEqual([{ id: "a", amount: "333.67", base: "10000.00" }, { id: "b", amount: "667.33", base: "20000.00" }]);
  });

  it("reconciles cash including inflows and outflows", () => {
    expect(calculateClosingFunds({ opening: "25000", incoming: ["150000", "20000"], outgoing: ["65000", "25000", "10000", "15000"] })).toBe("80000.00");
    expect(calculateClosingFunds({ opening: "20000", incoming: ["5000"], outgoing: ["1500"] })).toBe("23500.00");
  });

  it("does not count supplier settlements as extra expenses", () => {
    expect(calculateSupplierBalance(["10000.00"], [{ amount: "4000.00", type: "payment" }]))
      .toEqual({ purchased: "10000.00", paid: "4000.00", due: "6000.00" });
  });

  it("keeps zero revenue margin undefined", () => {
    expect(calculateOperatingResult("0", "10", "15")).toEqual({ result: "-25.00", margin: null });
  });

  it("calculates remaining supplier credit after multiple settlements", () => {
    expect(calculateNetSettlement("10000.00", [{ amount: "4000.00", type: "payment" }, { amount: "6000.00", type: "payment" }]))
      .toEqual({ paid: "10000.00", due: "0.00" });
  });

  it("keeps owner movements outside revenue and operating expense fixtures", () => {
    expect(calculateAccountBalance("20000.00", [{ type: "owner_contribution", amount: "5000.00" }, { type: "owner_withdrawal", amount: "1500.00" }])).toBe("23500.00");
    expect(calculateOperatingResult("0.00", "0.00", "0.00")).toEqual({ result: "0.00", margin: null });
  });

  it("keeps internal transfers neutral across business funds", () => {
    const cash = calculateAccountBalance("20000.00", [{ type: "internal_transfer_out", amount: "10000.00" }]);
    const bank = calculateAccountBalance("30000.00", [{ type: "internal_transfer_in", amount: "10000.00" }]);
    expect([cash, bank, new Decimal(cash).plus(bank).toFixed(2)]).toEqual(["10000.00", "40000.00", "50000.00"]);
  });

  it("reverses a payment without changing incurred expense", () => {
    expect(calculateNetSettlement("5000.00", [{ amount: "2000.00", type: "payment" }, { amount: "1000.00", type: "payment" }, { amount: "1000.00", type: "reversal", originalType: "payment" }]))
      .toEqual({ paid: "2000.00", due: "3000.00" });
  });

  it("preserves paise at the NUMERIC(16,2) boundary", () => {
    const result = calculateExpenseTotals({ items: [], quickAmount: "99999999999999.99" });
    expect(result.total).toBe("99999999999999.99");
  });

  it("applies bill discount, extra charges, delivery and rounding once", () => {
    const result = calculateExpenseTotals({ items: [{ quantity: "2.5", unitPrice: "10.01" }], discount: "1.00", additionalCharges: "2.00", deliveryCharges: "3.00", roundingAdjustment: "0.01" });
    expect(result.lineAmounts).toEqual(["25.03"]);
    expect(result.total).toBe("29.04");
  });

  it("reconciles the Phase 6 integrated business scenario with exact decimals", () => {
    const regular = calculateBookingAmounts({
      sessions: [{ id: "regular", pricingMode: "per_plate", billablePlates: 500, plateRate: "200.00" }],
      vehicleCharge: "5000.00", additionalCharges: "0.00", discount: "5000.00", taxAmount: "0.00",
    });
    const regularNet = calculateNetCollections([
      { id: "regular-advance", movementType: "customer_advance", amount: "20000.00" },
      { id: "regular-final", movementType: "customer_payment", amount: "70000.00" },
    ]);
    const regularBalance = calculateCustomerBalance(regular.grandTotal, regularNet);
    const outsideBalance = calculateCustomerBalance("20000.00", "20000.00");

    const grocery = calculateExpenseTotals({ quickAmount: "35000.00", items: [] });
    const wages = calculateExpenseTotals({ quickAmount: "15000.00", items: [] });
    const transport = calculateExpenseTotals({ quickAmount: "5000.00", items: [] });
    const supplier = calculateSupplierBalance([grocery.total], [{ amount: "25000.00", type: "payment" }]);
    const staff = calculateNetSettlement(wages.total, [{ amount: "10000.00", type: "payment" }]);
    const earned = new Decimal(regular.grandTotal).plus("20000.00").toFixed(2);
    const incurred = new Decimal(grocery.total).plus(wages.total).plus(transport.total).toFixed(2);
    const result = calculateOperatingResult(earned, incurred, "0.00");
    const cash = calculateClosingFunds({ opening: "20000.00", incoming: ["20000.00"], outgoing: ["10000.00", "5000.00", "5000.00"] });
    const bank = calculateClosingFunds({ opening: "30000.00", incoming: ["70000.00", "20000.00", "10000.00"], outgoing: ["25000.00"] });

    expect(regular.grandTotal).toBe("100000.00");
    expect(regularBalance).toEqual({ outstanding: "10000.00", credit: "0.00" });
    expect(outsideBalance).toEqual({ outstanding: "0.00", credit: "0.00" });
    expect(new Decimal(regularNet).plus("20000.00").toFixed(2)).toBe("110000.00");
    expect(supplier).toEqual({ purchased: "35000.00", paid: "25000.00", due: "10000.00" });
    expect(staff).toEqual({ paid: "10000.00", due: "5000.00" });
    expect(incurred).toBe("55000.00");
    expect(result.result).toBe("65000.00");
    expect(cash).toBe("20000.00");
    expect(bank).toBe("105000.00");
    expect(new Decimal(cash).plus(bank).toFixed(2)).toBe("125000.00");
  });
});
