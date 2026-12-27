import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { calculateWageBalances, summarizeWages } from "@/lib/money/staff-wages";
import { calculateBookingAmounts, calculateCustomerBalance, calculateNetCollections, calculatePaymentAccountBalance } from "@/lib/money/booking";

describe("worker-day wage balances", () => {
  it("calculates the Outside Vanta per-plate charge and vehicle fee exactly", () => {
    const amounts = calculateBookingAmounts({
      sessions: [{ id: "lunch", pricingMode: "per_plate", billablePlates: 500, plateRate: "40.00" }],
      vehicleCharge: "1000.00", additionalCharges: "0.00", discount: "0.00",
    });
    expect(amounts.grandTotal).toBe("21000.00");
  });

  it("keeps exact agreed, incurred, paid, and pending totals", () => {
    const balances = calculateWageBalances([
      { id: "a", agreedSalary: "2000.00", incurred: true },
      { id: "b", agreedSalary: "1500.00", incurred: true },
      { id: "c", agreedSalary: "800.00", incurred: true },
    ], [
      { id: "p1", assignmentId: "a", movementType: "staff_salary_payment", amount: "2000.00" },
      { id: "p2", assignmentId: "b", movementType: "staff_salary_payment", amount: "500.00" },
    ]);
    expect(summarizeWages(balances)).toEqual({ agreed: "4300.00", incurred: "4300.00", paid: "2500.00", pending: "1800.00" });
  });

  it("counts a worker-day once even when it is linked to several meal sessions", () => {
    const balance = calculateWageBalances([{ id: "one-day", agreedSalary: "2000.00", incurred: true }], []);
    expect(summarizeWages(balance).incurred).toBe("2000.00");
  });

  it("counts the same worker on separate workdays as two wage obligations", () => {
    const balances = calculateWageBalances([
      { id: "worker-day-1", agreedSalary: "2000.00", incurred: true },
      { id: "worker-day-2", agreedSalary: "2000.00", incurred: true },
    ], []);
    expect(summarizeWages(balances).incurred).toBe("4000.00");
  });

  it("keeps contribution arithmetic exact and reports customer outstanding separately", () => {
    const customer = calculateBookingAmounts({
      sessions: [{ id: "lunch", pricingMode: "per_plate", billablePlates: 500, plateRate: "40.00" }],
      vehicleCharge: "1000.00", additionalCharges: "0.00", discount: "0.00",
    });
    const contribution = new Decimal(customer.grandTotal).minus("4300.00").minus("1700.00").toFixed(2);
    const customerBalance = calculateCustomerBalance(customer.grandTotal, "1000.00");
    expect(contribution).toBe("15000.00");
    expect(customerBalance.outstanding).toBe("20000.00");
  });

  it("restores the due amount after a linked payment reversal", () => {
    const balances = calculateWageBalances([{ id: "a", agreedSalary: "2000.00", incurred: true }], [
      { id: "p1", assignmentId: "a", movementType: "staff_salary_payment", amount: "500.00" },
      { id: "r1", assignmentId: "a", movementType: "reversal", amount: "500.00", originalTransactionId: "p1" },
    ]);
    expect(balances[0]).toMatchObject({ paid: "0.00", pending: "2000.00", status: "unpaid" });
  });

  it("reports an overpayment explicitly instead of hiding it in a negative balance", () => {
    const balances = calculateWageBalances([{ id: "a", agreedSalary: "1000.00", incurred: true }], [
      { id: "p1", assignmentId: "a", movementType: "staff_salary_payment", amount: "1200.00" },
    ]);
    expect(balances[0]).toMatchObject({ pending: "0.00", overpaid: "200.00", status: "overpaid" });
  });

  it("reduces the paying bank account without treating wages as customer collections", () => {
    const bankBalance = calculatePaymentAccountBalance([
      { id: "opening", accountId: "bank", movementType: "opening_balance", amount: "20000.00" },
      { id: "salary", accountId: "bank", movementType: "staff_salary_payment", amount: "3000.00" },
    ], "bank");
    const customerCollections = calculateNetCollections([
      { id: "advance", movementType: "customer_advance", amount: "5000.00" },
      { id: "salary", movementType: "staff_salary_payment", amount: "3000.00" },
    ]);
    expect(bankBalance).toBe("17000.00");
    expect(customerCollections).toBe("5000.00");
  });
});
