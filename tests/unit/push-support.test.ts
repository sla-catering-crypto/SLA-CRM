import { describe, expect, it } from "vitest";
import { pushAvailability } from "@/features/notifications/push-support";

describe("Web Push capability handling", () => {
  it("keeps the in-app fallback when browser permission is denied", () => {
    expect(pushAvailability({ supported: true, permission: "denied", publicKey: "public-key" })).toBe("permission-denied");
  });

  it("does not claim push is ready without a VAPID public key", () => {
    expect(pushAvailability({ supported: true, permission: "default", publicKey: "" })).toBe("key-missing");
  });

  it("reports browsers without service worker or push APIs as unsupported", () => {
    expect(pushAvailability({ supported: false, permission: "unsupported", publicKey: "key" })).toBe("unsupported");
  });

  it("allows explicit subscription only when APIs, permission path and public key are available", () => {
    expect(pushAvailability({ supported: true, permission: "granted", publicKey: "public-key" })).toBe("ready");
  });
});
