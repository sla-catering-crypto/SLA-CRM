import { describe, expect, it } from "vitest";
import { allocationTotalMatches, exactAllocationTotal } from "@/features/finance/allocation-model";

describe("exact multi-booking expense allocation", () => {
  it("sums paise without binary floating-point drift", () => {
    expect(exactAllocationTotal(["0.10", "0.20"])).toBe("0.30");
    expect(allocationTotalMatches("0.30", ["0.10", "0.20"])).toBe(true);
  });

  it("rejects mismatched, zero, malformed and over-range shares", () => {
    expect(allocationTotalMatches("100.00", ["40.00", "59.99"])).toBe(false);
    expect(exactAllocationTotal(["0", "10.00"])).toBeNull();
    expect(exactAllocationTotal(["1.001", "2.00"])).toBeNull();
    expect(exactAllocationTotal(["99999999999999.99", "0.01"])).toBeNull();
  });
});
