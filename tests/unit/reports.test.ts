import { describe, expect, it } from "vitest";
import { csvCell, resolveReportRange, toCsv } from "@/features/reports/range";
import { reportCsvToXlsx } from "@/features/reports/xlsx";
import { buildMonthlyFinanceSeries } from "@/features/reports/monthly-series-model";

describe("Phase 7 report ranges and safe CSV", () => {
  const now = new Date("2026-12-27T20:00:00.000Z");

  it("uses the India business date and Monday based weeks", () => {
    expect(resolveReportRange("today", undefined, undefined, now)).toEqual({ start: "2026-12-28", end: "2026-12-28", preset: "today" });
    expect(resolveReportRange("current-week", undefined, undefined, now)).toEqual({ start: "2026-12-28", end: "2027-01-03", preset: "current-week" });
    expect(resolveReportRange("previous-month", undefined, undefined, now)).toEqual({ start: "2026-11-01", end: "2026-11-30", preset: "previous-month" });
  });

  it("validates custom dates and protects spreadsheet formulas with UTF-8 CSV escaping", () => {
    expect(resolveReportRange("custom", "2026-02-01", "2026-02-30", now).preset).toBe("current-month");
    expect(csvCell("=HYPERLINK(\"https://x\")")).toBe("\"'=HYPERLINK(\"\"https://x\"\")\"");
    expect(toCsv(["Name", "Amount"], [["Lakshmi, Devi", "125000.00"]])).toBe("\uFEFF\"Name\",\"Amount\"\r\n\"Lakshmi, Devi\",\"125000.00\"");
  });

  it("creates a styled XLSX workbook with formula-like input kept as text and exact INR strings", () => {
    const workbook = reportCsvToXlsx(toCsv(["Name", "Amount INR"], [["=formula", "99999999999999.99"], ["A \"quoted\" name", "12.30"], ["Total", "-0.01"]]), "Monthly report");
    expect(workbook.subarray(0, 4).toString("hex")).toBe("504b0304");
    const zipText = workbook.toString("utf8");
    expect(zipText).toContain("xl/worksheets/sheet1.xml");
    expect(zipText).toContain("xl/styles.xml");
    expect(zipText).toContain("99999999999999.99");
    expect(zipText).toContain("-0.01");
    expect(zipText).toContain("&apos;=formula");
    expect(zipText).not.toContain("<f>");
  });

  it("aggregates one bounded monthly series with exact amounts and linked reversals", () => {
    const series = buildMonthlyFinanceSeries(["2026-12"], [
      { id: "session-a", booking_id: "booking-a", starts_at: "2026-12-10T04:30:00.000Z", session_status: "completed", pricing_mode: "per_plate", billable_plates: 2, plate_rate: "100.00", fixed_fee: null },
      { id: "session-b", booking_id: "booking-a", starts_at: "2026-12-11T04:30:00.000Z", session_status: "completed", pricing_mode: "fixed", billable_plates: 0, plate_rate: null, fixed_fee: "50.00" },
      { id: "session-c", booking_id: "booking-b", starts_at: "2026-12-12T04:30:00.000Z", session_status: "scheduled", pricing_mode: "fixed", billable_plates: 0, plate_rate: null, fixed_fee: "999.00" },
    ], [
      { id: "allocation-a", booking_session_id: "session-a", amount: "20.00" },
    ], [
      { id: "overhead-a", expense_classification: "general_operating", incurred_date: "2026-12-03", amount: "40.00" },
      { id: "direct-a", expense_classification: "direct_session", incurred_date: "2026-12-03", amount: "999.00" },
    ], [
      { id: "advance-a", movement_type: "customer_advance", amount: "100.00", transaction_date: "2026-12-01", original_transaction_id: null },
      { id: "reversal-a", movement_type: "reversal", amount: "100.00", transaction_date: "2026-12-02", original_transaction_id: "advance-a" },
      { id: "receipt-a", movement_type: "customer_payment", amount: "25.00", transaction_date: "2026-12-03", original_transaction_id: null },
      { id: "supplier-a", movement_type: "supplier_payment", amount: "15.00", transaction_date: "2026-12-04", original_transaction_id: null },
      { id: "supplier-reversal", movement_type: "reversal", amount: "5.00", transaction_date: "2026-12-05", original_transaction_id: "supplier-a" },
      { id: "contribution-a", movement_type: "owner_contribution", amount: "10.00", transaction_date: "2026-12-06", original_transaction_id: null },
      { id: "contribution-reversal", movement_type: "reversal", amount: "3.00", transaction_date: "2026-12-07", original_transaction_id: "contribution-a" },
      { id: "withdrawal-a", movement_type: "owner_withdrawal", amount: "4.00", transaction_date: "2026-12-08", original_transaction_id: null },
    ], [
      { id: "advance-a", movement_type: "customer_advance" },
      { id: "supplier-a", movement_type: "supplier_payment" },
      { id: "contribution-a", movement_type: "owner_contribution" },
    ]);

    expect(series.revenue[0].exact).toBe("250.00");
    expect(series.collectionsExpenses[0].exact).toBe("25.00");
    expect(series.collectionsExpenses[1].exact).toBe("10.00");
    expect(series.operatingResult[0].exact).toBe("190.00");
    expect(series.completed[0].exact).toBe("1");
    expect(series.cashFlow[1].exact).toBe("7.00");
    expect(series.cashFlow[3].exact).toBe("4.00");
  });
});
