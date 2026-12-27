import { describe, expect, it } from "vitest";
import { financeExpenseSchema, ownerMovementSchema, supplierPaymentSchema } from "@/features/finance/schema";

const expense = {
  mode: "quick", purchaseDate: "2026-12-27", purchaseTime: "09:30", supplierId: "", supplierName: "Local shop", supplierMobile: "",
  billNumber: "", categoryId: "", category: "other", description: "Synthetic provisions", items: [], bookingId: "", bookingSessionId: "",
  classification: "general_operating", quickAmount: "1000.00", discount: "0.00", additionalCharges: "0.00", deliveryCharges: "0.00",
  roundingAdjustment: "0.00", totalAmount: "1000.00", amountPaid: "0.00", paymentMethod: "", accountId: "", upiAccountId: "",
  transferMethod: "", paymentDate: "", paymentTime: "", paymentReference: "", dueDate: "", billMissingReason: "Paper bill unavailable",
  notes: "Synthetic test",
};

describe("Phase 5 payment metadata validation", () => {
  it("allows an unpaid expense without account or payment details", () => {
    expect(financeExpenseSchema.safeParse(expense).success).toBe(true);
  });

  it("requires a linked UPI ID for a UPI supplier purchase payment", () => {
    expect(financeExpenseSchema.safeParse({ ...expense, amountPaid: "250.00", paymentMethod: "upi", accountId: "b3d76fb6-9106-4603-89a2-43ca76795973", paymentDate: "2026-12-27", paymentTime: "09:30", paymentReference: "UTR-TEST" }).success).toBe(false);
    expect(financeExpenseSchema.safeParse({ ...expense, amountPaid: "250.00", paymentMethod: "upi", accountId: "b3d76fb6-9106-4603-89a2-43ca76795973", upiAccountId: "88eb6004-d895-4391-896b-4745c0683fc9", paymentDate: "2026-12-27", paymentTime: "09:30", paymentReference: "UTR-TEST" }).success).toBe(true);
  });

  it("requires a transfer type for bank payments and rejects it for cash", () => {
    expect(supplierPaymentSchema.safeParse({ expenseId: "bb76e7f5-bdab-4e13-aebe-203a5375fb87", amount: "500.00", accountId: "b3d76fb6-9106-4603-89a2-43ca76795973", paymentMethod: "bank_transfer", transactionDate: "2026-12-27", transactionTime: "09:30", upiAccountId: "", transferMethod: "", reference: "UTR-TEST" }).success).toBe(false);
    expect(supplierPaymentSchema.safeParse({ expenseId: "bb76e7f5-bdab-4e13-aebe-203a5375fb87", amount: "500.00", accountId: "b3d76fb6-9106-4603-89a2-43ca76795973", paymentMethod: "bank_transfer", transactionDate: "2026-12-27", transactionTime: "09:30", upiAccountId: "", transferMethod: "neft", reference: "UTR-TEST" }).success).toBe(true);
  });

  it("applies the same UPI and bank-transfer requirements to owner movements", () => {
    const base = { kind: "contribution", amount: "1000.00", accountId: "b3d76fb6-9106-4603-89a2-43ca76795973", transactionDate: "2026-12-27", transactionTime: "09:30", upiAccountId: "", transferMethod: "", reference: "UTR-TEST", purpose: "Synthetic contribution", notes: "" };
    expect(ownerMovementSchema.safeParse({ ...base, paymentMethod: "upi" }).success).toBe(false);
    expect(ownerMovementSchema.safeParse({ ...base, paymentMethod: "bank_transfer", transferMethod: "imps" }).success).toBe(true);
  });
});
