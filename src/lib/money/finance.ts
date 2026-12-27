import Decimal from "decimal.js";

Decimal.set({ precision: 32, rounding: Decimal.ROUND_HALF_UP });

export type ExpenseItemAmount = { quantity: string; unitPrice: string };
export type ExpenseTotalsInput = {
  items: ExpenseItemAmount[];
  quickAmount?: string;
  discount?: string;
  additionalCharges?: string;
  deliveryCharges?: string;
  roundingAdjustment?: string;
};

const money = (value: string | number | undefined): Decimal => {
  if (value === undefined || value === "") return new Decimal(0);
  const parsed = new Decimal(value);
  if (!parsed.isFinite()) throw new Error("Enter a valid amount.");
  return parsed;
};

export function calculateExpenseTotals(input: ExpenseTotalsInput) {
  const lines = input.items.map((item) => {
    const quantity = money(item.quantity);
    const unitPrice = money(item.unitPrice);
    if (quantity.lte(0) || unitPrice.lt(0)) throw new Error("Quantity must be positive and unit price cannot be negative.");
    return quantity.mul(unitPrice).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  });
  const subtotal = input.items.length
    ? lines.reduce((sum, line) => sum.plus(line), new Decimal(0))
    : money(input.quickAmount);
  const discount = money(input.discount);
  const additionalCharges = money(input.additionalCharges);
  const deliveryCharges = money(input.deliveryCharges);
  const roundingAdjustment = money(input.roundingAdjustment);
  if (discount.lt(0) || additionalCharges.lt(0) || deliveryCharges.lt(0)) throw new Error("Discounts and extra charges cannot be negative.");
  const total = subtotal.minus(discount).plus(additionalCharges).plus(deliveryCharges).plus(roundingAdjustment).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (total.lte(0)) throw new Error("Expense total must be greater than zero.");
  return {
    lineAmounts: lines.map((line) => line.toFixed(2)),
    subtotal: subtotal.toFixed(2),
    discount: discount.toFixed(2),
    additionalCharges: additionalCharges.toFixed(2),
    deliveryCharges: deliveryCharges.toFixed(2),
    roundingAdjustment: roundingAdjustment.toFixed(2),
    total: total.toFixed(2),
  };
}

export function calculateSupplierBalance(purchaseAmounts: string[], movements: { amount: string; type: "payment" | "reversal"; reversesPayment?: boolean }[]) {
  const purchased = purchaseAmounts.reduce((sum, amount) => sum.plus(money(amount)), new Decimal(0));
  const paid = movements.reduce((sum, movement) => {
    if (movement.type === "payment") return sum.plus(money(movement.amount));
    return movement.reversesPayment ? sum.minus(money(movement.amount)) : sum;
  }, new Decimal(0));
  return { purchased: purchased.toFixed(2), paid: paid.toFixed(2), due: purchased.minus(paid).toFixed(2) };
}

export function allocateProportionally(totalText: string, rows: { id: string; base: string }[]) {
  const total = money(totalText).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const eligible = rows.map((row) => ({ ...row, baseValue: money(row.base) })).filter((row) => row.baseValue.gt(0));
  const baseTotal = eligible.reduce((sum, row) => sum.plus(row.baseValue), new Decimal(0));
  if (total.lte(0) || baseTotal.lte(0)) throw new Error("A positive total and at least one positive session base charge are required.");
  let allocated = new Decimal(0);
  return eligible.map((row, index) => {
    const amount = index === eligible.length - 1
      ? total.minus(allocated)
      : total.mul(row.baseValue).div(baseTotal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    allocated = allocated.plus(amount);
    return { id: row.id, amount: amount.toFixed(2), base: row.baseValue.toFixed(2) };
  });
}

export function calculateClosingFunds(input: {
  opening: string;
  incoming: string[];
  outgoing: string[];
}) {
  const incoming = input.incoming.reduce((sum, amount) => sum.plus(money(amount)), new Decimal(0));
  const outgoing = input.outgoing.reduce((sum, amount) => sum.plus(money(amount)), new Decimal(0));
  return money(input.opening).plus(incoming).minus(outgoing).toFixed(2);
}

export function calculateOperatingResult(earnedRevenue: string, directCosts: string, overhead: string) {
  const revenue = money(earnedRevenue);
  const result = revenue.minus(money(directCosts)).minus(money(overhead));
  return { result: result.toFixed(2), margin: revenue.isZero() ? null : result.div(revenue).mul(100).toDecimalPlaces(2).toFixed(2) };
}

export function calculateNetSettlement(purchaseAmount: string, settlements: { amount: string; type: "payment" | "reversal"; originalType?: "payment" | "other" }[]) {
  const netPaid = settlements.reduce((sum, movement) => {
    if (movement.type === "payment") return sum.plus(money(movement.amount));
    return movement.originalType === "payment" ? sum.minus(money(movement.amount)) : sum;
  }, new Decimal(0));
  const purchase = money(purchaseAmount);
  if (netPaid.gt(purchase)) throw new Error("Settlements cannot exceed the payable amount.");
  return { paid: netPaid.toFixed(2), due: purchase.minus(netPaid).toFixed(2) };
}

export function calculateAccountBalance(opening: string, movements: { type: string; amount: string; originalType?: string }[]) {
  const inflows = new Set(["opening_balance", "customer_advance", "customer_payment", "owner_contribution", "other_income", "internal_transfer_in"]);
  const outflows = new Set(["staff_salary_payment", "refund", "supplier_payment", "owner_withdrawal", "other_expense", "internal_transfer_out"]);
  const net = movements.reduce((sum, movement) => {
    if (inflows.has(movement.type)) return sum.plus(money(movement.amount));
    if (outflows.has(movement.type)) return sum.minus(money(movement.amount));
    if (movement.type === "reversal" && movement.originalType && inflows.has(movement.originalType)) return sum.minus(money(movement.amount));
    if (movement.type === "reversal" && movement.originalType && outflows.has(movement.originalType)) return sum.plus(money(movement.amount));
    return sum;
  }, money(opening));
  return net.toFixed(2);
}
