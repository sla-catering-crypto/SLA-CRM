import { describe, expect, it } from "vitest";
import { paymentAccountSchema, upiPaymentAccountInputSchema } from "@/features/settings/payment-account-schema";

describe("payment account validation", () => {
  it("preserves leading zeroes and normalizes IFSC values", () => {
    const result = paymentAccountSchema.safeParse({
      accountType: "bank", accountId: "", accountName: "Synthetic bank", nickname: "Primary", notes: "",
      accountHolderName: "Synthetic Owner", bankName: "Synthetic Bank", accountNumber: "0012345000",
      confirmAccountNumber: "0012345000", ifscCode: "sbin0001234", branchName: "Test branch", accountKind: "savings",
      openingBalance: "0.00", openingDate: "2026-12-25", isDefault: true,
    });
    expect(result.success).toBe(true);
    if (result.success && result.data.accountType === "bank") {
      expect(result.data.accountNumber).toBe("0012345000");
      expect(result.data.ifscCode).toBe("SBIN0001234");
    }
  });

  it("rejects mismatched account numbers, invalid IFSC and opening balance without a date", () => {
    const result = paymentAccountSchema.safeParse({
      accountType: "bank", accountId: "", accountName: "Synthetic bank", nickname: "", notes: "",
      accountHolderName: "Synthetic Owner", bankName: "Synthetic Bank", accountNumber: "0012345",
      confirmAccountNumber: "0012346", ifscCode: "bad", branchName: "", accountKind: "savings",
      openingBalance: "100.00", openingDate: "", isDefault: false,
    });
    expect(result.success).toBe(false);
  });

  it("normalizes UPI IDs and accepts multiple linked configuration records", () => {
    const result = upiPaymentAccountInputSchema.safeParse({
      id: "", upiId: "CATERING.Owner@okbank", accountHolderName: "Synthetic Owner", application: "other",
      registeredMobile: "", bankAccountId: "00000000-0000-4000-8000-000000000001", qrImagePath: "",
      displayName: "Synthetic UPI", isDefault: false, active: true,
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.upiId).toBe("catering.owner@okbank");
  });
});
