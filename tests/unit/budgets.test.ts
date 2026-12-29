import { describe, expect, it } from "vitest";
import { budgetExpenseDate, calculateBudget, calculateCategoryBudget, newlyCrossedBudgetThresholds, netEligibleSettlement, reminderScheduleIsCurrent } from "@/features/budgets/calculations";

describe("monthly operating budget calculations", () => {
  it("keeps the exact 100000 / 75000 fixture at 25000 remaining and 75 percent", () => {
    expect(calculateBudget({ configured: true, total: "100000.00", incurred: "75000.00", paid: "75000.00" })).toMatchObject({ remaining: "25000.00", utilizationPercent: "75.00", status: "within-budget" });
  });

  it("raises one 80 percent warning threshold", () => {
    const result = calculateBudget({ configured: true, total: "100000", incurred: "80000", paid: "0" });
    expect(result).toMatchObject({ remaining: "20000.00", utilizationPercent: "80.00", status: "approaching-limit", crossedThresholds: [80] });
    expect(newlyCrossedBudgetThresholds("80.00", result.crossedThresholds)).toEqual([]);
  });

  it("marks 90 percent as critical", () => {
    expect(calculateBudget({ configured: true, total: "100000", incurred: "90000", paid: "0" })).toMatchObject({ remaining: "10000.00", utilizationPercent: "90.00", status: "critical", crossedThresholds: [80, 90] });
  });

  it("marks a fully consumed plan as exhausted", () => {
    expect(calculateBudget({ configured: true, total: "100000", incurred: "100000", paid: "0" })).toMatchObject({ remaining: "0.00", utilizationPercent: "100.00", overspending: "0.00", status: "exhausted", crossedThresholds: [80, 90, 100] });
  });

  it("retains negative remaining and exact overspend above budget", () => {
    expect(calculateBudget({ configured: true, total: "100000", incurred: "115000", paid: "50000" })).toMatchObject({ remaining: "-15000.00", overspending: "15000.00", utilizationPercent: "115.00", pending: "65000.00", status: "overspent", crossedThresholds: [80, 90, 100, 101] });
  });

  it("counts a supplier purchase once even when only part is settled", () => {
    const settlement = netEligibleSettlement([{ type: "supplier_payment", amount: "5000.00" }]);
    expect(calculateBudget({ configured: true, total: "100000", incurred: "20000", paid: settlement })).toMatchObject({ incurred: "20000.00", paid: "5000.00", pending: "15000.00", remaining: "80000.00" });
  });

  it("does not increase budget consumption when supplier balance is settled", () => {
    const paid = netEligibleSettlement([{ type: "supplier_payment", amount: "5000.00" }, { type: "supplier_payment", amount: "15000.00" }]);
    expect(calculateBudget({ configured: true, total: "100000", incurred: "20000", paid })).toMatchObject({ incurred: "20000.00", paid: "20000.00", pending: "0.00", remaining: "80000.00" });
  });

  it("counts incurred wages once and excludes a reversed salary settlement", () => {
    const paid = netEligibleSettlement([{ type: "staff_salary_payment", amount: "4000.00" }, { type: "reversal", amount: "1000.00", originalType: "staff_salary_payment" }]);
    expect(calculateBudget({ configured: true, total: "20000", incurred: "10000", paid })).toMatchObject({ incurred: "10000.00", paid: "3000.00", pending: "7000.00" });
  });

  it("excludes owner movements and internal transfers from linked expense settlement", () => {
    expect(netEligibleSettlement([{ type: "owner_withdrawal", amount: "5000" }, { type: "internal_transfer_out", amount: "3000" }, { type: "owner_contribution", amount: "10000" }])).toBe("0.00");
  });

  it("uses purchase date for a supplier purchase across calendar months", () => {
    expect(budgetExpenseDate({ sourceType: "supplier_purchase", status: "incurred", classification: "direct_session", purchaseDate: "2026-12-31", incurredDate: "2027-01-01" })).toBe("2026-12-31");
  });

  it("uses work date for staff wages and incurred date for overhead", () => {
    expect(budgetExpenseDate({ sourceType: "booking_staff", status: "incurred", classification: "direct_session", workDate: "2027-01-01", incurredDate: "2026-12-31" })).toBe("2027-01-01");
    expect(budgetExpenseDate({ sourceType: "manual", status: "incurred", classification: "general_operating", incurredDate: "2027-01-01" })).toBe("2027-01-01");
  });

  it("excludes reversed expenses and assets from operating budget consumption", () => {
    expect(budgetExpenseDate({ sourceType: "supplier_purchase", status: "reversed", classification: "direct_session", purchaseDate: "2027-01-01", incurredDate: "2027-01-01" })).toBeNull();
    expect(budgetExpenseDate({ sourceType: "supplier_purchase", status: "incurred", classification: "asset_purchase", purchaseDate: "2027-01-01", incurredDate: "2027-01-01" })).toBeNull();
  });

  it("does not divide by zero and still exposes unbudgeted spend", () => {
    expect(calculateBudget({ configured: true, total: "0.00", incurred: "500.00", paid: "0" })).toMatchObject({ remaining: "-500.00", overspending: "500.00", utilizationPercent: null, status: "no-spending-limit" });
  });

  it("distinguishes a missing budget from an intentionally zero category budget", () => {
    expect(calculateBudget({ configured: false, total: null, incurred: "250.00", paid: "0" }).status).toBe("not-configured");
    expect(calculateCategoryBudget({ allocated: "0.00", incurred: "250.00", paid: "0" }).status).toBe("no-spending-limit");
  });

  it("deduplicates alerts and suppresses reminders after a schedule change", () => {
    expect(newlyCrossedBudgetThresholds("115.00", [80, 90])).toEqual([100, 101]);
    expect(reminderScheduleIsCurrent({ active: true, scheduledSignature: "old", currentSignature: "new" })).toBe(false);
    expect(reminderScheduleIsCurrent({ active: false, scheduledSignature: "same", currentSignature: "same" })).toBe(false);
  });
});
