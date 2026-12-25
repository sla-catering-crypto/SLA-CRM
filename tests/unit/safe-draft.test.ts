import { describe, expect, it } from "vitest";
import { createSafeDraftRecord, parseSafeDraftRecord, SAFE_DRAFT_TTL_MS } from "@/features/drafts/safe-draft";

const identity = "test-synthetic-identity";
const session = {
  mealType: "lunch",
  date: "2026-12-28",
  startTime: "12:30",
  endTime: "14:00",
  expectedPlates: 180,
  billablePlates: 175,
};

describe("safe draft allowlist", () => {
  it("copies only the approved session fields and excludes sensitive values", () => {
    const source = {
      ...session,
      customerName: "Sensitive Test Name",
      mobileNumber: "9876543210",
      venue: "Sensitive Test Venue",
      menu: "Sensitive Menu",
      rate: "999999.99",
      notes: "Sensitive Notes",
    };
    const record = createSafeDraftRecord(identity, [source], 1000);

    expect(Object.keys(record.sessions[0]).sort()).toEqual([
      "billablePlates", "date", "endTime", "expectedPlates", "mealType", "startTime",
    ]);
    expect(JSON.stringify(record)).not.toContain("Sensitive");
    expect(JSON.stringify(record)).not.toContain("9876543210");
    expect(record.expiresAt).toBe(1000 + SAFE_DRAFT_TTL_MS);
  });

  it("restores a current record for the same identity", () => {
    const record = createSafeDraftRecord(identity, [session], 1000);
    expect(parseSafeDraftRecord(record, identity, 2000)?.sessions).toEqual([session]);
  });

  it("rejects expired, malformed, and cross-identity records", () => {
    const record = createSafeDraftRecord(identity, [session], 1000);
    expect(parseSafeDraftRecord(record, identity, record.expiresAt)).toBeNull();
    expect(parseSafeDraftRecord(record, "another-synthetic-user", 2000)).toBeNull();
    expect(parseSafeDraftRecord({ ...record, sessions: [{ ...session, customerName: "bad" }] }, identity, 2000)).toBeNull();
    expect(parseSafeDraftRecord({ ...record, schemaVersion: 99 }, identity, 2000)).toBeNull();
  });

  it("rejects invalid values rather than persisting them", () => {
    expect(() => createSafeDraftRecord(identity, [{ ...session, mealType: "free text" }], 1000)).toThrow();
    expect(() => createSafeDraftRecord(identity, [{ ...session, expectedPlates: -1 }], 1000)).toThrow();
  });
});
