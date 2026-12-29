import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import Decimal from "decimal.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { calculateBookingAmounts, calculateCustomerBalance, calculateNetCollections } from "@/lib/money/booking";
import { formatINR } from "@/lib/format/india";
import type { CustomerPdfData, CustomerDocumentType, DocumentBusiness, DocumentCustomer, DocumentSession } from "./types";
import { renderCustomerDocumentPdf } from "./pdf-document";

type JsonRow = Record<string, unknown>;
const stringValue = (value: unknown, fallback = "") => typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback;

export async function createCustomerDocument(
  supabase: SupabaseClient,
  documentType: CustomerDocumentType,
  bookingId: string,
  transactionId: string | undefined,
  requestKey: string,
) {
  const { data: rawBooking, error: bookingError } = await supabase.from("bookings")
    .select("id,booking_code,customer_id,booking_type,function_type,booking_status,default_venue,vehicle_charge,additional_charges,discount,discount_type,pricing_snapshot,revision,customers(id,full_name,mobile,address)")
    .eq("id", bookingId).maybeSingle();
  if (bookingError || !rawBooking) throw new Error("booking_unavailable");
  const booking = rawBooking as unknown as JsonRow;
  const relation = booking.customers;
  const rawCustomer = (Array.isArray(relation) ? relation[0] : relation) as JsonRow | null;
  if (!rawCustomer) throw new Error("customer_unavailable");
  const customer: DocumentCustomer = { id: String(rawCustomer.id), full_name: String(rawCustomer.full_name), mobile: String(rawCustomer.mobile), address: stringValue(rawCustomer.address) };

  const { data: rawSessions, error: sessionsError } = await supabase.from("booking_sessions")
    .select("id,session_code,session_name,meal_type,starts_at,ends_at,venue_override,expected_plates,billable_plates,served_plates,pricing_mode,plate_rate,fixed_fee")
    .eq("booking_id", bookingId).order("starts_at", { ascending: true }).limit(250);
  if (sessionsError || !rawSessions?.length) throw new Error("sessions_unavailable");
  const sessionIds = rawSessions.map((session) => String(session.id));
  const { data: menuRows, error: menuError } = await supabase.from("booking_menu_items")
    .select("booking_session_id,dish_name,food_type,category,display_order").in("booking_session_id", sessionIds).order("display_order", { ascending: true });
  if (menuError) throw new Error("menu_unavailable");
  const menus = new Map<string, Array<{ dish_name: string; food_type: string; category: string }>>();
  for (const item of menuRows ?? []) menus.set(item.booking_session_id, [...(menus.get(item.booking_session_id) ?? []), { dish_name: item.dish_name, food_type: item.food_type, category: item.category }]);
  const sessions: DocumentSession[] = rawSessions.map((session) => ({
    id: session.id, session_code: session.session_code, session_name: session.session_name, meal_type: session.meal_type,
    starts_at: session.starts_at, ends_at: session.ends_at, venue_override: session.venue_override,
    expected_plates: session.expected_plates, billable_plates: session.billable_plates, served_plates: session.served_plates,
    pricing_mode: session.pricing_mode, plate_rate: session.plate_rate === null ? null : String(session.plate_rate),
    fixed_fee: session.fixed_fee === null ? null : String(session.fixed_fee), menu: menus.get(session.id) ?? [],
  }));
  const bookingValues = {
    id: String(booking.id), booking_code: String(booking.booking_code), function_type: String(booking.function_type),
    booking_type: String(booking.booking_type), booking_status: String(booking.booking_status), default_venue: String(booking.default_venue),
    vehicle_charge: String(booking.vehicle_charge), additional_charges: String(booking.additional_charges),
    discount: String(booking.discount), discount_type: String(booking.discount_type ?? "fixed"),
  };
  if (documentType === "confirmation" && !["confirmed", "in_progress", "completed"].includes(bookingValues.booking_status)) throw new Error("confirmation_requires_confirmed_booking");
  const pricing = booking.pricing_snapshot && typeof booking.pricing_snapshot === "object" ? booking.pricing_snapshot as JsonRow : {};
  if (documentType === "quotation" && pricing.status === "incomplete_draft") throw new Error("quotation_requires_complete_booking");
  const amounts = calculateBookingAmounts({
    sessions: sessions.map((session) => ({ id: session.id, pricingMode: session.pricing_mode as "per_plate" | "fixed_fee", billablePlates: session.billable_plates, plateRate: session.plate_rate ?? undefined, fixedFee: session.fixed_fee ?? undefined })),
    vehicleCharge: bookingValues.vehicle_charge, additionalCharges: bookingValues.additional_charges,
    discount: bookingValues.discount, discountType: bookingValues.discount_type === "percentage" ? "percentage" : "fixed",
  });
  const grandTotal = stringValue(pricing.grand_total_pre_tax, amounts.grandTotal);
  let netCollected = "0.00";
  let transaction: CustomerPdfData["transaction"];
  if (documentType === "receipt") {
    if (!transactionId) throw new Error("receipt_requires_transaction");
    const { data: rawMovement, error: movementError } = await supabase.from("money_movements")
      .select("id,transaction_code,booking_id,movement_type,amount,payment_method,transaction_date,reference_number,created_at,original_transaction_id")
      .eq("id", transactionId).eq("booking_id", bookingId).maybeSingle();
    if (movementError || !rawMovement || !["customer_advance", "customer_payment", "refund"].includes(rawMovement.movement_type)) throw new Error("receipt_requires_posted_customer_transaction");
    const [{ data: movements }, { data: reversals }] = await Promise.all([
      supabase.from("money_movements").select("id,movement_type,amount,original_transaction_id,transaction_date,created_at").eq("booking_id", bookingId).lte("created_at", rawMovement.created_at).order("created_at", { ascending: true }),
      supabase.from("money_movements").select("id").eq("original_transaction_id", transactionId).eq("movement_type", "reversal"),
    ]);
    const ordered = (movements ?? []).map((row) => ({ id: row.id, movementType: row.movement_type, amount: row.amount, originalTransactionId: row.original_transaction_id }));
    const beforeRows = (movements ?? []).filter((row) => row.created_at < rawMovement.created_at || (row.created_at === rawMovement.created_at && row.id < rawMovement.id));
    const before = calculateNetCollections(beforeRows.map((row) => ({ id: row.id, movementType: row.movement_type, amount: row.amount, originalTransactionId: row.original_transaction_id })));
    netCollected = calculateNetCollections(ordered);
    const previous = calculateCustomerBalance(grandTotal, before);
    const remaining = calculateCustomerBalance(grandTotal, netCollected);
    const { data: paymentDetails } = await supabase.from("money_movement_payment_details").select("transaction_time").eq("money_movement_id", transactionId).maybeSingle();
    transaction = {
      transaction_code: rawMovement.transaction_code, movement_type: rawMovement.movement_type, amount: String(rawMovement.amount),
      transaction_date: rawMovement.transaction_date, transaction_time: paymentDetails?.transaction_time ?? null, payment_method: rawMovement.payment_method,
      reference_number: rawMovement.reference_number, reversed: (reversals ?? []).length > 0,
      previousBalance: previous.outstanding, remainingBalance: remaining.outstanding,
    };
  } else {
    const { data: movements, error } = await supabase.from("money_movements")
      .select("id,movement_type,amount,original_transaction_id").eq("booking_id", bookingId);
    if (error) throw new Error("payment_history_unavailable");
    netCollected = calculateNetCollections((movements ?? []).map((row) => ({ id: row.id, movementType: row.movement_type, amount: row.amount, originalTransactionId: row.original_transaction_id })));
  }
  const balance = calculateCustomerBalance(grandTotal, netCollected);
  const { data: settings, error: settingsError } = await supabase.from("business_settings")
    .select("business_name,owner_name,phone_primary,phone_secondary,website,tagline,logo_object_path,timezone,currency,quotation_valid_days,customer_terms")
    .eq("singleton", true).maybeSingle();
  if (settingsError || !settings) throw new Error("business_document_settings_unavailable");
  const business = settings as unknown as DocumentBusiness;
  const issuedAt = new Date().toISOString();
  const validUntil = documentType === "quotation" && business.quotation_valid_days
    ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(Date.now() + business.quotation_valid_days * 86400000))
    : null;
  const pdfData: Omit<CustomerPdfData, "documentNumber"> = {
    kind: documentType, issuedAt, business, customer, booking: bookingValues, sessions,
    foodSubtotal: amounts.foodSubtotal, discountAmount: amounts.discount, grandTotal,
    advanceReceived: new Decimal(netCollected).isNegative() ? "0.00" : netCollected,
    outstanding: balance.outstanding, transaction, terms: business.customer_terms, validUntil,
    estimate: documentType === "quotation" && bookingValues.booking_status === "draft",
  };
  const requestHash = createHash("sha256").update(`${documentType}:${bookingId}:${transactionId ?? ""}:${String(booking.revision)}`).digest("hex");
  const dataSnapshot = { ...pdfData, business: undefined, customer: undefined };
  const { data: begun, error: beginError } = await supabase.rpc("begin_customer_document_issue", {
    p_document_type: documentType, p_customer_id: customer.id, p_booking_id: bookingId, p_transaction_id: transactionId ?? null,
    p_request_key: requestKey, p_request_hash: requestHash, p_customer_snapshot: customer, p_data_snapshot: dataSnapshot,
  });
  if (beginError || !begun?.id || !begun?.document_number) throw new Error("document_issue_unavailable");
  const documentResult = begun as JsonRow;
  if (documentResult.status === "ready") {
    const { data: existingPdf, error: downloadError } = await supabase.storage.from("sla-private-documents").download(String(documentResult.object_path));
    if (downloadError || !existingPdf) throw new Error("document_download_unavailable");
    return { pdf: Buffer.from(await existingPdf.arrayBuffer()), id: String(documentResult.id), number: String(documentResult.document_number), pdfData: { ...pdfData, documentNumber: String(documentResult.document_number) } as CustomerPdfData };
  }
  const storedBusiness = (documentResult.business_snapshot ?? business) as DocumentBusiness;
  const storedCustomer = (documentResult.customer_snapshot ?? customer) as DocumentCustomer;
  const storedData = (documentResult.data_snapshot ?? dataSnapshot) as Omit<CustomerPdfData, "documentNumber" | "business" | "customer">;
  const finalPdfData = { ...storedData, kind: documentType, business: storedBusiness, customer: storedCustomer, documentNumber: String(documentResult.document_number) } as CustomerPdfData;
  const logo = storedBusiness.logo_object_path === "/assets/logo.jpeg"
    ? await readFile(path.join(process.cwd(), "public", "assets", "logo.jpeg")).catch(() => null)
    : null;
  const pdf = await renderCustomerDocumentPdf(finalPdfData, logo);
  const bytes = Buffer.from(pdf);
  const contentHash = createHash("sha256").update(bytes).digest("hex");
  const { error: uploadError } = await supabase.storage.from("sla-private-documents")
    .upload(String(documentResult.object_path), bytes, { contentType: "application/pdf", upsert: true, cacheControl: "0" });
  if (uploadError) throw new Error("document_upload_unavailable");
  const { error: finalizeError } = await supabase.rpc("finalize_customer_document_issue", {
    p_document_id: String(documentResult.id), p_sha256: contentHash, p_byte_size: bytes.byteLength,
  });
  if (finalizeError) throw new Error("document_finalize_unavailable");
  return { pdf: bytes, id: String(documentResult.id), number: String(documentResult.document_number), pdfData: finalPdfData };
}

export function formatDocumentAmount(amount: string) { return formatINR(amount); }
