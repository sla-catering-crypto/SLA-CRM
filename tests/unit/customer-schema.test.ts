import { describe, expect, it } from "vitest";
import { customerSchema } from "@/features/customers/customer-schema";

describe("customer contact validation", () => {
  it("accepts ten-digit Indian numbers with or without the country code", () => {
    expect(customerSchema.safeParse({ fullName: "Customer A", mobile: "9876543210", alternateMobile: "", address: "", notes: "" }).success).toBe(true);
    expect(customerSchema.safeParse({ fullName: "Customer B", mobile: "+91 98765 43210", alternateMobile: "", address: "", notes: "" }).success).toBe(true);
  });

  it("rejects invalid Indian mobile numbers", () => {
    expect(customerSchema.safeParse({ fullName: "Customer", mobile: "1234567890", alternateMobile: "", address: "", notes: "" }).success).toBe(false);
  });
});
