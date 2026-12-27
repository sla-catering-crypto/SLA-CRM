import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

const enabled = process.env.RUN_HOSTED_RLS_TESTS === "1";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

describe.skipIf(!enabled || !url || !key)("Phase 3 anonymous access denial", () => {
  const client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  for (const table of ["customers", "bookings", "booking_sessions", "booking_menu_items", "accounts", "bank_account_details", "upi_payment_accounts", "money_movements", "money_movement_payment_details", "booking_status_history", "booking_adjustments"]) {
    it(`denies anonymous reads of ${table}`, async () => {
      const { error } = await client!.from(table).select("*").limit(1);
      expect(error?.code).toBe("42501");
    });
  }

  it("denies anonymous execution of the customer mutation RPC", async () => {
    const { error } = await client!.rpc("save_customer", {
      p_customer_id: null, p_expected_revision: null, p_full_name: "Synthetic test", p_mobile: "9876543210",
      p_alternate_mobile: null, p_address: "", p_notes: "", p_request_key: randomUUID(), p_request_hash: "0".repeat(64),
    });
    expect(error?.code).toBe("42501");
  });

  it("denies anonymous execution of the booking draft RPC", async () => {
    const { error } = await client!.rpc("save_booking_draft", {
      p_payload: { sessions: [] }, p_request_key: randomUUID(), p_request_hash: "0".repeat(64),
    });
    expect(error?.code).toBe("42501");
  });

  it("denies anonymous policy and payment-account reads", async () => {
    const policy = await client!.rpc("get_business_policy_status");
    const accounts = await client!.rpc("get_payment_accounts");
    expect(policy.error?.code).toBe("42501");
    expect(accounts.error?.code).toBe("42501");
  });

  it("denies anonymous detail-aware booking confirmation and payment posting", async () => {
    const requestKey = randomUUID();
    const confirmation = await client!.rpc("confirm_booking_with_payment_details", {
      p_payload: {}, p_advance_amount: "0.00", p_payment_method: null, p_account_id: null,
      p_payment_date: null, p_transaction_time: null, p_reference: "", p_notes: "", p_sender_name: "",
      p_transfer_method: null, p_upi_account_id: null, p_proof_path: "", p_request_key: requestKey, p_request_hash: "0".repeat(64),
    });
    const payment = await client!.rpc("record_booking_payment_with_details", {
      p_booking_id: randomUUID(), p_amount: "1.00", p_payment_method: "cash", p_account_id: randomUUID(),
      p_payment_date: "2026-12-26", p_transaction_time: "12:00", p_reference: "", p_notes: "", p_sender_name: "",
      p_transfer_method: null, p_upi_account_id: null, p_proof_path: "", p_request_key: randomUUID(), p_request_hash: "0".repeat(64),
    });
    expect(confirmation.error?.code).toBe("42501");
    expect(payment.error?.code).toBe("42501");
  });

  it("denies anonymous payment-account writes", async () => {
    const account = await client!.rpc("save_payment_account", {
      p_account_id: null, p_account_type: "cash", p_account_name: "Synthetic cash", p_account_nickname: "",
      p_notes: "", p_account_holder_name: null, p_bank_name: null, p_account_number: null,
      p_confirm_account_number: null, p_ifsc_code: null, p_branch_name: null, p_account_kind: null,
      p_opening_balance: null, p_opening_date: null, p_is_default: false,
      p_request_key: randomUUID(), p_request_hash: "0".repeat(64),
    });
    const upi = await client!.rpc("save_upi_payment_account", {
      p_id: null, p_upi_id: "synthetic@example", p_account_holder_name: "Synthetic", p_application: "other",
      p_registered_mobile: "", p_bank_account_id: randomUUID(), p_qr_image_path: "", p_display_name: "Synthetic",
      p_is_default: false, p_active: true, p_request_key: randomUUID(), p_request_hash: "0".repeat(64),
    });
    expect(account.error?.code).toBe("42501");
    expect(upi.error?.code).toBe("42501");
  });
});
