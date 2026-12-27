import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export type WageAssignment = { id: string; agreedSalary: string; incurred: boolean };
export type WageMovement = {
  id: string;
  assignmentId: string;
  movementType: "staff_salary_payment" | "reversal";
  amount: string;
  originalTransactionId?: string | null;
};

export type WageBalance = {
  assignmentId: string;
  agreed: string;
  incurred: string;
  paid: string;
  pending: string;
  overpaid: string;
  status: "unpaid" | "partially_paid" | "paid" | "overpaid";
};

export function calculateWageBalances(assignments: WageAssignment[], movements: WageMovement[]): WageBalance[] {
  const byId = new Map(movements.map((movement) => [movement.id, movement]));
  return assignments.map((assignment) => {
    const agreed = new Decimal(assignment.agreedSalary);
    if (!agreed.isFinite() || agreed.isNegative()) throw new RangeError("Agreed wages must be finite and non-negative.");
    const paid = movements.reduce((sum, movement) => {
      if (movement.assignmentId !== assignment.id) return sum;
      const amount = new Decimal(movement.amount);
      if (!amount.isFinite() || amount.isNegative()) throw new RangeError("Salary movements must be finite and non-negative.");
      if (movement.movementType === "staff_salary_payment") return sum.plus(amount);
      const original = movement.originalTransactionId ? byId.get(movement.originalTransactionId) : undefined;
      if (!original || original.movementType !== "staff_salary_payment") throw new TypeError("A salary reversal must reference a salary payment.");
      return sum.minus(amount);
    }, new Decimal(0));
    if (paid.isNegative()) throw new RangeError("Net salary payments cannot be negative.");
    const overpaid = Decimal.max(paid.minus(agreed), 0);
    const pending = Decimal.max(agreed.minus(paid), 0);
    return {
      assignmentId: assignment.id,
      agreed: agreed.toFixed(2),
      incurred: assignment.incurred ? agreed.toFixed(2) : "0.00",
      paid: paid.toFixed(2),
      pending: pending.toFixed(2),
      overpaid: overpaid.toFixed(2),
      status: overpaid.gt(0) ? "overpaid" : paid.isZero() ? "unpaid" : pending.isZero() ? "paid" : "partially_paid",
    };
  });
}

export function summarizeWages(balances: WageBalance[]) {
  return balances.reduce((total, balance) => ({
    agreed: new Decimal(total.agreed).plus(balance.agreed).toFixed(2),
    incurred: new Decimal(total.incurred).plus(balance.incurred).toFixed(2),
    paid: new Decimal(total.paid).plus(balance.paid).toFixed(2),
    pending: new Decimal(total.pending).plus(balance.pending).toFixed(2),
  }), { agreed: "0.00", incurred: "0.00", paid: "0.00", pending: "0.00" });
}
