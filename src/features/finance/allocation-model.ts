import Decimal from "decimal.js";

export function exactAllocationTotal(amounts: string[]): string | null {
  try {
    const values = amounts.map((amount) => new Decimal(amount));
    if (values.some((amount) => !amount.isFinite() || amount.lte(0) || amount.decimalPlaces() > 2)) return null;
    const total = values.reduce((sum, amount) => sum.plus(amount), new Decimal(0));
    return total.lte("99999999999999.99") ? total.toFixed(2) : null;
  } catch {
    return null;
  }
}

export function allocationTotalMatches(expenseAmount: string, amounts: string[]) {
  const total = exactAllocationTotal(amounts);
  if (total === null) return false;
  try { return new Decimal(total).eq(expenseAmount); } catch { return false; }
}
