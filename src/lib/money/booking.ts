import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export type SessionPrice = {
  id: string;
  pricingMode: "per_plate" | "fixed_fee";
  billablePlates: number;
  plateRate?: string;
  fixedFee?: string;
};

export type BookingAmounts = {
  foodSubtotal: string;
  vehicleCharge: string;
  additionalCharges: string;
  discountType: "fixed" | "percentage";
  discountInput: string;
  discount: string;
  taxAmount: string;
  grandTotal: string;
};

export function sessionSubtotal(session: SessionPrice): Decimal {
  if (!Number.isSafeInteger(session.billablePlates) || session.billablePlates < 0) {
    throw new RangeError("Billable plates must be a non-negative safe integer.");
  }
  if (session.pricingMode === "per_plate") {
    if (!session.plateRate) throw new TypeError("A plate rate is required.");
    return new Decimal(session.billablePlates).mul(session.plateRate).toDecimalPlaces(2);
  }
  if (!session.fixedFee) throw new TypeError("A fixed fee is required.");
  return new Decimal(session.fixedFee).toDecimalPlaces(2);
}

export function calculateBookingAmounts(input: {
  sessions: SessionPrice[];
  vehicleCharge: string;
  additionalCharges: string;
  discount: string;
  discountType?: "fixed" | "percentage";
  taxAmount?: string;
}): BookingAmounts {
  const foodSubtotal = input.sessions.reduce((sum, session) => sum.plus(sessionSubtotal(session)), new Decimal(0));
  const vehicleCharge = new Decimal(input.vehicleCharge);
  const additionalCharges = new Decimal(input.additionalCharges);
  const discountInput = new Decimal(input.discount);
  const discountType = input.discountType ?? "fixed";
  const taxAmount = new Decimal(input.taxAmount ?? "0.00");
  const eligibleSubtotal = foodSubtotal.plus(vehicleCharge).plus(additionalCharges);
  const discount = discountType === "percentage"
    ? eligibleSubtotal.mul(discountInput).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    : discountInput;
  const grandTotal = foodSubtotal.plus(vehicleCharge).plus(additionalCharges).minus(discount).plus(taxAmount);
  if ([vehicleCharge, additionalCharges, discountInput, discount, taxAmount].some((value) => !value.isFinite() || value.isNegative())) {
    throw new RangeError("Booking amounts must be finite and non-negative.");
  }
  if (discountType === "percentage" && discountInput.gt(100)) {
    throw new RangeError("Percentage discounts must be between zero and 100.");
  }
  if (discount.gt(eligibleSubtotal)) {
    throw new RangeError("Discount cannot exceed the pre-tax booking amount.");
  }
  return {
    foodSubtotal: foodSubtotal.toFixed(2),
    vehicleCharge: vehicleCharge.toFixed(2),
    additionalCharges: additionalCharges.toFixed(2),
    discountType,
    discountInput: discountInput.toFixed(2),
    discount: discount.toFixed(2),
    taxAmount: taxAmount.toFixed(2),
    grandTotal: grandTotal.toFixed(2),
  };
}

export function calculateCustomerBalance(grandTotal: string, netCollections: string) {
  const total = new Decimal(grandTotal);
  const collections = new Decimal(netCollections);
  if (!total.isFinite() || total.isNegative() || !collections.isFinite()) {
    throw new RangeError("Totals must be finite and the booking total cannot be negative.");
  }
  return {
    outstanding: Decimal.max(total.minus(collections), 0).toFixed(2),
    credit: Decimal.max(collections.minus(total), 0).toFixed(2),
  };
}

export type MoneyMovement = {
  id: string;
  movementType: "customer_advance" | "customer_payment" | "refund" | "reversal" | "staff_salary_payment";
  amount: string;
  originalTransactionId?: string | null;
};

export function calculateNetCollections(movements: MoneyMovement[]): string {
  const byId = new Map(movements.map((movement) => [movement.id, movement]));
  const net = movements.reduce((sum, movement) => {
    const amount = new Decimal(movement.amount);
    if (!amount.isFinite() || amount.isNegative()) throw new RangeError("Movement amounts must be finite and non-negative.");
    if (movement.movementType === "customer_advance" || movement.movementType === "customer_payment") return sum.plus(amount);
    if (movement.movementType === "staff_salary_payment") return sum;
    if (movement.movementType === "refund") return sum.minus(amount);
    const original = movement.originalTransactionId ? byId.get(movement.originalTransactionId) : undefined;
    if (!original) throw new TypeError("A reversal must reference an existing transaction.");
    const originalWasCollection = original.movementType === "customer_advance" || original.movementType === "customer_payment";
    if (original.movementType === "staff_salary_payment") return sum;
    return originalWasCollection ? sum.minus(amount) : sum.plus(amount);
  }, new Decimal(0));
  return net.toFixed(2);
}

export type PaymentAccountMovement = {
  id: string;
  accountId: string;
  movementType: "opening_balance" | "customer_advance" | "customer_payment" | "refund" | "reversal" | "staff_salary_payment";
  amount: string;
  originalTransactionId?: string | null;
};

/** Computes one cash or bank balance from the canonical movement ledger; a UPI ID is never a ledger account. */
export function calculatePaymentAccountBalance(movements: PaymentAccountMovement[], accountId: string): string {
  const accountMovements = movements.filter((movement) => movement.accountId === accountId);
  const byId = new Map(accountMovements.map((movement) => [movement.id, movement]));
  const balance = accountMovements.reduce((sum, movement) => {
    const amount = new Decimal(movement.amount);
    if (!amount.isFinite() || amount.isNegative()) throw new RangeError("Account movements must have finite non-negative amounts.");
    if (movement.movementType === "opening_balance" || movement.movementType === "customer_advance" || movement.movementType === "customer_payment") return sum.plus(amount);
    if (movement.movementType === "staff_salary_payment") return sum.minus(amount);
    if (movement.movementType === "refund") return sum.minus(amount);
    const original = movement.originalTransactionId ? byId.get(movement.originalTransactionId) : undefined;
    if (!original) throw new TypeError("A payment-account reversal must reference a movement in the same account.");
    return original.movementType === "refund" || original.movementType === "staff_salary_payment" ? sum.plus(amount) : sum.minus(amount);
  }, new Decimal(0));
  return balance.toFixed(2);
}

export function calculateRefundDue(netCollections: string, approvedRetainedCharge: string): string {
  const collections = new Decimal(netCollections);
  const retained = new Decimal(approvedRetainedCharge);
  if (!collections.isFinite() || !retained.isFinite() || retained.isNegative()) throw new RangeError("Refund values are invalid.");
  return Decimal.max(collections.minus(retained), 0).toFixed(2);
}

/** Allocate an amount in paise by session subtotal, assigning remainder paise by stable input order. */
export function allocateSharedAmount(amount: string, sessions: SessionPrice[]): Map<string, string> {
  const total = new Decimal(amount);
  if (!total.isFinite() || total.isNegative()) throw new RangeError("Allocation amount must be finite and non-negative.");
  if (sessions.length === 0) return new Map();
  const weights = sessions.map(sessionSubtotal);
  const weightTotal = weights.reduce((sum, weight) => sum.plus(weight), new Decimal(0));
  if (weightTotal.isZero()) {
    const equalPaise = total.mul(100).div(sessions.length).toDecimalPlaces(0, Decimal.ROUND_FLOOR);
    let remainder = total.mul(100).minus(equalPaise.mul(sessions.length));
    const result = new Map<string, string>();
    for (const session of sessions) {
      const addPaise = remainder.greaterThan(0);
      if (addPaise) remainder = remainder.minus(1);
      result.set(session.id, equalPaise.plus(addPaise ? 1 : 0).div(100).toFixed(2));
    }
    return result;
  }
  const totalPaise = total.mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const allocations = weights.map((weight) => totalPaise.mul(weight).div(weightTotal));
  const base = allocations.map((allocation) => allocation.toDecimalPlaces(0, Decimal.ROUND_FLOOR));
  let remaining = totalPaise.minus(base.reduce((sum, paise) => sum.plus(paise), new Decimal(0)));
  const order = allocations.map((allocation, index) => ({ index, fraction: allocation.minus(base[index]) }))
    .sort((left, right) => right.fraction.comparedTo(left.fraction) || left.index - right.index);
  for (const candidate of order) {
    if (remaining.lessThanOrEqualTo(0)) break;
    base[candidate.index] = base[candidate.index].plus(1);
    remaining = remaining.minus(1);
  }
  return new Map(sessions.map((session, index) => [session.id, base[index].div(100).toFixed(2)]));
}

/** Pre-tax earned revenue view for completed sessions; shared charges and discounts are allocated by subtotal. */
export function calculateSessionEarnedRevenue(input: {
  sessions: Array<SessionPrice & { completed: boolean }>;
  vehicleCharge: string;
  additionalCharges: string;
  discount: string;
  includedTax?: string;
}): Map<string, string> {
  const shared = new Decimal(input.vehicleCharge).plus(input.additionalCharges);
  if (!shared.isFinite() || shared.isNegative()) throw new RangeError("Shared charges must be finite and non-negative.");
  const sharedAllocations = allocateSharedAmount(shared.toFixed(2), input.sessions);
  const discountAllocations = allocateSharedAmount(input.discount, input.sessions);
  const taxAllocations = allocateSharedAmount(input.includedTax ?? "0.00", input.sessions);
  return new Map(input.sessions.map((session) => {
    if (!session.completed) return [session.id, "0.00"];
    const earned = sessionSubtotal(session)
      .plus(sharedAllocations.get(session.id) ?? "0.00")
      .minus(discountAllocations.get(session.id) ?? "0.00")
      .minus(taxAllocations.get(session.id) ?? "0.00");
    if (earned.isNegative()) throw new RangeError("Allocated adjustments exceed the completed session amount.");
    return [session.id, earned.toFixed(2)];
  }));
}
