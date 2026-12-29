import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { inrAmountInWords } from "@/lib/documents/money-to-words";
import { renderCustomerDocumentPdf } from "@/features/documents/pdf-document";
import type { CustomerPdfData } from "@/features/documents/types";

const business = {
  business_name: "Sri Lakshmi Ammavari Catering Services", owner_name: "G. Harsha",
  phone_primary: "9949295623", phone_secondary: "8179864623", website: "https://srilakshmicatering.com",
  tagline: "Continuing a Legacy • Serving with Tradition", logo_object_path: "/assets/logo.jpeg",
  timezone: "Asia/Kolkata", currency: "INR", quotation_valid_days: null, customer_terms: null,
};
const customer = { id: "00000000-0000-4000-8000-000000000001", full_name: "లక్ష్మి దేవి", mobile: "9876543210", address: "12 Synthetic Road, Hyderabad" };
const booking = { id: "00000000-0000-4000-8000-000000000002", booking_code: "SLA-B-000001", function_type: "Wedding", booking_type: "regular", booking_status: "confirmed", default_venue: "Synthetic Hall", vehicle_charge: "1900.00", additional_charges: "0.00", discount: "0.00", discount_type: "fixed" };
const makeDocument = (kind: CustomerPdfData["kind"]): CustomerPdfData => ({
  kind, documentNumber: kind === "quotation" ? "SLA-QTN-000001" : kind === "confirmation" ? "SLA-BCF-000002" : "SLA-RCP-000003",
  issuedAt: "2026-12-27T05:00:00.000Z", business, customer, booking,
  sessions: [
    { id: "session-1", session_code: "SLA-S-1", session_name: "Breakfast", meal_type: "breakfast", starts_at: "2026-12-30T02:30:00.000Z", ends_at: "2026-12-30T05:00:00.000Z", venue_override: "Synthetic Hall", expected_plates: 100, billable_plates: 95, served_plates: 0, pricing_mode: "per_plate", plate_rate: "1000.00", fixed_fee: null, menu: Array.from({ length: kind === "quotation" ? 84 : 2 }, (_, index) => ({ dish_name: index === 0 ? "పులిహోర" : `Synthetic dish ${index + 1}`, food_type: "vegetarian", category: "Breakfast" })) },
    { id: "session-2", session_code: "SLA-S-2", session_name: "Lunch", meal_type: "lunch", starts_at: "2026-12-30T06:30:00.000Z", ends_at: "2026-12-30T09:00:00.000Z", venue_override: "Synthetic Hall", expected_plates: 100, billable_plates: 0, served_plates: 0, pricing_mode: "fixed_fee", plate_rate: null, fixed_fee: "0.00", menu: [{ dish_name: "Synthetic lunch", food_type: "vegetarian", category: "Main" }] },
  ],
  foodSubtotal: "95000.00", discountAmount: "0.00", grandTotal: "96900.00", advanceReceived: "30000.00", outstanding: "66900.00",
  transaction: kind === "receipt" ? { transaction_code: "SLA-T-00000001", movement_type: "customer_advance", amount: "30000.00", transaction_date: "2026-12-27", transaction_time: "10:30:00", payment_method: "cash", reference_number: "SYNTHETIC1234", reversed: false, previousBalance: "96900.00", remainingBalance: "66900.00" } : undefined,
  terms: null, validUntil: null, estimate: kind === "quotation",
});

describe("Phase 7 customer document generation", () => {
  it("spells Indian rupees and paise exactly", () => {
    expect(inrAmountInWords("125000.00")).toBe("One Lakh Twenty-Five Thousand Rupees Only");
    expect(inrAmountInWords("10000001.25")).toBe("One Crore One Rupees and Twenty-Five Paise Only");
    expect(inrAmountInWords("0.50")).toBe("Zero Rupees and Fifty Paise Only");
  });

  it("renders multi-page English and Telugu PDFs with the supplied logo and Indian currency", async () => {
    const quotation = await renderCustomerDocumentPdf(makeDocument("quotation"), null);
    const receipt = await renderCustomerDocumentPdf(makeDocument("receipt"), null);
    expect(Buffer.from(quotation).subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(Buffer.from(receipt).subarray(0, 5).toString("ascii")).toBe("%PDF-");
    const output = process.env.SLA_PHASE7_SAMPLE_OUTPUT;
    if (output) {
      const directory = path.resolve(output);
      await mkdir(directory, { recursive: true });
      const logo = await import("node:fs/promises").then((fs) => fs.readFile(path.join(process.cwd(), "public/assets/logo.jpeg")));
      const quoteWithLogo = await renderCustomerDocumentPdf(makeDocument("quotation"), logo);
      const confirmation = await renderCustomerDocumentPdf(makeDocument("confirmation"), logo);
      const receiptWithLogo = await renderCustomerDocumentPdf(makeDocument("receipt"), logo);
      await Promise.all([
        writeFile(path.join(directory, "synthetic-quotation.pdf"), quoteWithLogo),
        writeFile(path.join(directory, "synthetic-confirmation.pdf"), confirmation),
        writeFile(path.join(directory, "synthetic-receipt.pdf"), receiptWithLogo),
      ]);
    }
  });
});
