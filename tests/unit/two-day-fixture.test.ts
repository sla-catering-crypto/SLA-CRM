import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";

type FixtureSession = { billablePlates: number; rate: string; base: string };
type Fixture = {
  sharedVehicleCharge: string;
  advance: string;
  sessions: FixtureSession[];
  expected: Record<string, string>;
};

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), "tests/fixtures/two-day-wedding.json"), "utf8"),
) as Fixture;

describe("Phase 0 two-day booking fixture", () => {
  it("keeps each session's plate calculation separate and derives booking totals exactly", () => {
    const baseTotal = fixture.sessions.reduce((sum, session) => {
      const computed = new Decimal(session.billablePlates).mul(session.rate);
      expect(computed.toFixed(2)).toBe(session.base);
      return sum.plus(computed);
    }, new Decimal(0));

    expect(baseTotal.toFixed(2)).toBe(fixture.expected.baseTotal);
    expect(baseTotal.plus(fixture.sharedVehicleCharge).toFixed(2)).toBe(fixture.expected.agreedTotal);
    expect(baseTotal.plus(fixture.sharedVehicleCharge).minus(fixture.advance).toFixed(2)).toBe(
      fixture.expected.outstandingAfterAdvance,
    );
  });
});
