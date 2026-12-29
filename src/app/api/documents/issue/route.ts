import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/owner";
import { createCustomerDocument } from "@/features/documents/server";
import { isSameOriginRequest, readBoundedJson } from "@/lib/security/request-boundaries";

export const runtime = "nodejs";
export const maxDuration = 30;

const requestSchema = z.object({
  documentType: z.enum(["quotation", "confirmation", "receipt"]),
  bookingId: z.string().uuid(),
  transactionId: z.string().uuid().optional(),
  requestKey: z.string().uuid(),
}).strict();

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ ok: false, message: "This request must come from the SLA CRM application." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const body = await readBoundedJson(request, 16 * 1024);
  if (!body.ok) return NextResponse.json({ ok: false, message: body.reason === "too_large" ? "Document request is too large." : "Send a valid document request." }, { status: body.reason === "too_large" ? 413 : 400, headers: { "Cache-Control": "no-store" } });
  const parsed = requestSchema.safeParse(body.value);
  if (!parsed.success || (parsed.data.documentType === "receipt" && !parsed.data.transactionId)) {
    return NextResponse.json({ ok: false, message: "Choose an eligible booking or posted transaction." }, { status: 400 });
  }
  try {
    const { supabase } = await requireOwner();
    const result = await createCustomerDocument(supabase, parsed.data.documentType, parsed.data.bookingId, parsed.data.transactionId, parsed.data.requestKey);
    const filename = `${result.number}.pdf`;
    return new NextResponse(new Uint8Array(result.pdf), { status: 200, headers: {
      "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, no-store, max-age=0", "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff", "X-Document-ID": result.id,
      "X-Document-Number": result.number,
    } });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    const status = reason === "booking_unavailable" || reason === "customer_unavailable" ? 404 : reason === "confirmation_requires_confirmed_booking" || reason === "quotation_requires_complete_booking" || reason === "receipt_requires_posted_customer_transaction" ? 409 : 503;
    const message = reason === "confirmation_requires_confirmed_booking" ? "A booking confirmation PDF is available only after the booking is confirmed."
      : reason === "quotation_requires_complete_booking" ? "This draft needs session and pricing details before a quotation can be generated."
        : reason === "receipt_requires_posted_customer_transaction" || reason === "receipt_requires_transaction" ? "A receipt can only be generated for a posted customer payment or refund."
          : "The document could not be generated. Verify Phase 7 migration and private Storage setup, then retry.";
    return NextResponse.json({ ok: false, message }, { status });
  }
}
