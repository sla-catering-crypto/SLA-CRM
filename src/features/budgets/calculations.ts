import Decimal from "decimal.js";

export type BudgetStatus = "not-configured" | "no-spending-limit" | "within-budget" | "approaching-limit" | "critical" | "exhausted" | "overspent";

export interface BudgetCalculation {
  configured: boolean;
  total: string | null;
  incurred: string;
  paid: string;
  pending: string;
  remaining: string | null;
  overspending: string | null;
  utilizationPercent: string | null;
  status: BudgetStatus;
  crossedThresholds: number[];
}

export function calculateBudget(input: { configured: boolean; total: string | null; incurred: string; paid: string }): BudgetCalculation {
  const incurred = new Decimal(input.incurred);
  const paid = new Decimal(input.paid);
  const pending = Decimal.max(incurred.minus(paid), 0);
  if (!input.configured || input.total === null) return {
    configured: false, total: null, incurred: incurred.toFixed(2), paid: paid.toFixed(2), pending: pending.toFixed(2),
    remaining: null, overspending: null, utilizationPercent: null, status: "not-configured", crossedThresholds: [],
  };
  const total = new Decimal(input.total);
  const remaining = total.minus(incurred);
  if (total.isZero()) return {
    configured: true, total: total.toFixed(2), incurred: incurred.toFixed(2), paid: paid.toFixed(2), pending: pending.toFixed(2),
    remaining: remaining.toFixed(2), overspending: Decimal.max(incurred, 0).toFixed(2), utilizationPercent: null,
    status: incurred.gt(0) ? "no-spending-limit" : "within-budget", crossedThresholds: [],
  };
  const utilization = incurred.div(total).mul(100);
  const crossedThresholds = [80, 90, 100, 101].filter((threshold) => threshold === 101 ? utilization.gt(100) : utilization.gte(threshold));
  const status: BudgetStatus = utilization.gt(100) ? "overspent" : utilization.eq(100) ? "exhausted" : utilization.gte(90) ? "critical" : utilization.gte(80) ? "approaching-limit" : "within-budget";
  return {
    configured: true, total: total.toFixed(2), incurred: incurred.toFixed(2), paid: paid.toFixed(2), pending: pending.toFixed(2),
    remaining: remaining.toFixed(2), overspending: Decimal.max(incurred.minus(total), 0).toFixed(2),
    utilizationPercent: utilization.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2), status, crossedThresholds,
  };
}

export function calculateCategoryBudget(input: { allocated: string; incurred: string; paid: string }) {
  return calculateBudget({ configured: true, total: input.allocated, incurred: input.incurred, paid: input.paid });
}

export function budgetExpenseDate(input: { sourceType: string; status: string; classification: string; purchaseDate?: string | null; workDate?: string | null; incurredDate: string }): string | null {
  if (input.status !== "incurred" || input.classification === "asset_purchase") return null;
  if (input.sourceType === "supplier_purchase") return input.purchaseDate || input.incurredDate;
  if (input.sourceType === "booking_staff") return input.workDate || input.incurredDate;
  return input.incurredDate;
}

export function netEligibleSettlement(movements: Array<{ type: string; amount: string; originalType?: string }>): string {
  const net = movements.reduce((sum, movement) => {
    const amount = new Decimal(movement.amount);
    if (movement.type === "supplier_payment" || movement.type === "staff_salary_payment") return sum.plus(amount);
    if (movement.type === "reversal" && (movement.originalType === "supplier_payment" || movement.originalType === "staff_salary_payment")) return sum.minus(amount);
    return sum;
  }, new Decimal(0));
  return Decimal.max(net, 0).toFixed(2);
}

export function newlyCrossedBudgetThresholds(utilizationPercent: string, alreadyRecorded: number[] = []) {
  const utilization = new Decimal(utilizationPercent);
  return [80, 90, 100, 101].filter((threshold) => !alreadyRecorded.includes(threshold) && (threshold === 101 ? utilization.gt(100) : utilization.gte(threshold)));
}

export function reminderScheduleIsCurrent(input: { active: boolean; scheduledSignature: string; currentSignature: string }) {
  return input.active && input.scheduledSignature === input.currentSignature;
}

export function formatPercent(value: string | null) {
  return value === null ? "Not calculated" : `${value}%`;
}
