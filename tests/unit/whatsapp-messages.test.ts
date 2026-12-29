import { describe, expect, it } from "vitest";
import { buildWhatsAppMessage, buildWhatsAppUrl, normalizeIndianWhatsAppNumber } from "@/features/whatsapp/messages";

describe("manual WhatsApp sharing", () => {
  it("normalizes valid Indian numbers and rejects invalid ones", () => {
    expect(normalizeIndianWhatsAppNumber("+91 98765 43210")).toBe("919876543210");
    expect(normalizeIndianWhatsAppNumber("00919876543210")).toBe("919876543210");
    expect(normalizeIndianWhatsAppNumber("12345")).toBeNull();
  });

  it("keeps user-reviewed message text and encodes it safely", () => {
    const message = buildWhatsAppMessage("confirmation", "en", { customerName: "A&B", bookingCode: "SLA-B-000001", venue: "Hall 1", eventDate: "27-12-2026", grandTotal: "₹96,900.00", advance: "₹30,000.00", outstanding: "₹66,900.00" });
    expect(message).toContain("Remaining Balance: ₹66,900.00");
    expect(buildWhatsAppUrl("9876543210", message)).toContain("%26");
    expect(buildWhatsAppMessage("greeting", "te", { customerName: "లక్ష్మి" })).toContain("నమస్కారం లక్ష్మి");
  });
});
