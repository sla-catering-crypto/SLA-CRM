import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildContentSecurityPolicy } from "@/lib/security/content-security-policy";
import { isSameOriginRequest, readBoundedFormData, readBoundedJson } from "@/lib/security/request-boundaries";
import { workspacePermissionSucceeded } from "@/lib/auth/workspace-access";

describe("workspace access checks", () => {
  it("fails closed when the database permission check errors", () => {
    expect(workspacePermissionSucceeded(true, null)).toBe(true);
    expect(workspacePermissionSucceeded(false, null)).toBe(false);
    expect(workspacePermissionSucceeded(true, new Error("RPC unavailable"))).toBe(false);
  });
});

describe("Content Security Policy", () => {
  it("uses a per-response nonce and keeps script execution strict", () => {
    const policy = buildContentSecurityPolicy("c2VjdXJlLXJhbmRvbS1ub25jZS0xMjM0NTY=", {
      supabaseUrl: "https://example-project.supabase.co",
    });

    expect(policy).toContain("script-src 'self' 'nonce-c2VjdXJlLXJhbmRvbS1ub25jZS0xMjM0NTY=' 'strict-dynamic'");
    expect(policy).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(policy).toContain("connect-src 'self' https://example-project.supabase.co wss://example-project.supabase.co");
    expect(policy).toContain("font-src 'self' data: https://1.www.s81c.com");
    expect(policy).toContain("frame-ancestors 'self'");
    expect(policy).toContain("style-src-attr 'unsafe-inline'");
  });

  it("adds development-only debugging support and rejects invalid nonces", () => {
    expect(buildContentSecurityPolicy("c2VjdXJlLXJhbmRvbS1ub25jZS0xMjM0NTY=", { development: true })).toContain("'unsafe-eval'");
    expect(() => buildContentSecurityPolicy("short")).toThrow("CSP nonce");
  });
});

describe("same-origin request checks", () => {
  it("allows same-origin and non-browser requests", () => {
    expect(isSameOriginRequest(new Request("https://crm.example/api", { headers: { origin: "https://crm.example" } }))).toBe(true);
    expect(isSameOriginRequest(new Request("https://crm.example/api"))).toBe(true);
  });

  it("rejects cross-origin, malformed-origin, and fetch-metadata cross-site requests", () => {
    expect(isSameOriginRequest(new Request("https://crm.example/api", { headers: { origin: "https://attacker.example" } }))).toBe(false);
    expect(isSameOriginRequest(new Request("https://crm.example/api", { headers: { origin: "not-an-origin" } }))).toBe(false);
    expect(isSameOriginRequest(new Request("https://crm.example/api", { headers: { "sec-fetch-site": "cross-site" } }))).toBe(false);
  });
});

describe("bounded request parsing", () => {
  it("parses a small JSON request and rejects a body that exceeds its byte cap", async () => {
    const valid = new Request("https://crm.example/api", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ok: true }),
    });
    await expect(readBoundedJson(valid, 128)).resolves.toEqual({ ok: true, value: { ok: true } });

    const tooLarge = new Request("https://crm.example/api", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ value: "x".repeat(200) }),
    });
    await expect(readBoundedJson(tooLarge, 64)).resolves.toEqual({ ok: false, reason: "too_large" });
  });

  it("parses multipart data and rejects oversized multipart input", async () => {
    const form = new FormData();
    form.set("kind", "proofs");
    form.set("file", new File(["synthetic image payload"], "proof.png", { type: "image/png" }));
    const request = new Request("https://crm.example/api", { method: "POST", body: form });
    const parsed = await readBoundedFormData(request, 4096);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.get("kind")).toBe("proofs");

    const largeForm = new FormData();
    largeForm.set("file", new File(["x".repeat(256)], "large.png", { type: "image/png" }));
    const largeRequest = new Request("https://crm.example/api", { method: "POST", body: largeForm });
    await expect(readBoundedFormData(largeRequest, 128)).resolves.toEqual({ ok: false, reason: "too_large" });
  });
});

describe("push notification privacy", () => {
  it("keeps lock-screen content generic even if a push payload contains private text", () => {
    const worker = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");
    expect(worker).toContain('showNotification("SLA CRM"');
    expect(worker).toContain('body: "You have an update. Sign in to review it."');
    expect(worker).not.toMatch(/payload\.(?:title|body)/);
  });
});
